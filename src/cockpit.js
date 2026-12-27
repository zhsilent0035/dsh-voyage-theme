/* ══════════ 驾驶舱增强模块（Effort Memory Map + 后台完成/审批通知与轻音效 + 上下文水位微点）══════════
   全部纯本地零外部依赖、关闭即零开销，严格不新增冗余进度条或网络请求。 */

let effortMemCache = null;
const UNSAFE_MAP_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isSafeMapKey = k => typeof k === 'string' && k.length > 0 && !UNSAFE_MAP_KEYS.has(k);
const makeCleanMap = () => Object.create(null);

function loadEffortMemory() {
  if (effortMemCache) return effortMemCache;
  const empty = { sessions: makeCleanMap(), models: makeCleanMap() };
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem) {
      const raw = localStorage.getItem(EFFORT_MEMORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const out = { sessions: makeCleanMap(), models: makeCleanMap() };
          if (parsed.sessions && typeof parsed.sessions === 'object') {
            for (const k of Object.keys(parsed.sessions)) {
              if (!isSafeMapKey(k)) continue;
              const v = parsed.sessions[k];
              if (v && typeof v === 'object' && typeof v.effort === 'string') {
                out.sessions[k] = { effort: v.effort, ts: Number(v.ts) || 0 };
              }
            }
          }
          if (parsed.models && typeof parsed.models === 'object') {
            for (const k of Object.keys(parsed.models)) {
              if (!isSafeMapKey(k)) continue;
              const v = parsed.models[k];
              if (v && typeof v === 'object' && typeof v.effort === 'string') {
                out.models[k] = { effort: v.effort, ts: Number(v.ts) || 0 };
              }
            }
          }
          effortMemCache = out;
          return out;
        }
      }
    }
  } catch (e) { /* ignore malformed storage */ }
  effortMemCache = empty;
  return empty;
}

function pruneMapLru(mapObj, cap) {
  const keys = Object.keys(mapObj);
  if (keys.length <= cap) return;
  keys.sort((a, b) => ((mapObj[a] && mapObj[a].ts) || 0) - ((mapObj[b] && mapObj[b].ts) || 0));
  const drop = keys.length - cap;
  for (let i = 0; i < drop; i++) delete mapObj[keys[i]];
}

function saveEffortMemory(mem) {
  effortMemCache = mem;
  pruneMapLru(mem.sessions, EFFORT_MEMORY_CAP);
  pruneMapLru(mem.models, EFFORT_MEMORY_CAP);
  try {
    if (typeof localStorage !== 'undefined' && localStorage.setItem) {
      localStorage.setItem(EFFORT_MEMORY_STORAGE_KEY, JSON.stringify(mem));
    }
  } catch (e) { /* noop */ }
}

/* 从推理等级触发按钮剥离 [class*=triggerEffort] 子节点文本，稳定提取当前模型名称 */
function extractModelKey(trigger) {
  if (!trigger) return '';
  const effEl = trigger.querySelector ? trigger.querySelector('[class*=triggerEffort]') : null;
  const effTxt = normText(effEl ? effEl.textContent : '');
  let full = normText(trigger.textContent || '');
  if (!full) return '';
  if (effTxt) {
    const escaped = effTxt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    full = full.replace(new RegExp('\\s*' + escaped + '\\s*$', 'i'), '').trim();
  }
  return full.slice(0, 120);
}

function resolveSessionKey() {
  try {
    if (typeof location !== 'undefined') {
      const p = String((location.pathname || '') + (location.search || '') + (location.hash || '')).trim();
      if (p && p !== '/' && p !== '#' && p !== '#/') return p.slice(0, 160);
    }
  } catch (e) { /* noop */ }
  try {
    const sel = document.querySelector('[role="treeitem"][aria-selected="true"]');
    if (sel) {
      const id = sel.getAttribute('data-session-id') || sel.getAttribute('id') || normText(sel.textContent);
      if (id) return 'row:' + String(id).slice(0, 120);
    }
  } catch (e) { /* noop */ }
  return 'default';
}

function recordEffortMemory(sessionKey, modelKey, effortCaption) {
  const mk = normText(modelKey);
  const ek = effortKeyFromCaption(effortCaption) || normText(effortCaption);
  if (!mk || !ek || ek === 'default' || !isSafeMapKey(mk)) return false;
  const sk = String(sessionKey || 'default').trim() || 'default';
  const skMk = sk + '|' + mk;
  if (!isSafeMapKey(sk) || !isSafeMapKey(skMk)) return false;
  const mem = loadEffortMemory();
  const ts = Date.now();
  mem.models[mk] = { effort: ek, ts };
  mem.sessions[skMk] = { effort: ek, ts };
  saveEffortMemory(mem);
  return true;
}

