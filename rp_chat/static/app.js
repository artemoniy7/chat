'use strict';

const $ = (id) => document.getElementById(id);
const MONTHS = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];
const WORLD_TZ = 'Europe/Moscow';
const worldFormatter = new Intl.DateTimeFormat('ru-RU', {
  timeZone: WORLD_TZ, year: 'numeric', month: 'numeric', day: 'numeric',
  hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
});

let stateData = null;
let lastMessageId = 0;
let lastDay = '';
let busy = false;
let worldOffset = 0;
const actionTimers = new Map();
let toastTimer = null;
let pollTimer = null;
let clockTimer = null;

const messagesEl = $('messages');
const inputEl = $('input');
const sendBtn = $('sendBtn');
const typingEl = $('typing');
const modalBackdrop = $('modalBackdrop');
const modalTitle = $('modalTitle');
const modalBody = $('modalBody');
const sidebar = $('sidebar');
const sidebarOverlay = $('sidebarOverlay');

// ------------------------------------------------------------------ helpers
async function api(path, opts = {}) {
  const init = { method: opts.method || 'GET', headers: { 'Content-Type': 'application/json' } };
  if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
  const res = await fetch(path, init);
  let data = null;
  try { data = await res.json(); } catch (e) { /* ignore */ }
  if (!res.ok) throw new Error((data && data.error) || ('Ошибка HTTP ' + res.status));
  return data;
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function toast(message, isError = false) {
  const el = $('toast');
  el.textContent = message;
  el.classList.remove('hidden', 'error');
  if (isError) el.classList.add('error');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 4200);
}

function dayLabel(iso) {
  if (!iso || iso.length < 10) return '';
  const y = iso.slice(0, 4), m = parseInt(iso.slice(5, 7), 10), d = parseInt(iso.slice(8, 10), 10);
  return `${d} ${MONTHS[m - 1] || ''} ${y}`;
}

function shortDate(iso) {
  if (!iso || iso.length < 10) return '';
  const y = iso.slice(0, 4), m = parseInt(iso.slice(5, 7), 10), d = parseInt(iso.slice(8, 10), 10);
  return `${d} ${MONTHS[m - 1] || ''} ${y}`;
}

function timeOf(worldTime) {
  return worldTime ? worldTime.slice(11, 16) : '';
}

function clampPct(v) {
  const n = Number(v);
  return Math.max(0, Math.min(100, isNaN(n) ? 0 : n));
}

function fmtRemaining(sec) {
  sec = Math.max(0, Math.round(sec));
  if (sec >= 60) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return s ? `${m} мин ${s} с` : `${m} мин`;
  }
  return `${sec} с`;
}

// -------------------------------------------------------------------- clock
function applyWorld(world) {
  if (!world) return;
  worldOffset = world.epoch - world.server_now;
  updateClock();
}

function updateClock() {
  if (!stateData) return;
  const epoch = Date.now() / 1000 + worldOffset;
  const parts = {};
  worldFormatter.formatToParts(new Date(epoch * 1000)).forEach((p) => { parts[p.type] = p.value; });
  const day = String(parts.day || '01').padStart(2, '0');
  const monthIndex = Math.max(0, Math.min(11, Number(parts.month || 1) - 1));
  const year = parts.year || '';
  const time = String(parts.hour || '00').padStart(2, '0') + ':' + String(parts.minute || '00').padStart(2, '0');
  $('worldDate').textContent = `${day} ${MONTHS[monthIndex]} ${year}`;
  $('worldClock').textContent = time;
  $('headerDate').textContent = `${day} ${MONTHS[monthIndex]}`;
  $('headerClock').textContent = time;
  updateActionTimers();
}

function updateActionTimers() {
  document.querySelectorAll('.action-card[data-action-id]').forEach((card) => {
    const id = Number(card.dataset.actionId);
    const t = actionTimers.get(id);
    if (!t) return;
    const rem = Math.max(0, (t.endsAt - Date.now()) / 1000);
    const timeEl = card.querySelector('.action-card-time');
    if (timeEl) timeEl.textContent = rem > 0 ? 'осталось ' + fmtRemaining(rem) : 'завершается…';
    const bar = card.querySelector('.action-progress > i');
    if (bar) bar.style.width = Math.min(100, (rem / Math.max(1, t.durationSec)) * 100) + '%';
  });
}

// ------------------------------------------------------------ state render
function applyState(s) {
  stateData = s;
  applyWorld(s.world);

  const m = s.mode;
  $('modeEmoji').textContent = m.emoji || '💬';
  $('modeName').textContent = m.name;
  $('modeDesc').textContent = m.description || '';

  let sub = `${m.emoji || ''} ${m.name}`.trim();
  if (s.config.mock) sub += ' · mock-ответы';
  else if (!s.config.has_key) sub += ' · ключ не задан';
  else sub += ' · в сети';
  $('chatSub').textContent = sub;

  actionTimers.clear();
  (s.active_actions || []).forEach((a) => {
    actionTimers.set(a.id, {
      endsAt: Date.now() + Math.max(0, Number(a.remaining_sec) || 0) * 1000,
      durationSec: Math.max(1, (Number(a.duration_min) || 1) * 60),
    });
  });
  renderActiveActions(s.active_actions || []);
  renderStats(s);
  renderClothing(s.clothing || { dasha: [], tema: [] });
  renderSounds(s.sounds || []);
  renderSceneVisual(s.mode || {});
  renderIntimacy();

  const summary = s.scene_summary && s.scene_summary.summary ? s.scene_summary.summary : '';
  $('sceneSummary').textContent = summary ? 'Сцена: ' + summary : '';
  const memories = (s.memories || []).slice().reverse().slice(0, 4);
  const memEl = $('memories');
  if (!memories.length) {
    memEl.innerHTML = '<div class="empty-mini">Пока ничего важного не запомнено.</div>';
  } else {
    memEl.innerHTML = memories.map((mem) =>
      `<div class="memory-item"><b>${esc(mem.world_time.slice(0, 10))} · ${esc(mem.category)}</b>${esc(mem.text)}</div>`
    ).join('');
  }

  renderQuickActions(s.quick_actions || []);
}

