/* ══════════ 二、状态 ══════════ */
const state = {
  on: false,
  gearIndex: 0,
  gearCount: 0,
  anchorKey: 'leo',
  anchorKeys: [],
  effortCountSeen: 0,
  menuTexts: null,
  justClickedGear: 0,
  dark: true,
  reduced: false,
  mqReduced: null,
  readoutTimer: 0,
  fpsCap: TARGET_FPS,
  quality: 2,
  vsyncMs: 0,
  frameDiv: 1,
  rafTick: 0,
  lastRaf: 0,
  costBuf: null,
  costN: 0,
  costIdx: 0,
  costTick: 0,
  p50: 0,
  p90: 0,
  longFrames: 0,
  sidebarEl: null,
  composerEl: null,
  scrollEl: null,
  featureAppearT0: 0,
  raf: 0,
  lastFrame: 0,
  stars: [],
  dust: [],
  thrust: 1,
  mx: 0,
  my: 0,
  pmx: 0,
  pmy: 0,
  flowPhase: 0,
  pulsePhase: 0,
  gravPhase: 0,
  starAlpha: [],
  params: null,
  lerpParams: null,
  fromParams: null,
  toParams: null,
  paramT0: 0,
  warpT0: 0,
  warpDir: 0,
  warpShipT0: 0,
  warpShipDir: 0,
  warpShipAnchor: 'leo',
  warpPhase: 'idle',
  shipVisible: false,
  lastMotion: '',
  rehomeT0: 0,
  generating: false,
  generatingStartT0: 0,
  arrivalRippleT0: 0,
  awaitingApproval: false,
  themeBridgeActive: false,
  themeApi: null,
  themeOverrideDispose: null,
  themeChangeUnsub: null,
  composing: false,
  autopilotManualLock: false,
  autopilotLastSwitchAt: 0,
  autopilotLastScore: -1,
  autopilotTier: 0,
  autopilotReasonKey: '',
  autopilotReason: '',
  autopilotTargetLabel: '',
  autopilotWarpFlashT0: 0,
  autopilotHudTimer: 0,
  autopilotTimer: 0,
  autopilotSawEmpty: false,
  internalSwitchInFlight: false,
  silentTimers: [],
  focusGuard: null,
  readoutPrevVisual: '',
  observers: [],
  listeners: [],
  resizeTimer: 0,
  observeTimer: 0,
  readoutHost: null,
  readoutPrevGear: -1,
  appRoot: null,
  flowContainer: null,
  flowObserver: null,
  hiddenCanvases: new Set(),
  checkedCanvases: new WeakSet(),
  canvasDirty: true,
  clearedStages: new Set(),
  lastStageScan: 0,
  seenRows: new WeakSet(),
  focused: true,
  panelTab: 'visual',
  currentModelKey: '',
  currentSessionKey: '',
  lastMemoryRestoredKey: '',
  draftTimer: 0,
  lastDraftRestoredKey: '',
  contextPct: null,
  lastContextScan: 0,
  config: Object.assign({}, DEFAULT_CONFIG),
};

const normText = s => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
let warnedOnce = false;
function warnOnce(msg) {
  if (warnedOnce) return;
  warnedOnce = true;
  try { console.warn('[voyage-theme] ' + msg); } catch (e) { /* noop */ }
}