function resolveEffortMemory(sessionKey, modelKey) {
  const mk = normText(modelKey);
  if (!mk || !isSafeMapKey(mk)) return null;
  const sk = String(sessionKey || 'default').trim() || 'default';
  const skMk = sk + '|' + mk;
  const mem = loadEffortMemory();
  const sHit = isSafeMapKey(skMk) ? mem.sessions[skMk] : null;
  if (sHit && typeof sHit.effort === 'string') return sHit.effort;
  const mHit = mem.models[mk];
  if (mHit && typeof mHit.effort === 'string') return mHit.effort;
  return null;
}

function clearEffortMemory() {
  effortMemCache = { sessions: makeCleanMap(), models: makeCleanMap() };
  state.lastMemoryRestoredKey = '';
  try {
    if (typeof localStorage !== 'undefined' && localStorage.removeItem) {
      localStorage.removeItem(EFFORT_MEMORY_STORAGE_KEY);
    }
  } catch (e) { /* noop */ }
}

function findBestIndexForEffortKey(texts, desiredEffort) {
  if (!Array.isArray(texts) || !texts.length || !desiredEffort) return -1;
  const want = effortKeyFromCaption(desiredEffort) || normText(desiredEffort);
  // 1. 精确命中
  for (let i = 0; i < texts.length; i++) {
    const k = effortKeyFromCaption(texts[i]) || normText(texts[i]);
    if (k === want) return i;
  }
  // 2. 异构模型兜底：按 EFFORT_LADDER 最近阶梯匹配（排除 default）
  const wantPos = EFFORT_LADDER.indexOf(want);
  if (wantPos < 0) return -1;
  let bestIdx = -1, bestDist = 99;
  for (let i = 0; i < texts.length; i++) {
    const k = effortKeyFromCaption(texts[i]);
    if (!k || k === 'default') continue;
    const pos = EFFORT_LADDER.indexOf(k);
    if (pos < 0) continue;
    const d = Math.abs(pos - wantPos);
    if (d < bestDist) { bestDist = d; bestIdx = i; }
  }
  return bestIdx;
}

function tryRestoreEffortMemory() {
  if (!state.on || !state.config.effortMemory || state.generating || state.composing || state.internalSwitchInFlight) return false;
  const trigger = findTrigger();
  if (!trigger) return false;
  const mk = extractModelKey(trigger);
  const sk = resolveSessionKey();
  state.currentModelKey = mk;
  state.currentSessionKey = sk;
  if (!mk) return false;
  const pairKey = sk + '|' + mk;
  if (pairKey === state.lastMemoryRestoredKey) return false;
  state.lastMemoryRestoredKey = pairKey;

  const saved = resolveEffortMemory(sk, mk);
  if (!saved) return false;

  const capEl = trigger.querySelector ? trigger.querySelector('[class*=triggerEffort]') : null;
  const curKey = effortKeyFromCaption(capEl ? capEl.textContent : '');
  if (curKey && curKey === saved) return false;

  // 若已探测过菜单且目标与当前一致，直接跳过不抖动
  if (state.menuTexts && state.menuTexts.length >= 1) {
    const idx = findBestIndexForEffortKey(state.menuTexts, saved);
    if (idx < 0 || idx === state.gearIndex) return false;
  }
  silentSwitchGear(texts => findBestIndexForEffortKey(texts, saved));
  return true;
}

function memorySummaryText() {
  const mk = state.currentModelKey || extractModelKey(findTrigger());
  const sk = state.currentSessionKey || resolveSessionKey();
  if (!mk) return t('memoryNone');
  const saved = resolveEffortMemory(sk, mk);
  const compactModel = mk.split('·')[0].trim() || mk;
  const shortModel = compactModel.length > 14 ? compactModel.slice(0, 14) + '…' : compactModel;
  if (!saved) return shortModel + ' · —';
  return saved.toUpperCase() + ' · ' + shortModel;
}

/* ══════════ 后台通知 & Web Audio 星舰轻提示音（零外链、前台绝不打扰）══════════ */
function requestNotifyPermissionIfNeeded() {
  try {
    const N = typeof Notification !== 'undefined' ? Notification : null;
    if (N && N.permission === 'default' && typeof N.requestPermission === 'function') {
      N.requestPermission().catch(() => {});
    }
  } catch (e) { /* noop */ }
}