function renderActiveActions(actions) {
  const container = $('activeActions');
  $('actionsCount').textContent = String(actions.length);
  if (!actions.length) {
    container.innerHTML = '<div class="empty-mini">Сейчас ничего не идёт.</div>';
    return;
  }
  container.innerHTML = actions.map((a) => `
    <div class="action-card" data-action-id="${a.id}">
      <div class="action-card-top">
        <div class="action-card-emoji">${esc(a.emoji)}</div>
        <div class="action-card-name">${esc(a.actor)} · ${esc(a.name)}</div>
        <div class="action-card-time"></div>
      </div>
      <div class="action-card-sound ${a.sound ? '' : 'pending'}">${a.sound ? '🔊 ' + esc(a.sound) : '🔊 придумывает звук…'}</div>
      <div class="action-progress"><i></i></div>
      <button class="action-finish" data-finish-action="${a.id}">⏩ Завершить сразу</button>
    </div>`).join('');
  container.querySelectorAll('[data-finish-action]').forEach((btn) => {
    btn.addEventListener('click', () => finishAction(Number(btn.dataset.finishAction)));
  });
  updateActionTimers();
}

function statRow(key, label, value) {
  const v = clampPct(value);
  return `<div class="stat-row">
    <div class="stat-row-top"><span>${esc(label)}</span><span class="stat-val">${v}%</span></div>
    <div class="stat-bar"><i class="bar-${esc(key)}" style="width:${v}%"></i></div>
  </div>`;
}

function wantsHtml(wants) {
  if (!wants || !wants.length) return '<span class="empty-mini">пока ничего</span>';
  return wants.map((w) => `<span class="want-chip">${esc(w)}</span>`).join('');
}

function renderStats(s) {
  const dasha = s.stats.dasha || [];
  $('dashaStats').innerHTML = dasha.map((x) => statRow(x.key, x.label, x.value)).join('');
  $('dashaWants').innerHTML = wantsHtml(s.dasha_wants || []);
  $('statsNote').textContent = s.stats_note ? 'Заметка: ' + s.stats_note : '';

  const mood = (dasha.find((x) => x.key === 'mood') || {}).value || 0;
  const anxiety = (dasha.find((x) => x.key === 'anxiety') || {}).value || 0;
  let emoji = '🐱';
  if (anxiety >= 65) emoji = '🥺';
  else if (mood >= 70 && anxiety < 55) emoji = '😊';
  else if (mood < 40) emoji = '😔';
  $('dashaMoodEmoji').textContent = emoji;
}

function groupingClothing(items) {
  const groups = [];
  let current = null;
  (items || []).forEach((it) => {
    if (!current || current.slot !== it.slot) {
      current = { slot: it.slot, label: it.slot_label || it.slot, items: [] };
      groups.push(current);
    }
    current.items.push(it);
  });
  return groups;
}

function renderSceneVisual(mode) {
  const known = ['texting', 'walk', 'home_her', 'home_his', 'video'];
  const key = known.includes(mode.key) ? mode.key : 'custom';
  const img = $('sceneVisualImg');
  if (img) img.src = `/static/scene_${key}.svg`;
}

function renderClothing(clothing) {
  const labels = { dasha: 'Даша', tema: 'Тёма' };
  const html = ['dasha', 'tema'].map((owner) => {
    const groups = groupingClothing(clothing[owner] || []);
    const body = groups.map((g) => `
      <div class="cloth-group">
        <div class="cloth-slot">${esc(g.label)}</div>
        <div class="cloth-items">
          ${g.items.map((it) => `<span class="cloth-chip ${it.worn ? 'worn' : ''}" title="${it.worn ? 'надето' : 'снято'}">${esc(it.emoji)} ${esc(it.name)}</span>`).join('')}
        </div>
      </div>`).join('');
    return `<div class="cloth-col"><div class="cloth-owner">${labels[owner]}</div>${body || '<div class="empty-mini">—</div>'}</div>`;
  }).join('');
  $('clothingPanel').innerHTML = html;
}

function renderSounds(sounds) {
  const latest = {};
  (sounds || []).forEach((s) => {
    if (s.character === 'Даша' || s.character === 'Тёма') latest[s.character] = s;
  });
  const html = ['Даша', 'Тёма'].map((name) => {
    const s = latest[name];
    return `<div class="sound-col">
      <div class="sound-owner">${name}</div>
      <div class="sound-value ${s ? '' : 'empty'}">${s ? esc(s.text) : '—'}</div>
    </div>`;
  }).join('');
  $('soundsPanel').innerHTML = html;
}

function renderQuickActions(actions) {
  const container = $('quickActions');
  const chips = actions.map((a) =>
    `<button class="quick-chip" data-quick-key="${esc(a.key)}" title="${esc(a.description)} (${a.duration_min} мин)">
      ${esc(a.emoji)} ${esc(a.name)} <span class="q-dur">${a.duration_min} мин</span>
    </button>`).join('');
  container.innerHTML = chips +
    `<button class="quick-chip" data-open-actions="1">⋯ Все действия</button>
     <button class="quick-chip" data-open-custom="1">＋ Своё</button>`;
}

