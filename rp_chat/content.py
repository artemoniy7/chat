# -*- coding: utf-8 -*-
"""Контент мира: режимы, действия, характеристики и их начальные значения.

Здесь нет логики — только данные, которые легко править.
"""

# ---------------------------------------------------------------------------
# Характеристики (проценты 0..100)
# ---------------------------------------------------------------------------

DASHA_STATS = [
    {"key": "mood", "label": "Настроение", "initial": 72},
    {"key": "anxiety", "label": "Тревога", "initial": 30},
    {"key": "comfort", "label": "Комфорт", "initial": 78},
    {"key": "trust", "label": "Доверие", "initial": 86},
    {"key": "energy", "label": "Энергия", "initial": 65},
    {"key": "affection", "label": "Нежность", "initial": 68},
    {"key": "arousal", "label": "Возбуждение", "initial": 18},
    {"key": "hunger", "label": "Голод", "initial": 25},
    {"key": "thirst", "label": "Жажда", "initial": 22},
    {"key": "pee", "label": "По-маленькому", "initial": 20},
    {"key": "poop", "label": "По-большому", "initial": 15},
]

# Характеристики Тёмы убраны из интерфейса и промпта по просьбе пользователя.
# Старые колонки tema_* могут оставаться в уже существующей базе, но не используются.

# Плоские имена колонок в SQLite
STAT_COLUMNS = [f"dasha_{s['key']}" for s in DASHA_STATS]
STAT_LABELS = {f"dasha_{s['key']}": "Даша · " + s["label"] for s in DASHA_STATS}

DEFAULT_DASHA_WANTS = ["обниматься", "выпить чаю", "чтобы Тёма был рядом"]

# Насколько в минуту «мира» растут/падают естественные потребности.
DRIFT_RATES = {
    "dasha_hunger": 0.18, "dasha_thirst": 0.24, "dasha_pee": 0.30, "dasha_poop": 0.12,
    "dasha_energy": -0.05, "dasha_arousal": -0.08, "dasha_affection": -0.01,
}

# ---------------------------------------------------------------------------
# Одежда
# ---------------------------------------------------------------------------

CLOTHING_SLOT_ORDER = [
    "head", "outer", "top", "bottom", "underwear_top", "underwear_bottom", "socks", "shoes",
]
CLOTHING_SLOT_LABELS = {
    "head": "Голова",
    "outer": "Верхняя одежда",
    "top": "Верх",
    "bottom": "Низ",
    "underwear_top": "Бельё · верх",
    "underwear_bottom": "Бельё · низ",
    "socks": "Носки",
    "shoes": "Обувь",
}
CLOTHING_PEOPLE = {
    "dasha": {"name": "Даша", "gen": "Даши", "dat": "Даше", "acc": "Дашу", "actor": "Даша"},
    "tema": {"name": "Тёма", "gen": "Тёмы", "dat": "Тёме", "acc": "Тёму", "actor": "Тёма"},
}
CLOTHING_ACC = {
    "Ободок": "ободок", "Шапка": "шапку", "Куртка": "куртку",
    "Футболка": "футболку", "Кофта": "кофту", "Шорты": "шорты",
    "Юбка": "юбку", "Штаны": "штаны", "Лифчик": "лифчик",
    "Трусики": "трусики", "Трусы": "трусы", "Носки": "носки",
    "Тапочки": "тапочки", "Кроссовки": "кроссовки",
}