let activeAudioCtx = null;
let activeAudioTimer = 0;

function cleanupCockpitAudio() {
  if (activeAudioTimer) {
    clearTimeout(activeAudioTimer);
    activeAudioTimer = 0;
  }
  if (activeAudioCtx) {
    const old = activeAudioCtx;
    activeAudioCtx = null;
    try { if (typeof old.close === 'function') old.close(); } catch (e) { /* noop */ }
  }
}

function playChime(kind) {
  try {
    const AC = (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) || null;
    if (!AC) return false;
    cleanupCockpitAudio();
    const ac = new AC();
    activeAudioCtx = ac;
    if (ac.state === 'suspended' && typeof ac.resume === 'function') {
      try { ac.resume().catch(() => {}); } catch (e) { /* noop */ }
    }
    const now = ac.currentTime;
    const notes = kind === 'approval' ? [523.25] : [587.33, 880.0];
    notes.forEach((freq, idx) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.055, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.28);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.30);
    });
    activeAudioTimer = setTimeout(() => {
      activeAudioTimer = 0;
      if (activeAudioCtx === ac) activeAudioCtx = null;
      try { if (typeof ac.close === 'function') ac.close(); } catch (e) { /* noop */ }
    }, 650);
    return true;
  } catch (e) {
    cleanupCockpitAudio();
    return false;
  }
}

function notifyCockpitEvent(kind, meta) {
  if (!state.on) return false;
  if (typeof document === 'undefined' || !document.hidden) return false;
  const m = meta && typeof meta === 'object' ? meta : {};
  if (kind === 'done') {
    if (!state.config.notifyDone) return false;
    if (typeof m.elapsedMs === 'number' && m.elapsedMs < NOTIFY_MIN_ELAPSED_MS) return false;
  } else if (kind === 'approval') {
    if (!state.config.notifyApproval) return false;
  } else {
    return false;
  }

  let fired = false;
  try {
    const N = typeof Notification !== 'undefined' ? Notification : null;
    if (N && N.permission === 'granted') {
      const title = kind === 'approval' ? t('notifyApprovalTitle') : t('notifyDoneTitle');
      const body = kind === 'approval' ? t('notifyApprovalBody') : t('notifyDoneBody');
      const n = new N(title, { body, tag: 'voyage-' + kind, silent: !state.config.notifySound });
      if (n) {
        n.onclick = () => { try { window.focus(); n.close(); } catch (e) { /* noop */ } };
      }
      fired = true;
    }
  } catch (e) { /* noop */ }

  if (state.config.notifySound) playChime(kind);
  return fired;
}

/* ══════════ 上下文水位被动读取 + 铭牌极简微点联动（严禁新增进度条）══════════ */
const CACHE_PCT_RE = /(?:缓存命中|缓存|cache\s*hit|cached?)\s*[:：]?\s*\d{1,3}(?:\.\d+)?\s*%/gi;
const ANY_PCT_RE = /(\d{1,3}(?:\.\d+)?)\s*%/g;

function parseContextPercent(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  // 先剔除「缓存命中 95% / Cache hit 92%」等缓存指标，避免误判
  const stripped = rawText.replace(CACHE_PCT_RE, ' ');
  let lastPct = null;
  let m;
  ANY_PCT_RE.lastIndex = 0;
  while ((m = ANY_PCT_RE.exec(stripped)) !== null) {
    const v = Math.round(Number(m[1]));
    if (Number.isFinite(v) && v >= 0 && v <= 100) lastPct = v;
  }
  return lastPct;
}

function syncContextDot(pct) {
  state.contextPct = typeof pct === 'number' && Number.isFinite(pct) ? Math.max(0, Math.min(100, Math.round(pct))) : null;
  if (!readoutEl) return;
  if (!state.config.contextDot || state.contextPct === null || state.contextPct < CONTEXT_WARN_PCT) {
    readoutEl.removeAttribute('data-voyage-ctx-level');
    readoutEl.removeAttribute('data-voyage-ctx-pct');
    if (readoutEl.title && readoutEl.title.indexOf('%') >= 0) readoutEl.title = '';
    return;
  }
  const level = state.contextPct >= CONTEXT_CRIT_PCT ? 'crit' : 'warn';
  readoutEl.setAttribute('data-voyage-ctx-level', level);
  readoutEl.setAttribute('data-voyage-ctx-pct', String(state.contextPct));
  readoutEl.title = t('ctxTooltip') + ' ' + state.contextPct + '%';
}