// ----------------------------------------------------------------- messages
function scrollToBottom() {
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function isNearBottom() {
  return messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 160;
}

function showEmptyState() {
  const noKey = stateData && !stateData.config.mock && !stateData.config.has_key;
  messagesEl.innerHTML = `<div class="empty-state">
    <div class="big">🐈</div>
    <h3>Ты снова здесь</h3>
    <p>Это продолжение вашей истории. Напиши первое сообщение — или выбери действие под полем ввода.</p>
    ${noKey ? '<p style="margin-top:10px;color:#ffb3c3">Ключ DeepSeek пока не задан: открой ⚙ и вставь его, чтобы Даша отвечала.</p>' : ''}
  </div>`;
}

function appendDayDivider(iso) {
  const div = document.createElement('div');
  div.className = 'day-divider';
  div.textContent = dayLabel(iso);
  messagesEl.appendChild(div);
}

function buildMessageNodes(msg) {
  const time = timeOf(msg.world_time);
  const nodes = [];
  if (msg.role === 'user' && msg.kind === 'text') {
    const row = document.createElement('div');
    row.className = 'msg user';
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    const text = document.createElement('div');
    text.className = 'bubble-text';
    text.textContent = msg.content;
    const meta = document.createElement('div');
    meta.className = 'bubble-meta';
    meta.textContent = time;
    bubble.append(text, meta);
    row.appendChild(bubble);
    nodes.push(row);
  } else if (msg.role === 'assistant') {
    // Каждая строка ответа — отдельное сообщение в «телеге».
    let lines = String(msg.content || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (!lines.length) lines = [''];
    lines.forEach((line, idx) => {
      const row = document.createElement('div');
      row.className = 'msg assistant' + (idx > 0 ? ' cont' : '');
      if (idx === 0) {
        const avatar = document.createElement('div');
        avatar.className = 'avatar';
        avatar.textContent = 'Д';
        row.appendChild(avatar);
      }
      const bubble = document.createElement('div');
      bubble.className = 'bubble';
      const text = document.createElement('div');
      text.className = 'bubble-text';
      text.textContent = line;
      bubble.appendChild(text);
      if (idx === lines.length - 1) {
        const meta = document.createElement('div');
        meta.className = 'bubble-meta';
        meta.textContent = time;
        bubble.appendChild(meta);
      }
      row.appendChild(bubble);
      nodes.push(row);
    });
  } else if (msg.kind === 'sound') {
    const row = document.createElement('div');
    row.className = 'msg sound';
    const chip = document.createElement('div');
    chip.className = 'sound-chip';
    chip.textContent = msg.content;
    const small = document.createElement('small');
    small.textContent = time;
    chip.appendChild(small);
    row.appendChild(chip);
    nodes.push(row);
  } else if (msg.kind === 'action') {
    const row = document.createElement('div');
    row.className = 'msg action';
    const chip = document.createElement('div');
    chip.className = 'action-chip';
    chip.textContent = msg.content;
    const small = document.createElement('small');
    small.textContent = time;
    chip.appendChild(small);
    row.appendChild(chip);
    nodes.push(row);
  } else {
    const row = document.createElement('div');
    row.className = 'msg event';
    const chip = document.createElement('div');
    chip.className = 'event-chip';
    chip.textContent = msg.content;
    const small = document.createElement('small');
    small.textContent = time;
    chip.appendChild(small);
    row.appendChild(chip);
    nodes.push(row);
  }
  return nodes;
}

function appendMessage(msg) {
  if (!msg) return;
  const empty = messagesEl.querySelector('.empty-state');
  if (empty) empty.remove();
  const date = (msg.world_time || '').slice(0, 10);
  if (date && date !== lastDay) {
    appendDayDivider(date);
    lastDay = date;
  }
  buildMessageNodes(msg).forEach((node) => messagesEl.appendChild(node));
}

function renderInitialMessages(msgs) {
  messagesEl.innerHTML = '';
  lastDay = '';
  lastMessageId = 0;
  if (!msgs || !msgs.length) {
    showEmptyState();
    return;
  }
  msgs.forEach((m) => {
    appendMessage(m);
    if (m.id > lastMessageId) lastMessageId = m.id;
  });
  scrollToBottom();
}

function appendNewMessages(msgs, forceScroll = false) {
  if (!msgs || !msgs.length) return;
  const near = forceScroll || isNearBottom();
  msgs.forEach((m) => {
    if (!m || m.id <= lastMessageId) return;
    appendMessage(m);
    if (m.id > lastMessageId) lastMessageId = m.id;
  });
  if (near) scrollToBottom();
}

function appendTempUser(text) {
  const empty = messagesEl.querySelector('.empty-state');
  if (empty) empty.remove();
  const row = document.createElement('div');
  row.className = 'msg user';
  row.dataset.temp = '1';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  const t = document.createElement('div');
  t.className = 'bubble-text';
  t.textContent = text;
  bubble.appendChild(t);
  row.appendChild(bubble);
  messagesEl.appendChild(row);
  scrollToBottom();
}

function removeTempMessages() {
  messagesEl.querySelectorAll('[data-temp]').forEach((el) => el.remove());
}

function showTyping(show) {
  typingEl.classList.toggle('hidden', !show);
  if (show) scrollToBottom();
}

function setBusy(v) {
  busy = v;
  sendBtn.disabled = v;
}

// ------------------------------------------------------------ send / actions
function resizeInput() {
  inputEl.style.height = 'auto';
  inputEl.style.height = Math.min(140, Math.max(44, inputEl.scrollHeight)) + 'px';
}

async function sendMessage() {
  const text = inputEl.value.trim();
  if (!text || busy) return;
  appendTempUser(text);
  inputEl.value = '';
  resizeInput();
  setBusy(true);
  showTyping(true);
  try {
    const res = await api('/api/send', { method: 'POST', body: { text } });
    removeTempMessages();
    showTyping(false);
    setBusy(false);
    appendNewMessages(res.messages, true);
    applyState(res.state);
  } catch (err) {
    removeTempMessages();
    showTyping(false);
    setBusy(false);
    if (!inputEl.value.trim()) inputEl.value = text;
    resizeInput();
    toast(err.message, true);
  }
}

async function runActionRequest(payload) {
  if (busy) return;
  setBusy(true);
  showTyping(true);
  try {
    const res = await api('/api/action', { method: 'POST', body: payload });
    showTyping(false);
    setBusy(false);
    appendNewMessages(res.messages, true);
    applyState(res.state);
  } catch (err) {
    showTyping(false);
    setBusy(false);
    toast(err.message, true);
  }
}

function startActionByKey(key) {
  if (busy) return;
  runActionRequest({ action_key: key });
}

async function finishAction(id) {
  if (busy) return;
  try {
    const res = await api(`/api/action/${id}/finish`, { method: 'POST', body: {} });
    if (res.events && res.events.length) appendNewMessages(res.events, false);
    applyState(res.state);
  } catch (err) {
    toast(err.message, true);
  }
}

async function changeMode(modeId) {
  if (busy) return;
  closeModal();
  closeSidebar();
  try {
    const res = await api('/api/mode', { method: 'POST', body: { mode_id: modeId } });
    if (res.messages && res.messages.length) appendNewMessages(res.messages, true);
    applyState(res.state);
  } catch (err) {
    toast(err.message, true);
  }
}

// ------------------------------------------------------------------- modal
function openModal(title, html) {
  modalTitle.textContent = title;
  modalBody.innerHTML = html;
  modalBackdrop.classList.remove('hidden');
}

function closeModal() {
  modalBackdrop.classList.add('hidden');
  modalBody.innerHTML = '';
}

function openSidebar() {
  sidebar.classList.add('open');
  sidebarOverlay.classList.add('show');
}

function closeSidebar() {
  sidebar.classList.remove('open');
  sidebarOverlay.classList.remove('show');
}

function openModeModal() {
  if (!stateData) return;
  const list = (stateData.modes || []).map((m) => `
    <button class="choice ${m.id === stateData.mode.id ? 'current' : ''}" data-mode-id="${m.id}">
      <div class="choice-emoji">${esc(m.emoji)}</div>
      <div>
        <div class="choice-title">${esc(m.name)}${m.is_custom ? ' <span class="choice-tag">свой</span>' : ''}</div>
        <div class="choice-desc">${esc(m.description)}</div>
      </div>
    </button>`).join('');
  openModal('Режим и локация', `<p>Смена сцены меняет то, где вы находитесь, и доступные действия. Время мира продолжает идти.</p>
    <div>${list}</div>
    <div class="btn-row"><button class="btn" id="newModeBtn">＋ Свой сценарий</button></div>`);
  modalBody.querySelectorAll('[data-mode-id]').forEach((btn) => {
    btn.addEventListener('click', () => changeMode(Number(btn.dataset.modeId)));
  });
  $('newModeBtn').addEventListener('click', openNewModeModal);
}

function openNewModeModal() {
  openModal('Новый сценарий', `
    <form id="newModeForm">
      <div class="row-2">
        <div class="field"><label>Название</label><input id="nmName" maxlength="50" placeholder="Например, кино" required></div>
        <div class="field"><label>Эмодзи</label><input id="nmEmoji" maxlength="4" placeholder="🎬"></div>
      </div>
      <div class="field"><label>Описание сцены</label><textarea id="nmDesc" maxlength="1000" placeholder="Где вы, что вокруг, чем занимаетесь"></textarea>
        <div class="help">Это описание увидит Даша как контекст сцены. Можно оставить пустым.</div>
      </div>
      <div class="btn-row"><button class="btn primary" type="submit">Добавить сценарий</button><button class="btn" type="button" id="nmCancel">Отмена</button></div>
    </form>`);
  $('nmCancel').addEventListener('click', openModeModal);
  $('newModeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = {
      name: $('nmName').value.trim(),
      emoji: $('nmEmoji').value.trim(),
      description: $('nmDesc').value.trim(),
    };
    if (!body.name) { toast('Введи название сценария', true); return; }
    try {
      const res = await api('/api/modes', { method: 'POST', body });
      closeModal();
      closeSidebar();
      if (res.messages && res.messages.length) appendNewMessages(res.messages, true);
      applyState(res.state);
      toast('Сценарий добавлен');
    } catch (err) { toast(err.message, true); }
  });
}