function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const hexToRgb = h => { const v = parseInt(h.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const rgba = (h, a) => { const [r, g, b] = hexToRgb(h); return `rgba(${r},${g},${b},${a})`; };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = v => Math.max(0, Math.min(1, v));
const easeOutCubic = t => 1 - Math.pow(1 - clamp01(t), 3);


function visualAnchorKey() {
  if (state.config && state.config.orbitLock && ANCHORS[state.config.orbitLock]) {
    return state.config.orbitLock;
  }
  return state.anchorKeys[state.gearIndex] || ANCHOR_ORDER[state.gearIndex] || 'leo';
}

function paramsAtGear(i) {
  const n = state.gearCount;
  const key = state.anchorKeys[i];
  if (GEAR_MAPS[n] && key) return paramsForAnchor(key);
  const t = n > 1 ? i / (n - 1) : 0;
  return interpolateParams(t);
}
const steadyParams = () => {
  if (state.config && state.config.orbitLock && ANCHORS[state.config.orbitLock]) {
    return paramsForAnchor(state.config.orbitLock);
  }
  return paramsAtGear(state.gearIndex);
};

function gearLineOpacity() {
  if (state.config && state.config.orbitLock && ANCHORS[state.config.orbitLock]) {
    return ANCHORS[state.config.orbitLock].line;
  }
  if (LINE_MAPS[state.gearCount]) return LINE_MAPS[state.gearCount][state.gearIndex];
  const t = state.gearCount > 1 ? state.gearIndex / (state.gearCount - 1) : 0;
  return interpolateParams(t).line;
}


function perfNow() {
  return (typeof performance !== 'undefined' && performance && typeof performance.now === 'function')
    ? performance.now() : Date.now();
}

function effFps() {
  if (state.config.fps === 0) return 0;
  const cap = state.fpsCap || TARGET_FPS;
  return state.focused ? cap : Math.min(cap, BLUR_FPS);
}

function resetPerf() {
  state.costBuf = state.costBuf || new Float32Array(PERF_WINDOW);
  state.costN = 0;
  state.costIdx = 0;
  state.costTick = 0;
  state.longFrames = 0;
}

/* p90 自适应：先降画质（Q2→Q1→Q0），仍超预算再降帧率（60→30→20，永不低于 20）；
   轻松时按相反顺序自动回升，避免偶发卡顿锁死低帧。 */
function trackFrameCost(cost, rafGap) {
  if (state.reduced || state.config.fps === 0) return;
  if (rafGap > 50) state.longFrames = (state.longFrames || 0) + 1;
  if (!state.costBuf) state.costBuf = new Float32Array(PERF_WINDOW);
  const buf = state.costBuf;
  buf[state.costIdx] = cost;
  state.costIdx = (state.costIdx + 1) % PERF_WINDOW;
  if (state.costN < PERF_WINDOW) { state.costN++; return; }
  if (++state.costTick < PERF_EVAL_EVERY) return;
  state.costTick = 0;

  const sorted = Array.from(buf).sort((a, b) => a - b);
  state.p50 = sorted[PERF_WINDOW >> 1];
  state.p90 = sorted[Math.floor(PERF_WINDOW * 0.9)];
  const curFps = effFps() || TARGET_FPS;
  const budget = (1000 / curFps) * 0.5; // 60fps → 8.3ms，30fps → 16.7ms

  if (state.p90 > budget) {
    if (state.quality > 0) {
      state.quality--;
    } else {
      const next = FPS_LADDER.find(f => f < (state.fpsCap || TARGET_FPS));
      if (next) { state.fpsCap = next; warnOnce('本机合成偏慢，帧率自动降到 ' + next + 'fps'); }
    }
    resetPerf();
  } else if (state.p90 < budget * 0.35) {
    if ((state.fpsCap || TARGET_FPS) < TARGET_FPS) {
      state.fpsCap = FPS_LADDER[Math.max(0, FPS_LADDER.indexOf(state.fpsCap) - 1)];
    } else if (state.quality < 2) {
      state.quality++;
    }
    resetPerf();
  }
}

const PARAM_KEYS = ['stars', 'bright', 'arc', 'e', 'speed', 'line'];
function updateLerpParams(now) {
  if (state.fromParams && state.toParams) {
    const t = clamp01((now - state.paramT0) / PARAM_TRANSITION_MS);
    const P = state.lerpParams || (state.lerpParams = {});
    for (let i = 0; i < PARAM_KEYS.length; i++) {
      const k = PARAM_KEYS[i];
      P[k] = lerp(state.fromParams[k], state.toParams[k], t);
    }
    P.stars = Math.round(P.stars);
    P.motion = state.toParams.motion;
    P.ring = state.toParams.ring;
    P.anchor = state.toParams.anchor;
    state.params = P;
    if (t >= 1) { state.params = state.toParams; state.fromParams = state.toParams = null; }
  } else if (!state.params) {
    state.params = steadyParams();
  }
}

/* 帧循环：测算屏幕 vsync 间隔后按整数分频渲染，彻底消除 33/50ms 交替抖动 */

/* ══════════ 八、生命周期 ══════════ */
/* 所有挂到宿主身上的监听器都必须包一层：capture 阶段一旦抛错，
   宿主自己的点击/键盘链路会在同一个 dispatch 里被中断，等于皮肤搞坏了宿主 UI。
   吞掉异常 + 计数 + 只提示有限次，绝不影响宿主行为。 */
function on(el, type, fn, opts) {
  if (!el || typeof el.addEventListener !== 'function') return;
  const safe = function (ev) {
    try { return fn.call(this, ev); }
    catch (err) {
      state.handlerErrors = (state.handlerErrors || 0) + 1;
      if (state.handlerErrors <= 3) warnOnce('事件处理异常已忽略: ' + ((err && err.message) || err));
      return undefined;
    }
  };
  el.addEventListener(type, safe, opts);
  state.listeners.push([el, type, safe, opts]);
}
/* MutationObserver 回调同理：回调抛错不会停掉 observer，但会刷屏控制台 */
function safeObserve(cb) {
  return function (mutations, observer) {
    try { cb(mutations, observer); }
    catch (err) {
      state.observerErrors = (state.observerErrors || 0) + 1;
      if (state.observerErrors <= 3) warnOnce('DOM 观察异常已忽略: ' + ((err && err.message) || err));
    }
  };
}