function scanContextPercent() {
  if (!state.on) return null;
  if (!state.config.contextDot) {
    syncContextDot(null);
    return null;
  }
  const tick = Date.now();
  if (tick - (state.lastContextScan || 0) < STAGE_SCAN_MS) return state.contextPct;
  state.lastContextScan = tick;

  // 1. 优先读取显式语义属性
  try {
    const explicit = document.querySelector('[data-context-percent],[aria-label*="上下文"],[aria-label*="context" i]');
    if (explicit && (!explicit.closest || !explicit.closest('[data-chat-flow-key]'))) {
      const raw = explicit.getAttribute('data-context-percent') || explicit.getAttribute('aria-label') || explicit.textContent || '';
      const pct = parseContextPercent(raw.includes('%') ? raw : (raw + '%'));
      if (pct !== null) { syncContextDot(pct); return pct; }
    }
  } catch (e) { /* noop */ }

  // 2. 兜底读取输入舱卡片下方的性能/状态底栏（绝不扫描聊天消息流）
  try {
    const card = state.composerEl || resolveComposerCard(findTrigger());
    const parent = card && card.parentElement;
    if (parent && parent.children) {
      for (const sib of parent.children) {
        if (!sib || sib === card || (sib.id && sib.id.startsWith('voyage-'))) continue;
        if (sib.hasAttribute && sib.hasAttribute('data-chat-flow-key')) continue;
        const txt = String(sib.textContent || '').trim();
        if (!txt || txt.length > 180 || !txt.includes('%')) continue;
        const pct = parseContextPercent(txt);
        if (pct !== null) { syncContextDot(pct); return pct; }
      }
    }
  } catch (e) { /* noop */ }
  return state.contextPct;
}

/* ══════════ 输入草稿按会话本地防丢（Draft Auto-Save，兼容 Lexical 与 Textarea）══════════ */
let draftStoreCache = null;

function loadDraftStore() {
  if (draftStoreCache) return draftStoreCache;
  const empty = makeCleanMap();
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem) {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const out = makeCleanMap();
          for (const k of Object.keys(parsed)) {
            if (!isSafeMapKey(k)) continue;
            const v = parsed[k];
            if (v && typeof v === 'object' && typeof v.text === 'string' && v.text.trim()) {
              out[k] = { text: v.text.slice(0, DRAFT_MAX_CHARS), ts: Number(v.ts) || 0 };
            }
          }
          draftStoreCache = out;
          return out;
        }
      }
    }
  } catch (e) { /* ignore malformed storage */ }
  draftStoreCache = empty;
  return empty;
}

function saveDraftStore(store) {
  draftStoreCache = store;
  pruneMapLru(store, DRAFT_SESSION_CAP);
  try {
    if (typeof localStorage !== 'undefined' && localStorage.setItem) {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(store));
    }
  } catch (e) { /* ignore storage quota errors */ }
}

function saveDraftForSession(sessionKey, text) {
  const sk = String(sessionKey || 'default').trim() || 'default';
  if (!isSafeMapKey(sk)) return false;
  const raw = String(text || '');
  const store = loadDraftStore();
  if (!raw.trim()) {
    if (Object.prototype.hasOwnProperty.call(store, sk)) {
      delete store[sk];
      saveDraftStore(store);
    }
    return false;
  }
  store[sk] = { text: raw.slice(0, DRAFT_MAX_CHARS), ts: Date.now() };
  saveDraftStore(store);
  return true;
}

function loadDraftForSession(sessionKey) {
  const sk = String(sessionKey || 'default').trim() || 'default';
  if (!isSafeMapKey(sk)) return '';
  const store = loadDraftStore();
  const entry = store[sk];
  return (entry && typeof entry.text === 'string') ? entry.text : '';
}

function clearDraftForSession(sessionKey) {
  return saveDraftForSession(sessionKey, '');
}

function readRawComposerText(input) {
  if (!input) return '';
  if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
    return String(input.value || '');
  }
  try {
    const sig = readDraftSignals();
    return sig ? String(sig.text || '') : '';
  } catch (e) {
    return String(typeof input.innerText === 'string' ? input.innerText : (input.textContent || ''));
  }
}