function findAction(key) {
  if (!stateData) return null;
  return (stateData.actions || []).find((a) => a.key === key) || null;
}

function openActionsModal() {
  if (!stateData) return;
  const actions = stateData.actions || [];
  const groups = {};
  actions.forEach((a) => { (groups[a.group] = groups[a.group] || []).push(a); });
  let html = '<p>Действие начнётся в мире и будет идти указанное время. Пока оно идёт, его можно завершить досрочно в панели слева.</p>';
  Object.keys(groups).forEach((group) => {
    html += `<div class="action-group-title">${esc(group)}</div><div class="action-list">` +
      groups[group].map((a) => `
        <button class="action-option" data-action-key="${esc(a.key)}" title="${esc(a.description)}">
          <span class="ao-emoji">${esc(a.emoji)}</span>
          <span class="ao-text"><span class="ao-name">${esc(a.name)}</span><span class="ao-meta">${esc(a.actor)} · ${a.duration_min} мин</span></span>
        </button>`).join('') + '</div>';
  });
  html += `<div class="btn-row"><button class="btn" id="clothingActionBtn">👕 Одежда</button><button class="btn" id="customActionBtn">＋ Своё действие</button></div>`;
  openModal('Действия', html);
  modalBody.querySelectorAll('[data-action-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.actionKey;
      closeModal();
      startActionByKey(key);
    });
  });
  $('customActionBtn').addEventListener('click', openCustomActionModal);
  $('clothingActionBtn').addEventListener('click', openClothingModal);
}