CLOTHING_ITEMS = [
    # Даша
    {"owner": "dasha", "slot": "head", "item_key": "obodok", "name": "Ободок", "emoji": "🎀", "worn": 1, "sort": 1},
    {"owner": "dasha", "slot": "head", "item_key": "shapka", "name": "Шапка", "emoji": "🧢", "worn": 0, "sort": 2},
    {"owner": "dasha", "slot": "outer", "item_key": "kurtka", "name": "Куртка", "emoji": "🧥", "worn": 0, "sort": 10},
    {"owner": "dasha", "slot": "top", "item_key": "futbolka", "name": "Футболка", "emoji": "👕", "worn": 1, "sort": 20},
    {"owner": "dasha", "slot": "top", "item_key": "kofte", "name": "Кофта", "emoji": "🧶", "worn": 0, "sort": 21},
    {"owner": "dasha", "slot": "bottom", "item_key": "shorty", "name": "Шорты", "emoji": "🩳", "worn": 1, "sort": 30},
    {"owner": "dasha", "slot": "bottom", "item_key": "yubka", "name": "Юбка", "emoji": "👗", "worn": 0, "sort": 31},
    {"owner": "dasha", "slot": "bottom", "item_key": "shtany", "name": "Штаны", "emoji": "👖", "worn": 0, "sort": 32},
    {"owner": "dasha", "slot": "underwear_top", "item_key": "lifchik", "name": "Лифчик", "emoji": "👙", "worn": 1, "sort": 40},
    {"owner": "dasha", "slot": "underwear_bottom", "item_key": "trusiki", "name": "Трусики", "emoji": "🩲", "worn": 1, "sort": 50},
    {"owner": "dasha", "slot": "socks", "item_key": "noski", "name": "Носки", "emoji": "🧦", "worn": 1, "sort": 60},
    {"owner": "dasha", "slot": "shoes", "item_key": "tapochki", "name": "Тапочки", "emoji": "🩴", "worn": 1, "sort": 70},
    {"owner": "dasha", "slot": "shoes", "item_key": "krossovki", "name": "Кроссовки", "emoji": "👟", "worn": 0, "sort": 71},
    # Тёма
    {"owner": "tema", "slot": "head", "item_key": "shapka", "name": "Шапка", "emoji": "🧢", "worn": 0, "sort": 1},
    {"owner": "tema", "slot": "outer", "item_key": "kurtka", "name": "Куртка", "emoji": "🧥", "worn": 0, "sort": 10},
    {"owner": "tema", "slot": "top", "item_key": "futbolka", "name": "Футболка", "emoji": "👕", "worn": 1, "sort": 20},
    {"owner": "tema", "slot": "top", "item_key": "kofte", "name": "Кофта", "emoji": "🧶", "worn": 0, "sort": 21},
    {"owner": "tema", "slot": "bottom", "item_key": "shtany", "name": "Штаны", "emoji": "👖", "worn": 1, "sort": 30},
    {"owner": "tema", "slot": "bottom", "item_key": "shorty", "name": "Шорты", "emoji": "🩳", "worn": 0, "sort": 31},
    {"owner": "tema", "slot": "underwear_bottom", "item_key": "trusy", "name": "Трусы", "emoji": "🩲", "worn": 1, "sort": 50},
    {"owner": "tema", "slot": "socks", "item_key": "noski", "name": "Носки", "emoji": "🧦", "worn": 1, "sort": 60},
    {"owner": "tema", "slot": "shoes", "item_key": "tapochki", "name": "Тапочки", "emoji": "🩴", "worn": 1, "sort": 70},
    {"owner": "tema", "slot": "shoes", "item_key": "krossovki", "name": "Кроссовки", "emoji": "👟", "worn": 0, "sort": 71},
]
CLOTHING_BY_OWNER = {}
for _ci in CLOTHING_ITEMS:
    CLOTHING_BY_OWNER.setdefault(_ci["owner"], {})[_ci["item_key"]] = _ci


def clothing_action_spec(item: dict, mode: str, actor: str) -> dict:
    """Название/описание действия «снять» или «надеть» для одежды."""
    owner = item["owner"]
    person = CLOTHING_PEOPLE[owner]
    is_self = (actor == person["actor"])
    if mode == "remove":
        name = ("Снять с себя: " if is_self else f"Снять с {person['gen']}: ") + item["name"]
        who = "Ты снимаешь с себя" if is_self else f"{actor} снимает с {person['gen']}"
    else:
        name = ("Надеть на себя: " if is_self else f"Надеть на {person['acc']}: ") + item["name"]
        who = "Ты надеваешь на себя" if is_self else f"{actor} надевает на {person['acc']}"
    acc = CLOTHING_ACC.get(item["name"], item["name"].lower())
    return {
        "name": name,
        "emoji": item["emoji"],
        "description": f"{who} {acc}.",
    }