function writeComposerText(input, text) {
  if (!input || !text) return false;
  if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
    try {
      const proto = input.tagName === 'TEXTAREA'
        ? (typeof HTMLTextAreaElement !== 'undefined' && HTMLTextAreaElement.prototype)
        : (typeof HTMLInputElement !== 'undefined' && HTMLInputElement.prototype);
      const desc = proto && Object.getOwnPropertyDescriptor(proto, 'value');
      if (desc && typeof desc.set === 'function') desc.set.call(input, text);
      else input.value = text;
    } catch (e) {
      input.value = text;
    }
    try {
      const ev = typeof Event === 'function' ? new Event('input', { bubbles: true }) : { type: 'input', bubbles: true };
      if (typeof input.dispatchEvent === 'function') input.dispatchEvent(ev);
    } catch (e) { /* noop */ }
    return true;
  }

  // Lexical / contenteditable 编辑器：优先通过原生 execCommand('insertText') 写入 React/Lexical 状态树
  try {
    if (typeof input.focus === 'function') input.focus({ preventScroll: true });
    if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      if (typeof window !== 'undefined' && typeof window.getSelection === 'function' && typeof document.createRange === 'function') {
        const range = document.createRange();
        range.selectNodeContents(input);
        const sel = window.getSelection();
        if (sel) { sel.removeAllRanges(); sel.addRange(range); }
      }
      if (document.execCommand('insertText', false, text)) return true;
    }
  } catch (e) { /* fallback below */ }

  try {
    if (typeof InputEvent === 'function' && typeof input.dispatchEvent === 'function') {
      input.dispatchEvent(new InputEvent('beforeinput', {
        inputType: 'insertText',
        data: text,
        bubbles: true,
        cancelable: true,
      }));
    }
    if (!readRawComposerText(input).trim()) {
      input.textContent = text;
      const ev = typeof Event === 'function' ? new Event('input', { bubbles: true }) : { type: 'input', bubbles: true };
      if (typeof input.dispatchEvent === 'function') input.dispatchEvent(ev);
    }
    return true;
  } catch (e) {
    return false;
  }
}

function flushDraftSave() {
  if (!state.on || !state.config.draftSave || state.composing || state.generating) return false;
  const input = findInputElement();
  if (!input) return false;
  const sk = resolveSessionKey();
  const txt = readRawComposerText(input);
  state.lastDraftRestoredKey = sk;
  return saveDraftForSession(sk, txt);
}

function scheduleDraftSave() {
  if (!state.on || !state.config.draftSave || state.composing || state.generating) return;
  if (state.draftTimer) clearTimeout(state.draftTimer);
  state.draftTimer = setTimeout(() => {
    state.draftTimer = 0;
    try { flushDraftSave(); }
    catch (err) { warnOnce('草稿自动保存异常已忽略: ' + ((err && err.message) || err)); }
  }, DRAFT_DEBOUNCE_MS);
}

function isFocusBusyElsewhere(composerInput) {
  try {
    const dialogs = document.querySelectorAll('[role="dialog"],[aria-modal="true"]');
    for (const d of dialogs) {
      if (!d || d.id === 'voyage-panel') continue;
      if (d.hasAttribute && d.hasAttribute('hidden')) continue;
      return true;
    }
  } catch (e) { /* noop */ }
  try {
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    if (active && active !== composerInput && active !== document.body && active !== document.documentElement) {
      if (composerInput && typeof composerInput.contains === 'function' && composerInput.contains(active)) return false;
      const tag = active.tagName || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (active.getAttribute && active.getAttribute('contenteditable') === 'true') return true;
      if (active.closest && active.closest('.xterm,[role="dialog"]:not(#voyage-panel),[aria-modal="true"]')) return true;
    }
  } catch (e) { /* noop */ }
  return false;
}

function tryRestoreDraft() {
  if (!state.on || !state.config.draftSave || state.generating || state.composing) return false;
  const input = findInputElement();
  if (!input) return false;
  const sk = resolveSessionKey();
  if (sk === state.lastDraftRestoredKey) return false;
  // 若用户正在其他输入框/终端打字或宿主存在打开的模态框，暂缓恢复且不锁死 key，待焦点释放后自动补恢复
  if (isFocusBusyElsewhere(input)) return false;
  state.lastDraftRestoredKey = sk;

  // 若用户输入框里已经有内容，绝不覆写
  if (readRawComposerText(input).trim()) return false;
  const saved = loadDraftForSession(sk);
  if (!saved || !saved.trim()) return false;
  return writeComposerText(input, saved);
}

function detachDraftSave() {
  if (state.draftTimer) { clearTimeout(state.draftTimer); state.draftTimer = 0; }
  state.lastDraftRestoredKey = '';
  draftStoreCache = null;
  effortMemCache = null;
  cleanupCockpitAudio();
}