function openCustomActionModal() {
  openModal('Своё действие', `
    <form id="customActionForm">
      <div class="row-2">
        <div class="field"><label>Что происходит</label><input id="caName" maxlength="60" placeholder="Например, поцеловать в лоб" required></div>
        <div class="field"><label>Эмодзи</label><input id="caEmoji" maxlength="4" placeholder="✨"></div>
      </div>
      <div class="row-2">
        <div class="field"><label>Длительность, минут</label><input id="caDuration" type="number" min="1" max="720" value="5" required></div>
        <div class="field"><label>Кто делает</label><select id="caActor"><option>Тёма</option><option>Даша</option><option>Оба</option></select></div>
      </div>
      <div class="field"><label>Подробнее для Даши</label><textarea id="caDesc" maxlength="500" placeholder="Что именно происходит; это увидит Даша"></textarea></div>
      <div class="btn-row"><button class="btn primary" type="submit">Начать действие</button><button class="btn" type="button" id="caCancel">Отмена</button></div>
    </form>`);
  $('caCancel').addEventListener('click', openActionsModal);
  $('customActionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = {
      custom: {
        name: $('caName').value.trim(),
        emoji: $('caEmoji').value.trim(),
        duration_min: Number($('caDuration').value) || 5,
        actor: $('caActor').value,
        description: $('caDesc').value.trim(),
      },
    };
    if (!body.custom.name) { toast('Введи название действия', true); return; }
    closeModal();
    runActionRequest(body);
  });
}

function openSettingsModal() {
  if (!stateData) return;
  const cfg = stateData.config || {};
  const keyStatus = cfg.mock
    ? '<div class="status-line">RP_MOCK=1 — ответы-заглушки, ключ не нужен</div>'
    : (cfg.has_key
      ? '<div class="status-line">Ключ DeepSeek сохранён</div>'
      : '<div class="status-line bad">Ключ DeepSeek не задан</div>');
  openModal('Настройки', `
    ${keyStatus}
    <form id="settingsForm">
      <div class="field"><label>API-ключ DeepSeek</label>
        <input id="setKey" type="password" autocomplete="off" placeholder="${cfg.has_key ? 'сохранён — оставь пустым, чтобы не менять' : 'sk-...'}">
        <div class="help">Ключ хранится локально в rp_chat/data/config.json и не показывается в интерфейсе.</div>
      </div>
      <div class="row-2">
        <div class="field"><label>Base URL</label><input id="setBase" value="${esc(cfg.base_url || 'https://api.deepseek.com')}"></div>
        <div class="field"><label>Модель</label><input id="setModel" value="${esc(cfg.model || 'deepseek-chat')}"></div>
      </div>
      <div class="row-2">
        <div class="field"><label>Температура</label><input id="setTemp" type="number" step="0.05" min="0" max="1.5" value="${esc(cfg.temperature != null ? cfg.temperature : 0.9)}"></div>
        <div class="field"><label>Max tokens</label><input id="setMax" type="number" min="64" max="4096" value="${esc(cfg.max_tokens != null ? cfg.max_tokens : 450)}"></div>
      </div>
      <div class="btn-row">
        <button class="btn primary" type="submit">Сохранить</button>
        ${cfg.has_key ? '<button class="btn" type="button" id="clearKeyBtn">Удалить ключ</button>' : ''}
        <button class="btn" type="button" id="setCancel">Отмена</button>
      </div>
      <div class="help" style="margin-top:10px">По умолчанию используется DeepSeek API: base URL https://api.deepseek.com, модель deepseek-chat. После сохранения ключа просто напиши Даше.</div>
    </form>
    <div class="btn-row" style="margin-top:10px">
      <button class="btn" type="button" id="exportBtn">⬇ Экспорт JSON</button>
      <button class="btn" type="button" id="backupBtn">💾 Бэкап на сервере</button>
    </div>`);
  $('setCancel').addEventListener('click', closeModal);
  if ($('clearKeyBtn')) {
    $('clearKeyBtn').addEventListener('click', async () => {
      if (!confirm('Удалить сохранённый API-ключ?')) return;
      try {
        const res = await api('/api/settings', { method: 'POST', body: { clear_key: true } });
        applyState(res.state);
        openSettingsModal();
        toast('Ключ удалён');
      } catch (err) { toast(err.message, true); }
    });
  }
  $('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = {
      base_url: $('setBase').value.trim(),
      model: $('setModel').value.trim(),
      temperature: Number($('setTemp').value),
      max_tokens: Number($('setMax').value),
    };
    const key = $('setKey').value.trim();
    if (key) body.api_key = key;
    try {
      const res = await api('/api/settings', { method: 'POST', body });
      applyState(res.state);
      closeModal();
      toast('Настройки сохранены');
    } catch (err) { toast(err.message, true); }
  });
  $('exportBtn').addEventListener('click', () => { window.location.href = '/api/export'; });
  $('backupBtn').addEventListener('click', async () => {
    try {
      const res = await api('/api/backup', { method: 'POST', body: {} });
      toast('Бэкап создан: ' + res.filename);
    } catch (err) { toast(err.message, true); }
  });
}