# ---------------------------------------------------------------------------
# Режимы / локации
# ---------------------------------------------------------------------------

BUILTIN_MODES = [
    {
        "key": "texting",
        "name": "Переписка",
        "emoji": "💬",
        "description": "Вы переписываетесь в Telegram на расстоянии — как обычно.",
        "hint": (
            "Вы на расстоянии: ты во Владимире, Тёма в Москве. Вы пишете друг другу "
            "сообщения, физически рядом никого нет. Можно слать тёплые слова, мемы, "
            "планы, рассказывать, как прошёл день."
        ),
        "sort": 10,
    },
    {
        "key": "walk",
        "name": "Прогулка",
        "emoji": "🚶",
        "description": "Вы вместе гуляете по улице или парку. Можно держаться за руки и обниматься.",
        "hint": (
            "Вы физически вместе на прогулке (Тёма приехал к тебе). Вокруг улица, парк, "
            "можно зайти в кафе. Физическая близость и нежность здесь естественны. "
            "Свои действия запускай через dasha_action; не описывай их только звёздочками."
        ),
        "sort": 20,
    },
    {
        "key": "home_her",
        "name": "Дома у Даши",
        "emoji": "🏠",
        "description": "Тёма у тебя дома. Уютно: чай, аниме, можно лежать рядом.",
        "hint": (
            "Тёма у тебя дома, вы вдвоём в твоей комнате/квартире. Уютно и безопасно: "
            "можно пить чай, смотреть аниме, лежать рядом, обниматься. Свои действия "
            "запускай через dasha_action, а не описывай их только звёздочками."
        ),
        "sort": 30,
    },
    {
        "key": "home_his",
        "name": "Дома у Тёмы",
        "emoji": "🛋️",
        "description": "Ты у Тёмы дома. Можно провести вечер вдвоём.",
        "hint": (
            "Ты у Тёмы дома, вы вдвоём. Можно пить чай, смотреть аниме, лежать рядом, "
            "обниматься. Свои действия запускай через dasha_action, а не описывай их "
            "только звёздочками."
        ),
        "sort": 40,
    },
    {
        "key": "video",
        "name": "Видеозвонок",
        "emoji": "📹",
        "description": "Вы созваниваетесь по видео и видите друг друга на экране.",
        "hint": (
            "Вы созваниваетесь по видеосвязи. Ты видишь Тёму на экране, он тебя. Можно "
            "улыбаться, болтать, показывать кота или комнату; физически ты у себя дома."
        ),
        "sort": 50,
    },
]

# ---------------------------------------------------------------------------
# Каталог действий.
#
# Поля:
#   key, name, emoji, duration_min, group, modes, actor, description, effects,
#   quick_for
# modes: список ключей режимов или ["*"] (доступно везде).
# Для кастомных режимов доступны действия с "physical" (walk/home) и "video".
# ---------------------------------------------------------------------------

def _act(key, name, emoji, duration_min, group, modes, actor, description, effects=None, quick_for=""):
    return {
        "key": key,
        "name": name,
        "emoji": emoji,
        "duration_min": duration_min,
        "group": group,
        "modes": modes,
        "actor": actor,
        "description": description,
        "effects": effects or {},
        "quick_for": [m for m in quick_for.split(",") if m],
    }


