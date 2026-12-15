# -*- coding: utf-8 -*-
"""Мини-РП чат с Дашей: локальный веб-сервер (stdlib Python)."""

import argparse
import json
import mimetypes
import os
import re
import sys
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from agent import curate_memory, fill_action_sounds, generate_reply
from config import APP_DIR, BASE_DIR, CONFIG_PATH, CORPUS_PATH, DB_PATH, MOCK, ConfigStore
from content import (
    ACTION_BY_KEY, CLOTHING_PEOPLE, DASHA_STATS, actions_for_mode,
    clothing_action_spec, is_available,
)
from db import Database, human_world
from llm import LLMError
from search import SearchService

STATIC_DIR = APP_DIR / "static"


def fmt_duration(minutes: int) -> str:
    minutes = int(minutes)
    days, rem = divmod(minutes, 24 * 60)
    hours, mins = divmod(rem, 60)
    parts = []
    if days:
        parts.append(f"{days} дн")
    if hours:
        parts.append(f"{hours} ч")
    if mins:
        parts.append(f"{mins} мин")
    return " ".join(parts) or "0 мин"


def fmt_auto_summary(auto_actions: list) -> str:
    """Сводка действий, которые Даша сделала сама во время промотки."""
    order, counts = [], {}
    for a in auto_actions:
        key = (a.get("emoji", ""), a.get("name", ""))
        if key not in counts:
            counts[key] = 0
            order.append(key)
        counts[key] += 1
    parts = []
    for emoji, name in order:
        n = counts[(emoji, name)]
        parts.append(f"{emoji} {name.lower()}" + (f" ×{n}" if n > 1 else ""))
    return "За время промотки Даша сама: " + ", ".join(parts) + "."


class HttpError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