const INTIMACY_SVG = `
<svg class="intimacy-svg" viewBox="0 0 760 380" role="img" aria-label="Стилизованная схема близости">
  <defs>
    <linearGradient id="intimacyBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#201a35"/><stop offset="1" stop-color="#171526"/>
    </linearGradient>
    <linearGradient id="intimacyMeterGrad" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="#8f78c9"/><stop offset="0.55" stop-color="#ff8fb4"/><stop offset="1" stop-color="#ffd0a8"/>
    </linearGradient>
  </defs>
  <rect width="760" height="380" rx="14" fill="url(#intimacyBg)"/>
  <text x="24" y="30" class="label">Схема близости · 18+</text>
  <text x="24" y="48" class="sub">реагирует на активные действия и возбуждение · без откровенных деталей</text>

  <path class="link" data-link="kiss" d="M240 84 Q370 30 500 84"/>
  <path class="link" data-link="neck" d="M500 84 Q370 70 240 108"/>
  <path class="link" data-link="hug" d="M436 194 Q340 160 240 145"/>
  <path class="link" data-link="hug" d="M304 194 Q400 160 500 145"/>
  <path class="link" data-link="hands" d="M304 194 Q370 176 436 194"/>
  <path class="link" data-link="lower" d="M436 194 Q330 226 240 214"/>
  <path class="link" data-link="close" d="M240 145 Q370 180 500 145"/>

  <g class="figure dasha">
    <path d="M202 130 Q180 150 176 190" class="limb"/>
    <path d="M278 130 Q300 150 304 190" class="limb"/>
    <circle cx="240" cy="78" r="27" class="figure-body"/>
    <rect x="232" y="100" width="16" height="22" rx="7" class="figure-body"/>
    <path d="M200 122 Q240 106 280 122 L270 200 Q240 212 210 200 Z" class="figure-body"/>
    <path d="M207 126 Q240 114 273 126 L265 172 Q240 182 215 172 Z" class="figure-cloth"/>
    <ellipse cx="240" cy="212" rx="42" ry="24" class="figure-body"/>
    <path d="M205 198 Q240 210 275 198 L270 228 Q240 240 210 228 Z" class="figure-cloth alt"/>
    <rect x="216" y="230" width="20" height="88" rx="10" class="figure-body"/>
    <rect x="244" y="230" width="20" height="88" rx="10" class="figure-body"/>
    <circle class="zone dasha" data-zone="lips" cx="240" cy="84" r="6"/>
    <circle class="zone dasha" data-zone="neck" cx="240" cy="108" r="6"/>
    <circle class="zone dasha" data-zone="shoulders" cx="222" cy="124" r="6"/>
    <circle class="zone dasha" data-zone="shoulders" cx="258" cy="124" r="6"/>
    <circle class="zone dasha" data-zone="chest" cx="240" cy="145" r="9"/>
    <circle class="zone dasha" data-zone="waist" cx="240" cy="174" r="7"/>
    <circle class="zone dasha" data-zone="hands" cx="176" cy="194" r="7"/>
    <circle class="zone dasha" data-zone="hands" cx="304" cy="194" r="7"/>
    <circle class="zone dasha" data-zone="hips" cx="240" cy="214" r="10"/>
    <circle class="zone dasha" data-zone="thighs" cx="226" cy="250" r="8"/>
    <circle class="zone dasha" data-zone="thighs" cx="254" cy="250" r="8"/>
    <text x="240" y="356" text-anchor="middle" class="sub">Даша</text>
  </g>

  <g class="figure tema">
    <path d="M462 130 Q440 150 436 190" class="limb"/>
    <path d="M538 130 Q560 150 564 190" class="limb"/>
    <circle cx="500" cy="78" r="27" class="figure-body"/>
    <rect x="492" y="100" width="16" height="22" rx="7" class="figure-body"/>
    <path d="M460 122 Q500 106 540 122 L530 200 Q500 212 470 200 Z" class="figure-body"/>
    <path d="M467 126 Q500 114 533 126 L525 172 Q500 182 475 172 Z" class="figure-cloth"/>
    <ellipse cx="500" cy="212" rx="42" ry="24" class="figure-body"/>
    <path d="M468 198 Q500 210 532 198 L528 235 Q500 246 472 235 Z" class="figure-cloth alt"/>
    <rect x="476" y="238" width="20" height="80" rx="10" class="figure-body"/>
    <rect x="504" y="238" width="20" height="80" rx="10" class="figure-body"/>
    <circle class="zone tema" data-zone="lips" cx="500" cy="84" r="6"/>
    <circle class="zone tema" data-zone="neck" cx="500" cy="108" r="6"/>
    <circle class="zone tema" data-zone="shoulders" cx="482" cy="124" r="6"/>
    <circle class="zone tema" data-zone="shoulders" cx="518" cy="124" r="6"/>
    <circle class="zone tema" data-zone="chest" cx="500" cy="145" r="9"/>
    <circle class="zone tema" data-zone="waist" cx="500" cy="174" r="7"/>
    <circle class="zone tema" data-zone="hands" cx="436" cy="194" r="7"/>
    <circle class="zone tema" data-zone="hands" cx="564" cy="194" r="7"/>
    <circle class="zone tema" data-zone="hips" cx="500" cy="214" r="10"/>
    <circle class="zone tema" data-zone="thighs" cx="486" cy="250" r="8"/>
    <circle class="zone tema" data-zone="thighs" cx="514" cy="250" r="8"/>
    <text x="500" y="356" text-anchor="middle" class="sub">Тёма</text>
  </g>

  <text x="699" y="62" text-anchor="middle" class="sub">🔥</text>
  <rect x="690" y="80" width="18" height="210" rx="9" class="meter-bg"/>
  <rect id="intimacyFill" x="690" y="286" width="18" height="4" rx="9" class="meter-fill"/>
  <text id="intimacyPercent" x="699" y="312" text-anchor="middle" class="sub">0%</text>
</svg>`;