ACTIONS = [
    # --- Быт (доступно во всех режимах) -----------------------------------
    _act("eat_dasha", "Поесть", "🍽️", 15, "Быт", ["*"], "Даша",
         "Даша ест.",
         {"dasha_hunger": -45, "dasha_mood": 4, "dasha_energy": 5}),
    _act("drink_dasha", "Выпить воды", "💧", 2, "Быт", ["*"], "Даша",
         "Даша пьёт воду.",
         {"dasha_thirst": -35, "dasha_energy": 2}),
    _act("pee_dasha", "По-маленькому", "🚽", 3, "Быт", ["*"], "Даша",
         "Даша ненадолго выходит в туалет по-маленькому.",
         {"dasha_pee": -90}),
    _act("poop_dasha", "По-большому", "🚽", 10, "Быт", ["*"], "Даша",
         "Даша ненадолго выходит в туалет по-большому.",
         {"dasha_poop": -90}),
    _act("sleep", "Поспать", "😴", 120, "Быт", ["*"], "Оба",
         "Вы оба ложитесь спать и отдыхаете.",
         {"dasha_energy": 45, "dasha_mood": 5, "dasha_anxiety": -10}),
    _act("sleep_dasha", "Поспать", "😴", 120, "Быт", ["*"], "Даша",
         "Даша ложится поспать.",
         {"dasha_energy": 45, "dasha_mood": 5, "dasha_anxiety": -10}),

    # --- Нежность (физически рядом) ----------------------------------------
    _act("hug", "Обнять Дашу", "🤗", 1, "Нежность",
         ["walk", "home_her", "home_his"], "Тёма",
         "Тёма обнимает Дашу.",
         {"dasha_comfort": 8, "dasha_affection": 10, "dasha_mood": 4},
         quick_for="walk,home_her,home_his"),
    _act("kiss_cheek", "Поцеловать в щёку", "😽", 1, "Нежность",
         ["walk", "home_her", "home_his"], "Тёма",
         "Тёма целует Дашу в щёку.",
         {"dasha_affection": 8, "dasha_comfort": 5, "dasha_mood": 4},
         quick_for="walk,home_her,home_his"),
    _act("kiss_neck", "Поцеловать в шею", "💋", 1, "Нежность",
         ["walk", "home_her", "home_his"], "Тёма",
         "Тёма целует Дашу в шею — её любимая зона.",
         {"dasha_arousal": 10, "dasha_affection": 10, "dasha_comfort": 6,
          "dasha_mood": 4},
         quick_for="walk,home_her,home_his"),
    _act("kiss_lips", "Поцеловать в губы", "💋", 1, "Нежность",
         ["walk", "home_her", "home_his"], "Тёма",
         "Тёма целует Дашу в губы.",
         {"dasha_arousal": 8, "dasha_affection": 10, "dasha_comfort": 6},
         quick_for="walk,home_her,home_his"),
    _act("hold_hand", "Взять за руку", "🤝", 3, "Нежность",
         ["walk", "home_her", "home_his"], "Тёма",
         "Тёма берёт Дашу за руку.",
         {"dasha_comfort": 6, "dasha_affection": 8, "dasha_anxiety": -3},
         quick_for="walk"),
    _act("pet", "Погладить по голове", "🫳", 2, "Нежность",
         ["walk", "home_her", "home_his"], "Тёма",
         "Тёма гладит Дашу по голове.",
         {"dasha_comfort": 6, "dasha_mood": 4, "dasha_anxiety": -4},
         quick_for="home_her,home_his"),
    _act("spoon", "Обнять со спины", "🫂", 2, "Нежность",
         ["home_her", "home_his"], "Тёма",
         "Тёма обнимает Дашу со спины.",
         {"dasha_comfort": 8, "dasha_affection": 10, "dasha_arousal": 4},
         quick_for="home_her,home_his"),
    _act("whisper", "Шепнуть на ухо", "🗣️", 1, "Нежность",
         ["walk", "home_her", "home_his"], "Тёма",
         "Тёма шепчет Даше что-то на ухо.",
         {"dasha_arousal": 5, "dasha_affection": 8, "dasha_mood": 3}),

    # --- Дом ---------------------------------------------------------------
    _act("tea", "Налить чай", "🍵", 5, "Дом",
         ["home_her", "home_his"], "Тёма",
         "Тёма наливает чай.",
         {"dasha_thirst": -30, "dasha_comfort": 5, "dasha_mood": 3},
         quick_for="home_her,home_his"),
    _act("anime", "Включить аниме", "📺", 25, "Дом",
         ["home_her", "home_his"], "Тёма",
         "Вы вместе включаете аниме и смотрите.",
         {"dasha_mood": 8, "dasha_comfort": 8, "dasha_energy": -3},
         quick_for="home_her,home_his"),
    _act("blanket", "Укрыть пледом", "🛌", 2, "Дом",
         ["home_her", "home_his"], "Тёма",
         "Тёма укрывает Дашу пледом.",
         {"dasha_comfort": 6, "dasha_mood": 3},
         quick_for="home_her,home_his"),
    _act("lie", "Полежать рядом", "🛋️", 20, "Дом",
         ["home_her", "home_his"], "Оба",
         "Вы вместе лежите рядом.",
         {"dasha_comfort": 8, "dasha_affection": 8, "dasha_arousal": 3,
          "dasha_energy": 4},
         quick_for="home_her,home_his"),

    # --- Прогулка ----------------------------------------------------------
    _act("coffee", "Купить кофе", "☕", 10, "Прогулка",
         ["walk"], "Тёма",
         "Тёма покупает вам кофе.",
         {"dasha_thirst": -20, "dasha_energy": 5, "dasha_mood": 3},
         quick_for="walk"),
    _act("bench", "Присесть на скамейку", "🌳", 10, "Прогулка",
         ["walk"], "Оба",
         "Вы садитесь отдохнуть на скамейку.",
         {"dasha_energy": 5, "dasha_comfort": 4, "dasha_mood": 3},
         quick_for="walk"),

    # --- Видеозвонок --------------------------------------------------------
    _act("smile", "Улыбнуться", "😊", 1, "Видеозвонок",
         ["video"], "Тёма",
         "Тёма улыбается в камеру.",
         {"dasha_mood": 3, "dasha_comfort": 2},
         quick_for="video"),
    _act("show_cat", "Показать кота", "🐈", 2, "Видеозвонок",
         ["video"], "Тёма",
         "Тёма показывает Даше кота.",
         {"dasha_mood": 5, "dasha_comfort": 3},
         quick_for="video"),
    _act("talk", "Поговорить", "💬", 10, "Видеозвонок",
         ["video", "home_her", "home_his", "walk"], "Оба",
         "Вы разговариваете.",
         {"dasha_comfort": 5, "dasha_mood": 3},
         quick_for="video"),
    _act("miss", "Сказать, что скучаешь", "🥺", 1, "Видеозвонок",
         ["video"], "Тёма",
         "Тёма говорит, что скучает.",
         {"dasha_affection": 8, "dasha_mood": 4},
         quick_for="video"),

    # --- Переписка ----------------------------------------------------------
    _act("write", "Написать тёплое сообщение", "💌", 1, "Переписка",
         ["texting"], "Тёма",
         "Тёма пишет Даше тёплое сообщение.",
         {"dasha_mood": 3, "dasha_affection": 4},
         quick_for="texting"),
    _act("meme", "Скинуть мем", "😂", 1, "Переписка",
         ["texting"], "Тёма",
         "Тёма скидывает Даше мем.",
         {"dasha_mood": 4},
         quick_for="texting"),
    _act("call", "Позвонить", "📞", 1, "Переписка",
         ["texting"], "Тёма",
         "Тёма звонит Даше; скоро можно перейти в режим видеозвонка.",
         {"dasha_affection": 4, "dasha_comfort": 3},
         quick_for="texting"),
    _act("goodnight", "Пожелать спокойной ночи", "🌙", 1, "Переписка",
         ["texting"], "Тёма",
         "Тёма желает Даше спокойной ночи.",
         {"dasha_mood": 2, "dasha_affection": 3}),

    # --- Универсальное «поговорить» для кастомных сцен ----------------------
    _act("talk_any", "Поговорить", "💬", 10, "Нежность",
         ["walk", "home_her", "home_his"], "Оба",
         "Вы разговариваете друг с другом.",
         {"dasha_comfort": 5, "dasha_mood": 3}),
]