class App:
    def __init__(self):
        self.db = Database(DB_PATH)
        self.config = ConfigStore()
        self.search = SearchService(BASE_DIR, CORPUS_PATH)
        self._sound_lock = threading.Lock()
        self._sound_inflight = set()
        self._autonomy_lock = threading.Lock()
        self._autonomy_next_try = 0.0
        self._memory_lock = threading.Lock()
        self._memory_next_try = 0.0
        if not MOCK:
            threading.Thread(target=self._autonomy_loop, daemon=True).start()
            threading.Thread(target=self._memory_loop, daemon=True).start()

    # --- мягкая автономность: Даша сама пишет после долгой тишины ---------
    AUTONOMY_SILENCE_FIRST = 5 * 60
    AUTONOMY_SILENCE_NEXT = 8 * 60
    AUTONOMY_MAX = 2

    def _autonomy_loop(self):
        while True:
            time.sleep(20)
            try:
                self._autonomy_tick()
            except Exception:
                pass

    def _autonomy_tick(self):
        if MOCK or not self.config.has_key():
            return
        if time.time() < self._autonomy_next_try:
            return
        if not self._autonomy_lock.acquire(blocking=False):
            return
        try:
            st = self.db.autonomy_state()
            if not st.get("last_user_at"):
                return
            if st.get("assistant_since_user", 0) >= self.AUTONOMY_MAX:
                return
            idle = time.time() - float(st.get("last_message_at") or 0)
            required = (
                self.AUTONOMY_SILENCE_FIRST
                if st.get("assistant_since_user", 0) == 0
                else self.AUTONOMY_SILENCE_NEXT
            )
            if idle < required or st.get("last_role") == "user":
                return
            mins = max(1, int(idle // 60))
            extra = (
                f"Сейчас около {mins} минут тишины: Тёма молчит. "
                "Напиши ему первой короткое сообщение в своём стиле — как будто тебе "
                "стало скучно, ты соскучилась или тебе захотелось что-то сделать. "
                "Если уместно, сама запусти действие (dasha_action или "
                "dasha_custom_action), можешь сменить одежду (dasha_clothing) или "
                "издать звук (character_sound). Не упоминай таймеры, тишину и то, "
                "что это инициатива."
            )
            try:
                reply = generate_reply(
                    self.db, self.search, self.config.get(), extra_instruction=extra
                )
                if reply.strip():
                    self.db.add_message("assistant", "text", reply)
            except Exception:
                self._autonomy_next_try = time.time() + 120
        finally:
            self._autonomy_lock.release()

    # --- фоновая память: сводка сцены + важные факты ----------------------
    def _memory_loop(self):
        while True:
            time.sleep(30)
            try:
                self._memory_tick()
            except Exception:
                pass

    def _memory_tick(self):
        if MOCK or not self.config.has_key():
            return
        if time.time() < self._memory_next_try:
            return
        if not self._memory_lock.acquire(blocking=False):
            return
        try:
            try:
                curate_memory(self.db, self.config.get())
            except Exception:
                self._memory_next_try = time.time() + 120
        finally:
            self._memory_lock.release()

    def _kick_action_sounds(self):
        """Фоном попросить DeepSeek придумать звуки для идущих действий."""
        if MOCK or not self.config.has_key():
            return
        try:
            missing = self.db.actions_needing_sound()
        except Exception:
            return
        with self._sound_lock:
            ids = [a["id"] for a in missing if a["id"] not in self._sound_inflight]
            if not ids:
                return
            self._sound_inflight.update(ids)
        threading.Thread(
            target=self._action_sounds_worker, args=(ids,), daemon=True
        ).start()

    def _action_sounds_worker(self, ids):
        try:
            fill_action_sounds(self.db, self.config.get(), action_ids=ids)
        except Exception:
            pass
        finally:
            with self._sound_lock:
                self._sound_inflight.difference_update(ids)

    def state(self, advance: bool = True) -> dict:
        if advance:
            self.db.advance_world()
        mode = self.db.get_mode()
        if not mode:
            raise HttpError(500, "Не найден текущий режим")
        modes = self.db.list_modes()
        world = self.db.world_info()
        active = self.db.active_actions()
        available, quick = actions_for_mode(mode)
        quick_keys = {a["key"] for a in quick}

        def pub_action(a):
            return {
                "key": a["key"], "name": a["name"], "emoji": a["emoji"],
                "duration_min": a["duration_min"], "group": a["group"],
                "description": a["description"], "actor": a["actor"],
                "quick": a["key"] in quick_keys,
            }

        state = self.db.character_state()
        dasha = [
            {"key": s["key"], "label": s["label"], "value": state.get("dasha_" + s["key"], 0)}
            for s in DASHA_STATS
        ]
        memories = [
            {k: m[k] for k in ("id", "text", "category", "importance", "world_time")}
            for m in self.db.recent_memories(6)
        ]
        result = {
            "world": world,
            "mode": {k: mode[k] for k in ("id", "key", "name", "emoji", "description", "is_custom")},
            "modes": [
                {k: m[k] for k in ("id", "key", "name", "emoji", "description", "is_custom")}
                for m in modes
            ],
            "active_actions": active,
            "actions": [pub_action(a) for a in available],
            "quick_actions": [pub_action(a) for a in quick],
            "stats": {"dasha": dasha},
            "dasha_wants": state.get("dasha_wants", []),
            "stats_note": state.get("note", ""),
            "clothing": self.db.clothing_snapshot(),
            "sounds": self.db.recent_sounds(12),
            "scene_summary": self.db.latest_scene_summary(mode["id"]),
            "memories": memories,
            "config": self.config.public(),
            "last_message_id": self.db.last_message_id(),
        }
        self._kick_action_sounds()
        return result

    def _clean_text(self, value, max_len=4000) -> str:
        if not isinstance(value, str):
            return ""
        value = value.strip()
        return value[:max_len]

    def send_text(self, text: str) -> dict:
        text = self._clean_text(text)
        if not text:
            raise HttpError(400, "Пустое сообщение")
        if not MOCK and not self.config.has_key():
            raise HttpError(400, "Не задан API-ключ DeepSeek. Открой настройки (⚙) и вставь ключ.")
        self.db.advance_world()
        before = self.db.last_message_id()
        user_msg = self.db.add_message("user", "text", text)
        try:
            reply = generate_reply(self.db, self.search, self.config.get())
        except Exception as e:
            self.db.delete_message(user_msg["id"])
            if isinstance(e, LLMError):
                raise HttpError(502, str(e))
            raise
        self.db.add_message("assistant", "text", reply)
        msgs = self.db.list_messages(after_id=before, limit=200)["messages"]
        return {"messages": msgs, "state": self.state()}

    def start_action(self, body: dict) -> dict:
        if not MOCK and not self.config.has_key():
            raise HttpError(400, "Не задан API-ключ DeepSeek. Открой настройки (⚙) и вставь ключ.")
        mode = self.db.get_mode()
        if not mode:
            raise HttpError(500, "Не найден режим")
        self.db.advance_world()
        before = self.db.last_message_id()

        if body.get("action_key"):
            action = ACTION_BY_KEY.get(body["action_key"])
            if not action:
                raise HttpError(400, "Неизвестное действие")
            if not is_available(action, mode):
                raise HttpError(400, "Это действие недоступно в текущем режиме")
            data = dict(action)
        else:
            custom = body.get("custom") or {}
            name = self._clean_text(custom.get("name"), 60)
            if not name:
                raise HttpError(400, "Нужно название действия")
            desc = self._clean_text(custom.get("description"), 500)
            actor = custom.get("actor") or "Тёма"
            if actor not in ("Тёма", "Даша", "Оба"):
                actor = "Тёма"
            try:
                duration = int(custom.get("duration_min", 5))
            except (TypeError, ValueError):
                duration = 5
            duration = max(1, min(720, duration))
            data = {
                "key": "custom", "name": name, "emoji": self._clean_text(custom.get("emoji"), 2) or "✨",
                "duration_min": duration, "group": "Своё", "modes": ["*"],
                "actor": actor, "description": desc or name, "effects": {},
            }

        actor = data.get("actor", "Тёма")
        emoji = data.get("emoji", "")
        name = data["name"]
        dur = int(data["duration_min"])
        display = f"{actor}: {emoji} {name} ({dur} мин)".strip()
        if actor == "Тёма":
            llm_content = f"[Действие Тёмы] {name} (длительность {dur} мин). {data.get('description', '')}"
        elif actor == "Даша":
            llm_content = f"[Действие Даши] {name} (длительность {dur} мин). {data.get('description', '')}"
        else:
            llm_content = f"[Совместное действие] {name} (длительность {dur} мин). {data.get('description', '')}"

        action_row, msg = self.db.start_action(data, display, llm_content)
        try:
            reply = generate_reply(self.db, self.search, self.config.get())
        except Exception as e:
            self.db.delete_action(action_row["id"])
            self.db.delete_message(msg["id"])
            if isinstance(e, LLMError):
                raise HttpError(502, str(e))
            raise
        self.db.add_message("assistant", "text", reply)
        msgs = self.db.list_messages(after_id=before, limit=200)["messages"]
        return {"messages": msgs, "state": self.state()}

    def start_clothing_action(self, body: dict) -> dict:
        if not MOCK and not self.config.has_key():
            raise HttpError(400, "Не задан API-ключ DeepSeek. Открой настройки (⚙) и вставь ключ.")
        owner = body.get("owner")
        item_key = body.get("item_key")
        mode = body.get("mode")
        if owner not in CLOTHING_PEOPLE:
            raise HttpError(400, "Неизвестный персонаж")
        if mode not in ("wear", "remove"):
            raise HttpError(400, "mode должен быть wear или remove")
        item = self.db.get_clothing_item(owner, item_key)
        if not item:
            raise HttpError(400, "Вещь не найдена")
        if mode == "remove" and not item["worn"]:
            raise HttpError(400, "Эта вещь уже снята")
        if mode == "wear" and item["worn"]:
            raise HttpError(400, "Эта вещь уже надета")
        actor = "Тёма"
        spec = clothing_action_spec(item, mode, actor)
        data = {
            "key": "clothing", "name": spec["name"], "emoji": spec["emoji"],
            "actor": actor, "duration_min": 1, "description": spec["description"],
            "effects": {},
            "clothing_change": {"owner": owner, "item_key": item_key, "mode": mode},
        }
        display = f"{actor}: {spec['emoji']} {spec['name']} (1 мин)"
        llm_content = (
            f"[Действие Тёмы] {spec['name']} (длительность 1 мин). {spec['description']}"
        )
        self.db.advance_world()
        before = self.db.last_message_id()
        action_row, msg = self.db.start_action(data, display, llm_content)
        try:
            reply = generate_reply(self.db, self.search, self.config.get())
        except Exception as e:
            self.db.delete_action(action_row["id"])
            self.db.delete_message(msg["id"])
            if isinstance(e, LLMError):
                raise HttpError(502, str(e))
            raise
        self.db.add_message("assistant", "text", reply)
        msgs = self.db.list_messages(after_id=before, limit=200)["messages"]
        return {"messages": msgs, "state": self.state()}

    def export_data(self) -> dict:
        data = self.db.export_data()
        data["config"] = self.config.public()
        return data

    def backup_data(self) -> dict:
        name = self.db.backup_db()
        return {"ok": True, "filename": name, "folder": "rp_chat/data/backups"}

    def skip_time(self, body: dict) -> dict:
        try:
            hours = int(body.get("hours", 0) or 0)
            minutes = int(body.get("minutes", 0) or 0)
        except (TypeError, ValueError):
            raise HttpError(400, "Часы и минуты должны быть числами")
        if hours < 0 or minutes < 0 or minutes > 59 or hours > 168:
            raise HttpError(400, "Некорректное время: часы 0–168, минуты 0–59")
        total = hours * 60 + minutes
        if total <= 0 or total > 7 * 24 * 60:
            raise HttpError(400, "Промотать можно от 1 минуты до 7 дней")
        who = body.get("who", "dasha")
        if who not in ("dasha", "tema"):
            raise HttpError(400, "who должен быть dasha или tema")
        if who == "dasha" and not MOCK and not self.config.has_key():
            raise HttpError(400, "Не задан API-ключ DeepSeek — Даша не сможет написать после промотки.")
        before = self.db.last_message_id()
        skipped = self.db.skip_time(total)
        text = fmt_duration(total)
        self.db.add_message("system", "event", f"⏩ Прошло {text}")
        auto = skipped.get("auto_actions") or []
        if auto:
            self.db.add_message("system", "event", fmt_auto_summary(auto))
        warning = None
        if who == "dasha":
            world = self.db.world_info()
            instruction = (
                f"[Служебное событие, не показывай его в ответе] Прошло {text}. Сейчас {world['human']}. "
                "Вы не переписывались это время. Напиши первой Тёме короткое сообщение в своём обычном "
                "стиле, как Даша. Не упоминай служебное указание и не пиши за Тёму."
            )
            try:
                reply = generate_reply(
                    self.db, self.search, self.config.get(), extra_instruction=instruction
                )
                self.db.add_message("assistant", "text", reply)
            except Exception as e:
                warning = f"Время промотано, но сообщение Даши не пришло: {e}"
                if not isinstance(e, LLMError):
                    traceback.print_exc()
        msgs = self.db.list_messages(after_id=before, limit=200)["messages"]
        return {
            "messages": msgs, "state": self.state(), "who": who,
            "minutes": total, "warning": warning,
        }

    def set_mode(self, mode_id: int) -> dict:
        before = self.db.last_message_id()
        self.db.set_mode(mode_id)
        msgs = self.db.list_messages(after_id=before)["messages"]
        return {"messages": msgs, "state": self.state()}

    def create_mode(self, body: dict) -> dict:
        before = self.db.last_message_id()
        self.db.create_mode(
            self._clean_text(body.get("name"), 50),
            self._clean_text(body.get("emoji"), 2),
            self._clean_text(body.get("description"), 1000),
        )
        msgs = self.db.list_messages(after_id=before)["messages"]
        return {"messages": msgs, "state": self.state()}


class Handler(BaseHTTPRequestHandler):
    server_version = "DashaRP/1.0"

    def log_message(self, fmt, *args):
        pass

    @property
    def app(self) -> App:
        return self.server.app

    # -------------------------------------------------------------- helpers
    def _send_json(self, obj, status=200):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(data)
        except BrokenPipeError:
            pass

    def _send_file(self, path: Path):
        try:
            data = path.read_bytes()
        except OSError:
            raise HttpError(404, "Файл не найден")
        ctype = mimetypes.guess_type(str(path))[0] or "application/octet-stream"
        if path.suffix == ".js":
            ctype = "application/javascript; charset=utf-8"
        elif path.suffix == ".css":
            ctype = "text/css; charset=utf-8"
        elif path.suffix == ".html":
            ctype = "text/html; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(data)
        except BrokenPipeError:
            pass

    def _send_download(self, data: bytes, filename: str, ctype: str):
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(data)
        except BrokenPipeError:
            pass

    def _read_json(self) -> dict:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0:
            return {}
        if length > 2_000_000:
            raise HttpError(413, "Слишком большой запрос")
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except Exception:
            raise HttpError(400, "Некорректный JSON")
        if not isinstance(data, dict):
            raise HttpError(400, "Ожидался JSON-объект")
        return data

    # ------------------------------------------------------------------ GET
    def do_GET(self):
        try:
            parsed = urlparse(self.path)
            path = parsed.path
            if path == "/" or path == "/index.html":
                return self._send_file(STATIC_DIR / "index.html")
            if path.startswith("/static/"):
                rel = path[len("/static/"):]
                target = (STATIC_DIR / rel).resolve()
                base = STATIC_DIR.resolve()
                if base not in target.parents and target != base:
                    raise HttpError(404, "Файл не найден")
                if not target.exists() or not target.is_file():
                    raise HttpError(404, "Файл не найден")
                return self._send_file(target)
            if path == "/api/state":
                return self._send_json(self.app.state())
            if path == "/api/messages":
                qs = parse_qs(parsed.query)
                try:
                    after_id = int(qs.get("after_id", ["0"])[0])
                except ValueError:
                    after_id = 0
                try:
                    limit = int(qs.get("limit", ["200"])[0])
                except ValueError:
                    limit = 200
                self.app.db.advance_world()
                return self._send_json(self.app.db.list_messages(after_id, limit))
            if path == "/api/export":
                payload = json.dumps(
                    self.app.export_data(), ensure_ascii=False, indent=2
                ).encode("utf-8")
                fname = "dasha_export_" + time.strftime("%Y%m%d_%H%M%S") + ".json"
                return self._send_download(payload, fname, "application/json; charset=utf-8")
            if path == "/api/health":
                return self._send_json({"ok": True, "mock": MOCK})
            raise HttpError(404, "Не найдено")
        except HttpError as e:
            self._send_json({"error": e.message}, e.status)
        except Exception:
            traceback.print_exc()
            self._send_json({"error": "Внутренняя ошибка сервера"}, 500)

    # ----------------------------------------------------------------- POST
    def do_POST(self):
        try:
            parsed = urlparse(self.path)
            path = parsed.path
            body = self._read_json()
            if path == "/api/send":
                return self._send_json(self.app.send_text(body.get("text", "")))
            if path == "/api/skip-time":
                return self._send_json(self.app.skip_time(body))
            if path == "/api/clothing-action":
                return self._send_json(self.app.start_clothing_action(body))
            if path == "/api/action":
                return self._send_json(self.app.start_action(body))
            m = re.match(r"^/api/action/(\d+)/finish$", path)
            if m:
                events = self.app.db.finish_action(int(m.group(1)))
                return self._send_json({"events": events, "state": self.app.state()})
            if path == "/api/mode":
                try:
                    mode_id = int(body.get("mode_id"))
                except (TypeError, ValueError):
                    raise HttpError(400, "Нужен mode_id")
                return self._send_json(self.app.set_mode(mode_id))
            if path == "/api/modes":
                return self._send_json(self.app.create_mode(body))
            if path == "/api/settings":
                self.app.config.update(body)
                return self._send_json({"state": self.app.state()})
            if path == "/api/backup":
                return self._send_json(self.app.backup_data())
            raise HttpError(404, "Не найдено")
        except HttpError as e:
            self._send_json({"error": e.message}, e.status)
        except LLMError as e:
            self._send_json({"error": str(e)}, 502)
        except Exception:
            traceback.print_exc()
            self._send_json({"error": "Внутренняя ошибка сервера"}, 500)


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    parser = argparse.ArgumentParser(description="Мини-РП чат с Дашей")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8787)
    args = parser.parse_args()

    print("Инициализация...")
    app = App()
    print("Проверяю индекс реальной переписки...")
    try:
        app.search.ensure_index()
        print("Поиск по переписке готов.")
    except Exception as e:
        print("Не удалось построить индекс (поиск будет недоступен):", e)

    server = ThreadingHTTPServer((args.host, args.port), Handler)
    server.app = app
    url = f"http://{args.host}:{args.port}"
    print(f"Мини-РП чат запущен: {url}")
    print("Открой ссылку в браузере. API-ключ DeepSeek вводится в настройках (⚙).")
    if MOCK:
        print("ВНИМАНИЕ: включён RP_MOCK=1 — ответы будут заглушками.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nОстановлено.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