const INTIMACY_ZONE_LABELS = {
  lips: 'губы', neck: 'шея', shoulders: 'плечи', chest: 'грудь',
  hands: 'руки', waist: 'талия', hips: 'бёдра', thighs: 'ноги',
};

function renderIntimacy() {
  const wrap = $('intimacyWrap');
  if (!wrap || !stateData) return;
  const svg = wrap.querySelector('svg');
  if (!svg) return;
  const dasha = (stateData.stats && stateData.stats.dasha) || [];
  const arousal = (dasha.find((x) => x.key === 'arousal') || {}).value || 0;
  const actions = (stateData.active_actions || []).map((a) => a.name || '');
  const text = actions.join(' ').toLowerCase().replace(/ё/g, 'е');
  const zones = new Set();
  const links = new Set();
  const has = (parts) => parts.some((p) => text.includes(p));

  if (text.includes('поцел') || text.includes('чмок')) {
    zones.add('lips'); links.add('kiss');
    if (text.includes('шею') || text.includes('шеи')) { zones.add('neck'); links.add('neck'); }
  }
  if (text.includes('шею') || text.includes('шеи')) zones.add('neck');
  if (has(['обн', 'приж', 'плеч', 'груд'])) {
    zones.add('shoulders'); zones.add('chest'); zones.add('waist'); links.add('hug'); links.add('close');
  }
  if (has(['за руку', 'руку', 'ладон', 'держ'])) { zones.add('hands'); links.add('hands'); }
  if (has(['бедр', 'бёдр', 'ягод', 'поп', 'анус', 'между ног', 'таз'])) {
    zones.add('hips'); zones.add('thighs'); links.add('lower');
  }
  if (has(['тали'])) zones.add('waist');
  if (has(['груд', 'сись'])) zones.add('chest');
  if (has(['полеж', 'леж', 'рядом'])) {
    zones.add('shoulders'); zones.add('chest'); zones.add('waist'); zones.add('hips'); links.add('close');
  }
  if (has(['снять', 'надеть', 'раздев', 'одежд'])) { zones.add('shoulders'); zones.add('hips'); }
  if (arousal >= 45) {
    ['lips', 'neck', 'chest', 'hips'].forEach((z) => zones.add(z));
    if (!links.size) links.add('close');
  }

  wrap.style.setProperty('--pulse', Math.max(0.9, 3.4 - (arousal / 100) * 2.4).toFixed(2) + 's');
  svg.style.setProperty('--heat', (arousal / 100).toFixed(2));
  svg.querySelectorAll('.zone').forEach((z) => z.classList.toggle('hot', zones.has(z.dataset.zone)));
  svg.querySelectorAll('.link').forEach((l) => l.classList.toggle('hot', links.has(l.dataset.link)));
  const fill = svg.querySelector('#intimacyFill');
  const h = Math.max(4, Math.round(210 * Math.max(0, Math.min(100, arousal)) / 100));
  if (fill) { fill.setAttribute('y', String(290 - h)); fill.setAttribute('height', String(h)); }
  const pct = svg.querySelector('#intimacyPercent');
  if (pct) pct.textContent = Math.round(arousal) + '%';
  const chips = [];
  zones.forEach((z) => chips.push(`<span class="intimacy-chip hot">${esc(INTIMACY_ZONE_LABELS[z] || z)}</span>`));
  actions.slice(0, 4).forEach((a) => chips.push(`<span class="intimacy-chip">${esc(a)}</span>`));
  if (!actions.length) chips.push('<span class="intimacy-chip">активных действий нет</span>');
  chips.push(`<span class="intimacy-chip">возбуждение ${Math.round(arousal)}%</span>`);
  $('intimacyInfo').innerHTML = chips.join('');
}

function openIntimacyModal() {
  openModal('Схема 18+', `<div class="intimacy-wrap" id="intimacyWrap">${INTIMACY_SVG}<div id="intimacyInfo" class="intimacy-legend"></div></div>`);
  renderIntimacy();
}

async function startClothingAction(owner, itemKey, mode) {
  if (busy) return;
  setBusy(true);
  showTyping(true);
  try {
    const res = await api('/api/clothing-action', {
      method: 'POST', body: { owner, item_key: itemKey, mode },
    });
    showTyping(false);
    setBusy(false);
    appendNewMessages(res.messages, true);
    applyState(res.state);
  } catch (err) {
    showTyping(false);
    setBusy(false);
    toast(err.message, true);
  }
}

function openClothingModal() {
  if (!stateData) return;
  const clothing = stateData.clothing || { dasha: [], tema: [] };
  const labels = { dasha: 'Даша', tema: 'Тёма' };
  const blocks = ['dasha', 'tema'].map((owner) => {
    const groups = groupingClothing(clothing[owner] || []);
    const rows = groups.map((g) => {
      const hasWorn = g.items.some((it) => it.worn);
      return `<div class="action-group-title">${esc(g.label)}</div>` + g.items.map((it) => {
        const mode = it.worn ? 'remove' : 'wear';
        const btnLabel = it.worn ? 'Снять' : (hasWorn ? 'Сменить' : 'Надеть');
        return `<div class="cloth-row">
          <div class="cloth-name">${esc(it.emoji)} ${esc(it.name)}</div>
          <div class="cloth-state">${it.worn ? 'надето' : 'снято'}</div>
          <button type="button" class="btn small" data-cloth-owner="${owner}" data-cloth-item="${esc(it.item_key)}" data-cloth-mode="${mode}">${btnLabel}</button>
        </div>`;
      }).join('');
    }).join('');
    return `<div class="cloth-owner">${labels[owner]}</div>${rows || '<div class="empty-mini">—</div>'}`;
  }).join('<div style="height:12px"></div>');
  openModal('Одежда', `<p>Действие идёт 1 минуту: пока оно идёт, оно видно в «Сейчас происходит». При смене вещи в том же слоте текущая снимется сама.</p>${blocks}`);
  modalBody.querySelectorAll('[data-cloth-owner]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const owner = btn.dataset.clothOwner;
      const item = btn.dataset.clothItem;
      const mode = btn.dataset.clothMode;
      closeModal();
      startClothingAction(owner, item, mode);
    });
  });
}