ACTION_BY_KEY = {a["key"]: a for a in ACTIONS}

# Зеркальные действия, которые Даша может запустить сама (орфография/род).
DASHA_MIRROR_NAMES = {
    "hug": "Обнять Тёму",
    "kiss_cheek": "Поцеловать Тёму в щёку",
    "kiss_neck": "Поцеловать Тёму в шею",
    "kiss_lips": "Поцеловать Тёму в губы",
    "hold_hand": "Взять Тёму за руку",
    "pet": "Погладить Тёму по голове",
    "spoon": "Обнять Тёму со спины",
    "whisper": "Шепнуть Тёме на ухо",
    "tea": "Налить чай",
    "anime": "Включить аниме",
    "blanket": "Укрыть Тёму пледом",
    "lie": "Полежать рядом",
    "coffee": "Купить кофе",
    "bench": "Присесть на скамейку",
    "smile": "Улыбнуться",
    "show_cat": "Показать кота",
    "talk": "Поговорить",
    "miss": "Сказать, что скучаешь",
    "write": "Написать тёплое сообщение",
    "meme": "Скинуть мем",
    "call": "Позвонить",
    "goodnight": "Пожелать спокойной ночи",
}

# Все действия, которые Даша может выбрать через dasha_action.
DASHA_ACTIONS_BY_KEY = {}
for _a in ACTIONS:
    if _a["actor"] == "Даша":
        DASHA_ACTIONS_BY_KEY[_a["key"]] = _a