async function runSkipTime(hours, minutes, who) {
  if (busy) return;
  const total = hours * 60 + minutes;
  if (total <= 0) { toast('Укажи время больше нуля', true); return; }
  setBusy(true);
  if (who === 'dasha') showTyping(true);
  try {
    const res = await api('/api/skip-time', { method: 'POST', body: { hours, minutes, who } });
    showTyping(false);
    setBusy(false);
    appendNewMessages(res.messages, true);
    applyState(res.state);
    if (res.warning) {
      toast(res.warning, true);
    } else if (who === 'tema') {
      toast('Время промотано. Теперь твой ход — напиши первым');
      inputEl.focus();
    }
  } catch (err) {
    showTyping(false);
    setBusy(false);
    toast(err.message, true);
  }
}

function openSkipModal() {
  if (!stateData) return;
  const presets = [[15, '15 мин'], [30, '30 мин'], [60, '1 ч'], [120, '2 ч'], [240, '4 ч'], [480, '8 ч'], [720, '12 ч'], [1440, '24 ч']];
  openModal('Промотать время', `
    <p>Время мира уйдёт вперёд. Действия, срок которых истёк, завершатся, потребности и проценты изменятся.</p>
    <div class="presets" id="skipPresets">
      ${presets.map(([mins, label]) => `<button type="button" class="btn small" data-preset="${mins}">${label}</button>`).join('')}
    </div>
    <form id="skipForm">
      <div class="row-2">
        <div class="field"><label>Часы</label><input id="skipHours" type="number" min="0" max="168" value="1"></div>
        <div class="field"><label>Минуты</label><input id="skipMinutes" type="number" min="0" max="59" value="0"></div>
      </div>
      <div class="field"><label>Кто напишет после</label>
        <div class="who-switch" id="skipWhoSwitch">
          <button type="button" class="who-btn active" data-who="dasha">Даша<small>напишет первой</small></button>
          <button type="button" class="who-btn" data-who="tema">Тёма<small>я напишу первым</small></button>
        </div>
        <input type="hidden" id="skipWho" value="dasha">
      </div>
      <div class="btn-row"><button class="btn primary" type="submit">Промотать</button><button class="btn" type="button" id="skipCancel">Отмена</button></div>
    </form>`);
  modalBody.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mins = Number(btn.dataset.preset);
      $('skipHours').value = Math.floor(mins / 60);
      $('skipMinutes').value = mins % 60;
    });
  });
  modalBody.querySelectorAll('.who-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      modalBody.querySelectorAll('.who-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      $('skipWho').value = btn.dataset.who;
    });
  });
  $('skipCancel').addEventListener('click', closeModal);
  $('skipForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const hours = Number($('skipHours').value) || 0;
    const minutes = Number($('skipMinutes').value) || 0;
    if (hours < 0 || minutes < 0 || minutes > 59 || hours > 168) {
      toast('Часы 0–168, минуты 0–59', true);
      return;
    }
    if (hours * 60 + minutes <= 0) { toast('Укажи время больше нуля', true); return; }
    const who = $('skipWho').value;
    closeModal();
    runSkipTime(hours, minutes, who);
  });
}

// -------------------------------------------------------------- initial/poll
async function poll() {
  if (busy) return;
  try {
    const s = await api('/api/state');
    applyState(s);
    const m = await api('/api/messages?after_id=' + lastMessageId);
    if (m.messages && m.messages.length) appendNewMessages(m.messages, false);
  } catch (e) {
    // молча: сервер может быть временно недоступен
  }
}

function bindEvents() {
  $('settingsBtn').addEventListener('click', openSettingsModal);
$('intimacyBtn').addEventListener('click', openIntimacyModal);
  $('modeCard').addEventListener('click', openModeModal);
  $('skipTimeBtn').addEventListener('click', openSkipModal);
  $('clothingBtn').addEventListener('click', openClothingModal);
  $('menuBtn').addEventListener('click', openSidebar);
  sidebarOverlay.addEventListener('click', closeSidebar);
  $('modalClose').addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', (e) => { if (e.target === modalBackdrop) closeModal(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeModal(); closeSidebar(); }
  });

  sendBtn.addEventListener('click', sendMessage);
  inputEl.addEventListener('input', resizeInput);
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  $('quickActions').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.quickKey) { startActionByKey(btn.dataset.quickKey); return; }
    if (btn.dataset.openActions) { openActionsModal(); return; }
    if (btn.dataset.openCustom) { openCustomActionModal(); }
  });
}

async function init() {
  bindEvents();
  try {
    const s = await api('/api/state');
    applyState(s);
    const m = await api('/api/messages?limit=300');
    renderInitialMessages(m.messages || []);
    if (!s.config.mock && !s.config.has_key) {
      toast('API-ключ DeepSeek не задан. Открой ⚙ и вставь ключ.', true);
    }
  } catch (err) {
    showEmptyState();
    toast('Не удалось загрузить состояние: ' + err.message, true);
  }
  pollTimer = setInterval(poll, 4000);
  clockTimer = setInterval(updateClock, 1000);
  updateClock();
}

init();