for _a in ACTIONS:
    if _a["actor"] != "Даша" and _a["key"] in DASHA_MIRROR_NAMES:
        _key = "d_" + _a["key"]
        DASHA_ACTIONS_BY_KEY[_key] = {
            **_a, "key": _key, "name": DASHA_MIRROR_NAMES[_a["key"]], "actor": "Даша",
        }

# Что Даша делает сама, когда её потребности доходят до порога.
# Используется и в промпте (инструмент dasha_action), и при промотке времени.
DASHA_AUTO_ACTIONS = {
    "pee": "pee_dasha",
    "poop": "poop_dasha",
    "eat": "eat_dasha",
    "drink": "drink_dasha",
    "sleep": "sleep_dasha",
}

AUTO_CARE = [
    {"need": "dasha_pee", "action": "pee_dasha", "threshold": 80, "low": False},
    {"need": "dasha_poop", "action": "poop_dasha", "threshold": 85, "low": False},
    {"need": "dasha_hunger", "action": "eat_dasha", "threshold": 80, "low": False},
    {"need": "dasha_thirst", "action": "drink_dasha", "threshold": 80, "low": False},
    {"need": "dasha_energy", "action": "sleep_dasha", "threshold": 15, "low": True},
]

# Ключи «быстрых» действий для кастомного режима
CUSTOM_QUICK_KEYS = ["hug", "kiss_cheek", "pet", "talk_any", "hold_hand"]


def is_available(action: dict, mode: dict) -> bool:
    """Доступно ли действие в данном режиме."""
    modes = action["modes"]
    if "*" in modes:
        return True
    key = mode["key"]
    if key in modes:
        return True
    # кастомный режим — это «вы вместе где-то», как физическая сцена
    if mode.get("is_custom") and any(m in modes for m in ("walk", "home_her", "home_his", "video")):
        return True
    return False


def actions_for_mode(mode: dict):
    """Список действий для режима + быстрые."""
    available = [a for a in ACTIONS if is_available(a, mode)]
    if mode.get("is_custom"):
        quick_keys = CUSTOM_QUICK_KEYS
    else:
        quick_keys = [a["key"] for a in ACTIONS if mode["key"] in a["quick_for"]]
    quick = [a for a in available if a["key"] in quick_keys]
    return available, quick


def dasha_actions_for_mode(mode: dict):
    """Действия, которые Даша может запустить сама в текущей сцене."""
    return [a for a in DASHA_ACTIONS_BY_KEY.values() if is_available(a, mode)]


def stats_for_client():
    """Метаданные характеристик для фронтенда."""
    return {
        "dasha": [{"key": s["key"], "label": s["label"]} for s in DASHA_STATS],
    }
