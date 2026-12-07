// @local/voyage-theme — 「远航 Voyage」space theme for the DSH web client.
// Architecture:
//   1. CONFIG & LOCALE  — 5 orbital anchors, gear maps, runtime config
//   2. STATE            — lifecycle, motion transition, warp & rehome state
//   3. RENDER (canvas)  — sprite-cached starfield, banded earth arc, lunar limb,
//                         doppler accretion ring, warp streaks, gravitational bend
//   4. STYLES           — z-index:0 background canvas + CSS atmospheric gradients +
//                         porthole glass surfaces + accent propagation + signal line
//   5. READOUT & CTRL   — 5-dot orbital scale + dual-layer readout, menu/caption sync
//   6. LIFECYCLE        — scoped observers, host canvas guard, full teardown on disable

window.__ModuleLoader__.load({
  id: '@local/voyage-theme',
  factory(require) {
    'use strict';

    /* ══════════ 一、配置表（锚点 + 常量 + 运行时配置）══════════ */
    const ANCHORS = {
      // 双色光谱：dark/light = 主荧光色，dark2/light2 = 次级能量辉光色（--voyage-accent-2）
      leo:     { name: '近地轨道', readout: '400 km',         dark: '#38BDF8', dark2: '#00F0FF', light: '#0284C7', light2: '#06B6D4', stars: 80, bright: 1.0,  arc: 0.78, e: 0.065, motion: 'twinkle',  speed: 0,   ring: false, line: 0.42 },
      moon:    { name: '月球轨道', readout: '384,400 km',     dark: '#A5F3FC', dark2: '#60A5FA', light: '#0E7490', light2: '#3B82F6', stars: 68, bright: 0.90, arc: 0.34, e: 0.032, motion: 'parallax', speed: 2.2, ring: false, line: 0.54 },
      sun:     { name: '太阳轨道', readout: '150,000,000 km', dark: '#FBBF24', dark2: '#FB7185', light: '#D97706', light2: '#E11D48', stars: 56, bright: 0.82, arc: 0.16, e: 0.020, motion: 'parallax', speed: 4.5, ring: false, line: 0.66 },
      deep:    { name: '深空',     readout: '1 ly',           dark: '#A78BFA', dark2: '#22D3EE', light: '#7C3AED', light2: '#0891B2', stars: 48, bright: 0.78, arc: 0.08, e: 0.012, motion: 'stretch',  speed: 14,  ring: false, line: 0.80 },
      // 第 5 档读数用史瓦西半径符号 Rₛ，避免中文下「事件视界 · EVENT HORIZON」同义重复
      horizon: { name: '事件视界', readout: 'Rₛ',             dark: '#FF9E3D', dark2: '#F43F5E', light: '#EA580C', light2: '#DC2626', stars: 18, bright: 0.52, arc: 0,    e: 0,     motion: 'converge', speed: 7,   ring: true,  line: 0.95 },
    };
    const ANCHOR_ORDER = ['leo', 'moon', 'sun', 'deep', 'horizon'];
    const ANCHOR_T = { leo: 0, moon: 0.25, sun: 0.5, deep: 0.75, horizon: 1 };


    /* 铭牌固定纯英文（不再随宿主语言切换）：宽度缩短约 40%，也不再需要
       监听 html[lang] 的常驻 MutationObserver。控制台里仍显示中文名字。 */
    const anchorName = k => (ANCHORS[k] || ANCHORS.leo).name;
    const ANCHOR_LABELS = {
      leo:     'LOW EARTH ORBIT',
      moon:    'LUNAR ORBIT',
      sun:     'SOLAR ORBIT',
      deep:    'DEEP SPACE',
      horizon: 'EVENT HORIZON',
    };

    // 档位→锚点固定映射表（1–5 档）；其它档位数走 buildAnchorsFor 单调映射 + paramsAtGear 连续插值
    const GEAR_MAPS = {
      5: ['leo', 'moon', 'sun', 'deep', 'horizon'],
      4: ['leo', 'moon', 'deep', 'horizon'],
      3: ['leo', 'deep', 'horizon'],
      2: ['leo', 'horizon'],
      1: ['leo'],
    };
    const LINE_MAPS = {
      5: [0.34, 0.46, 0.58, 0.74, 0.92],
      4: [0.34, 0.46, 0.74, 0.92],
      3: [0.34, 0.74, 0.92],
    };

    // 带色偏的深空真空底色（近黑但不脏，让荧光色有冷/暖背景承托）
    const DARK_BG = { leo: '#030914', moon: '#040812', sun: '#09060E', deep: '#050412', horizon: '#040308' };
    const LIGHT_BG = { leo: '#EAF4FF', moon: '#ECF4F8', sun: '#FDF5EB', deep: '#F1EEFF', horizon: '#FCF1E8' };

    const ARC_STROKE = {
      darkCore: '#E0F7FF', dark: '#38BDF8', darkGlow: '#00E5FF',
      lightCore: '#FFFFFF', light: '#0284C7', lightGlow: '#38BDF8',
    };
    // 卡冈图雅三层色温：白热核心 → 炽橙主盘 → 红移外缘
    const RING_COLOR = {
      darkCore: '#FFF6DE', darkMid: '#FF9E3D', darkOuter: '#F43F5E',
      lightCore: '#FFF0D4', lightMid: '#EA580C', lightOuter: '#BE123C',
    };
    const MOON_COLOR = { dark: '#C8D3E4', light: '#6B7A90' };

    // 深色星点微色温（冷白 / 微蓝 / 微暖），提升星空层次感；浅色使用晶莹星光点而非暗灰污渍
    const STAR_DARK_TINTS = [
      [232, 238, 248],
      [188, 214, 248],
      [246, 232, 212],
    ];
    const STAR_LIGHT_CORE = [255, 255, 255];
    const STAR_LIGHT_HALO = [92, 114, 148];

    const DUST_COUNT = 130;
    const DUST_SEED = 771219;
    const STAR_CAP = 80;
    const STAR_SEED = 20240601;
    const MONO_FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

    const EFFORT_LADDER = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
    const EFFORT_CAPTIONS = {
      off: ['off', 'none', '关', '关闭', '无'],
      minimal: ['minimal', '极低'],
      low: ['low', '低'],
      medium: ['medium', '中'],
      high: ['high', '高'],
      xhigh: ['xhigh', 'extra high', '极高'],
      max: ['max', '最高', '最大'],
      default: ['default', '默认'],
    };

    /* 主画布只画背景星空、无文字，超采样到 2x 纯属浪费显存：
       2K 屏 DPR=2 时 5120×2880×4B ≈ 59MB，封到 1.25 后 ≈ 23MB（-61%）。
       离屏天体/星点是细节图，留 1.5。 */
    const DPR_MAX = 1.5;
    const CANVAS_DPR_MAX = 1.25;
    const RESIZE_DEBOUNCE_MS = 150;
    const PARAM_TRANSITION_MS = 600;
    const WARP_MS = 650;
    const REHOME_MS = 600;
    const READOUT_MOVE_MS = 180;
    const ENTRY_MS = 220;
    const REDUCED_ENTRY_MS = 120;
    const REDUCED_COLOR_MS = 0;
    const RING_PERIOD_S = 6;
    /* A1：黑洞位置与倾角。右上偏心 0.70 / 0.30，整体倾斜 -22°（多普勒亮环偏向左上）。 */
    const HOLE_X = 0.78;
    const HOLE_Y = 0.30;
    const PULSAR_TILT = -32 * Math.PI / 180;
    const HOLE_TILT = (-22 * Math.PI) / 180;
    const OBSERVE_THROTTLE_MS = 120;
    const STAGE_SCAN_MS = 800;
    /* 自适应帧率阶梯与 p90 窗口（先降画质 Q2→Q1→Q0，再降帧率 60→30→20，永不低于 20） */
    const TARGET_FPS = 60;
    const FPS_LADDER = [60, 30, 20];
    const BLUR_FPS = 30;
    const PERF_WINDOW = 90;
    const PERF_EVAL_EVERY = 45;
    /* 天体切档的浮现时长：与 650ms 跃迁星轨接续，读起来是「跃迁结束→天体浮现」 */
    const FEATURE_APPEAR_MS = 350;
    const MAX_GEARS = 12;
    const CONFIG_STORAGE_KEY = 'voyage-theme:config';

    const DEFAULT_CONFIG = {
      intensity: 1.0,      // 0..1.5 全局背景视觉强度
      glass: true,         // 舷窗玻璃半透明表面
      warp: true,          // 换档跃迁光尾过渡
      readout: true,       // 轨道读数行
      fps: 60,             // 60 / 0（0=静态；旧版 30/15 自动迁移为 60）
      lightStrength: 1.0,  // 浅色晨昏强度倍率
      parallax: true,      // 舷窗 3D 鼠标视差
    };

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
      lastMotion: '',
      rehomeT0: 0,
      generating: false,
      observers: [],
      listeners: [],
      resizeTimer: 0,
      observeTimer: 0,
      readoutHost: null,
      readoutPrevGear: -1,
      appRoot: null,
      flowContainer: null,
      hiddenCanvases: new Set(),
      checkedCanvases: new WeakSet(),
      canvasDirty: true,
      clearedStages: new Set(),
      lastStageScan: 0,
      seenRows: new WeakSet(),
      focused: true,
      config: Object.assign({}, DEFAULT_CONFIG),
    };

    const normText = s => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
    let warnedOnce = false;
    function warnOnce(msg) {
      if (warnedOnce) return;
      warnedOnce = true;
      try { console.warn('[voyage-theme] ' + msg); } catch (e) { /* noop */ }
    }

    /* 只认白名单键：localStorage 或 __voyageConfig.set 塞进来的 __proto__ /
       constructor 之类的键一律丢弃，避免原型污染和意外的字段注入。 */
    const CONFIG_KEYS = ['intensity', 'glass', 'warp', 'readout', 'fps', 'lightStrength', 'parallax'];
    function pickConfig(src, dst) {
      if (!src || typeof src !== 'object') return dst;
      for (const key of CONFIG_KEYS) {
        if (Object.prototype.hasOwnProperty.call(src, key)) dst[key] = src[key];
      }
      return dst;
    }

    function loadConfig(override) {
      const cfg = Object.assign({}, DEFAULT_CONFIG);
      try {
        if (typeof localStorage !== 'undefined' && localStorage.getItem) {
          const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
          if (raw) pickConfig(JSON.parse(raw), cfg);
        }
      } catch (e) { /* ignore malformed storage */ }
      pickConfig(override, cfg);
      /* 数值一律走「有限数 → 夹紧，脏值 → 回默认」：早先用 `Number(v) || 0`
         会把 '8abc' 变成 0（直接把画面强度打成全黑），不是好的降级方向。 */
      const num = (v, def, lo, hi) => {
        const n = Number(v);
        return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def;
      };
      cfg.intensity = num(cfg.intensity, DEFAULT_CONFIG.intensity, 0, 1.5);
      cfg.lightStrength = num(cfg.lightStrength, DEFAULT_CONFIG.lightStrength, 0, 1.5);
      const fpsNum = Number(cfg.fps);
      cfg.fps = fpsNum === 0 ? 0 : TARGET_FPS; // 仅保留 60 / 静态（0）；旧版 30/15/脏值一律迁移为 60
      cfg.glass = cfg.glass !== false;
      cfg.warp = cfg.warp !== false;
      cfg.readout = cfg.readout !== false;
      cfg.parallax = cfg.parallax !== false;
      state.config = cfg;
      return cfg;
    }

    function updateConfig(patch) {
      const next = loadConfig(Object.assign({}, state.config, patch));
      try {
        if (typeof localStorage !== 'undefined' && localStorage.setItem) {
          localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(next));
        }
      } catch (e) { /* noop */ }
      if (!state.on) return next;
      if (next.glass) document.body.setAttribute('data-voyage-glass', '');
      else document.body.removeAttribute('data-voyage-glass');
      if (readoutEl) readoutEl.style.display = next.readout ? '' : 'none';
      if (next.fps === 0 || state.reduced) { stopLoop(); renderStatic(); }
      else { startLoop(); }
      return next;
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

    function buildAnchorsFor(count) {
      if (GEAR_MAPS[count]) return GEAR_MAPS[count].slice();
      const len = ANCHOR_ORDER.length;
      const n = Math.max(1, count);
      const keys = [];
      let prev = 0;
      for (let i = 0; i < n; i++) {
        const t = n > 1 ? i / (n - 1) : 0;
        let idx = Math.round(Math.pow(t, 0.85) * (len - 1));
        if (n <= len) idx = Math.min(idx, len - 1 - (n - 1 - i));
        idx = Math.max(idx, prev);
        prev = idx;
        keys.push(ANCHOR_ORDER[idx]);
      }
      return keys;
    }

    function paramsForAnchor(key) {
      const a = ANCHORS[key] || ANCHORS.leo;
      return {
        anchor: key,
        stars: a.stars, bright: a.bright, arc: a.arc, e: a.e,
        speed: a.speed, line: a.line, ring: a.ring, motion: a.motion,
      };
    }

    function interpolateParams(t) {
      const pos = ANCHOR_T;
      let ai = 0;
      for (let i = 0; i < ANCHOR_ORDER.length; i++) if (pos[ANCHOR_ORDER[i]] <= t + 1e-9) ai = i;
      const bi = Math.min(ai + 1, ANCHOR_ORDER.length - 1);
      const ta = pos[ANCHOR_ORDER[ai]], tb = pos[ANCHOR_ORDER[bi]];
      const f = tb === ta ? 0 : clamp01((t - ta) / (tb - ta));
      const pa = paramsForAnchor(ANCHOR_ORDER[ai]), pb = paramsForAnchor(ANCHOR_ORDER[bi]);
      return {
        anchor: f >= 0.5 ? ANCHOR_ORDER[bi] : ANCHOR_ORDER[ai],
        stars: Math.round(lerp(pa.stars, pb.stars, f)),
        bright: Number(lerp(pa.bright, pb.bright, f).toFixed(2)),
        arc: Number(lerp(pa.arc, pb.arc, f).toFixed(2)),
        e: Number(lerp(pa.e, pb.e, f).toFixed(2)),
        speed: Number(lerp(pa.speed, pb.speed, f).toFixed(2)),
        line: Number(lerp(pa.line, pb.line, f).toFixed(2)),
        motion: pb.motion,
        ring: t >= 1 - 1e-9 && pb.ring,
      };
    }

    function paramsAtGear(i) {
      const n = state.gearCount;
      const key = state.anchorKeys[i];
      if (GEAR_MAPS[n] && key) return paramsForAnchor(key);
      const t = n > 1 ? i / (n - 1) : 0;
      return interpolateParams(t);
    }
    const steadyParams = () => paramsAtGear(state.gearIndex);

    function gearLineOpacity() {
      if (LINE_MAPS[state.gearCount]) return LINE_MAPS[state.gearCount][state.gearIndex];
      const t = state.gearCount > 1 ? state.gearIndex / (state.gearCount - 1) : 0;
      return interpolateParams(t).line;
    }

    /* ══════════ 三、渲染（canvas：sprite 星点 + 条带弧光 + 标志天体 + 吸积环 + 跃迁）══════════ */
    let canvas = null, ctx2d = null, overlay = null, styleEl = null;
    let readoutEl = null, readoutScale = null, readoutDots = [], readoutLayerA = null, readoutLayerB = null;
    let panelEl = null;

    // 离屏缓存（全部按需小尺寸分配，避免整屏三倍显存占用）
    let arcLayer = null, arcKey = '', arcBandH = 0;
    let dustLayer = null, dustKey = '';
    let flareLayer = null, flareKey = '', flareW = 0;
    /* 双 bundle 天体缓存（当前档 + 上一档 + 空闲预热槽）：
       每个 bundle 包含该档专属的多张离屏层，切档时旧前槽主动 width=height=0 归还 GPU 显存，
       来回切换零重建；跃迁 650ms 内通过 requestIdleCallback 预构建目标档，彻底消除切档卡顿。 */
    let featureBundle = null, prevBundle = null, pendingBundle = null, featureSize = 0, idleHandle = 0;
    let starSprites = null, starSpritesDark = null;

    function disposeCanvas(c) {
      if (!c) return;
      try { c.width = 0; c.height = 0; } catch (e) { /* noop */ }
    }

    function makeLayer(cssSize, dpr) {
      if (cssSize < 16) return null;
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(cssSize * dpr));
      c.height = Math.max(1, Math.round(cssSize * dpr));
      const g = c.getContext && c.getContext('2d');
      if (!g) { disposeCanvas(c); return null; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { c, g };
    }

    function disposeBundle(b) {
      if (!b || !b.layers) return;
      for (const k in b.layers) disposeCanvas(b.layers[k]);
      b.layers = null;
    }

    const ric = (typeof requestIdleCallback === 'function')
      ? (fn) => requestIdleCallback(fn, { timeout: 300 })
      : (fn) => setTimeout(fn, 16);
    const cic = (typeof cancelIdleCallback === 'function') ? cancelIdleCallback : clearTimeout;

    function cancelIdle() {
      if (idleHandle) { cic(idleHandle); idleHandle = 0; }
    }

    function disposeAllBundles() {
      disposeBundle(featureBundle);
      disposeBundle(prevBundle);
      disposeBundle(pendingBundle);
      featureBundle = prevBundle = pendingBundle = null;
      featureSize = 0;
      cancelIdle();
    }

    function getBundle(key, build) {
      if (featureBundle && featureBundle.key === key) return featureBundle;
      let next = null;
      if (pendingBundle && pendingBundle.key === key) { next = pendingBundle; pendingBundle = null; }
      else if (prevBundle && prevBundle.key === key) { next = prevBundle; prevBundle = null; }
      else next = build();
      if (!next) return null;
      disposeBundle(prevBundle);
      prevBundle = featureBundle;
      featureBundle = next;
      featureSize = next.size;
      state.featureAppearT0 = perfNow();
      return featureBundle;
    }

    function bundleSpecFor(anchor) {
      const W = window.innerWidth || 0, H = window.innerHeight || 0;
      if (W < 16 || H < 16) return null;
      const ringR = Math.min(W, H) * 0.115;
      const dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
      const dk = state.dark ? 'd' : 'l';
      if (anchor === 'sun') {
        const r = Math.max(24, Math.round(ringR * 0.9));
        const size = Math.ceil(r * 4.8);
        return { key: 'sun:' + size + '@' + dpr + '|' + dk, build: () => buildSunBundle(r, size, dpr) };
      }
      if (anchor === 'deep') {
        const r = Math.max(26, Math.round(ringR * 0.86));
        const size = Math.ceil(r * 5.6);
        return { key: 'deep:' + size + '@' + dpr + '|' + dk, build: () => buildPulsarBundle(r, size, dpr) };
      }
      if (anchor === 'horizon') {
        const r = Math.max(28, Math.round(ringR));
        const size = Math.ceil(r * 5.6);
        return { key: 'horizon:' + size + '@' + dpr + '|' + dk, build: () => buildRingBundle(r, size, dpr) };
      }
      return null;
    }

    /* 切档跃迁期间在空闲帧预构建目标天体 bundle，避免在跃迁首帧同步阻塞主线程 */
    function prewarmBundle(anchor) {
      cancelIdle();
      if (anchor !== 'sun' && anchor !== 'deep' && anchor !== 'horizon') return;
      idleHandle = ric(() => {
        idleHandle = 0;
        if (!state.on) return;
        const spec = bundleSpecFor(anchor);
        if (!spec) return;
        if ((featureBundle && featureBundle.key === spec.key) || (prevBundle && prevBundle.key === spec.key)) return;
        disposeBundle(pendingBundle);
        pendingBundle = spec.build();
      });
    }

    /* 远景星尘预渲染为单张整屏静态层，每帧仅 1 次 drawImage（彻底消除 130 次 globalAlpha+fillRect） */
    function ensureDustLayer(W, H) {
      if (W < 16 || H < 16 || !state.dust.length) return null;
      const dpr = Math.min(window.devicePixelRatio || 1, CANVAS_DPR_MAX);
      const key = W + 'x' + H + '@' + dpr + '|' + (state.dark ? 'd' : 'l');
      if (dustLayer && dustKey === key) return dustLayer;
      disposeCanvas(dustLayer);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(W * dpr));
      c.height = Math.max(1, Math.round(H * dpr));
      const g = c.getContext && c.getContext('2d');
      if (!g) { disposeCanvas(c); dustLayer = null; dustKey = ''; return null; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const dark = state.dark;
      g.fillStyle = dark ? '#D6E2F5' : '#FFFFFF';
      for (let i = 0; i < state.dust.length; i++) {
        const d = state.dust[i];
        g.globalAlpha = clamp01(d.a * (dark ? 1 : 0.72));
        g.fillRect(d.x * W, d.y * H, d.r * 1.4, d.r * 1.4);
      }
      g.globalAlpha = 1;
      dustLayer = c;
      dustKey = key;
      return dustLayer;
    }

    /* 太阳变形镜头拉丝离屏条带：预渲染渐变一次，逐帧仅用 globalAlpha 脉冲 */
    function ensureSunFlareLayer(W) {
      const span = W * 0.36;
      const fw = Math.max(32, Math.ceil(span * 1.35));
      const dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
      const key = fw + '@' + dpr + '|' + (state.dark ? 'd' : 'l');
      if (flareLayer && flareKey === key) return flareLayer;
      disposeCanvas(flareLayer);
      const c = document.createElement('canvas');
      c.width = Math.round(fw * dpr);
      c.height = Math.round(4 * dpr);
      const g = c.getContext && c.getContext('2d');
      if (!g) { disposeCanvas(c); flareLayer = null; flareKey = ''; return null; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const dark = state.dark;
      const grd = g.createLinearGradient(0, 2, fw, 2);
      grd.addColorStop(0.00, 'rgba(252,211,77,0)');
      grd.addColorStop(0.68, dark ? 'rgba(252,211,77,0.40)' : 'rgba(217,119,6,0.26)');
      grd.addColorStop(0.78, dark ? 'rgba(255,253,245,0.88)' : 'rgba(255,248,220,0.65)');
      grd.addColorStop(0.88, dark ? 'rgba(251,113,133,0.28)' : 'rgba(225,29,72,0.18)');
      grd.addColorStop(1.00, 'rgba(251,113,133,0)');
      g.fillStyle = grd;
      g.fillRect(0, 1, fw, 2);
      flareLayer = c;
      flareKey = key;
      flareW = fw;
      return flareLayer;
    }

    function buildStars() {
      const rnd = mulberry32(STAR_SEED);
      state.stars = [];
      for (let i = 0; i < STAR_CAP; i++) {
        const r = 0.5 + rnd() * 0.9;
        // 按真实星等幂律：78% 微星 / 18% 中亮星 / 4% 主星（带十字衍射微丝）
        const tierRoll = rnd();
        const sizeTier = tierRoll < 0.78 ? 0 : (tierRoll < 0.96 ? 1 : 2);
        const tintRoll = rnd();
        const tintIdx = tintRoll < 0.68 ? 0 : (tintRoll < 0.86 ? 1 : 2);
        state.stars.push({
          x: rnd(), y: rnd(), r, sizeTier, tintIdx,
          base: 0.28 + rnd() * 0.62,
          phase: rnd() * Math.PI * 2,
          period: 3.6 + rnd() * 4.4,
          depth: rnd(),
          px: 0, py: 0, rx: 0, ry: 0, init: false,
        });
      }
      state.starAlpha = state.stars.map(() => 0);
    }

    function buildDust() {
      const rnd = mulberry32(DUST_SEED);
      state.dust = [];
      for (let i = 0; i < DUST_COUNT; i++) {
        const r = 0.35 + rnd() * 0.55;
        const a = 0.10 + rnd() * 0.22;
        const x = rnd(), y = rnd();
        state.dust.push({ x, y, r, a });
      }
    }

    /* 预渲染「针尖星芒」sprite（3 档尺寸 × 3 色温），**合并成一张 24×36 逻辑图集**。
       原先 9 张独立 canvas = 9 个 GPU 纹理句柄；合并后只剩 1 个，批处理也更快。
       位图按 devicePixelRatio 放大再回缩到逻辑像素，否则 2x 屏上 1px 点会糊成雪花。
       能量集中在中心 25% 内，只给 4% 主星加极细十字衍射丝。 */
    let starSpritesKey = '';
    const SPRITE_DIMS = [4, 8, 12];
    function ensureStarSprites() {
      const dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
      const key = (state.dark ? 'd' : 'l') + '@' + dpr;
      if (starSprites && starSpritesKey === key) return starSprites;

      const dark = state.dark;
      const specs = [
        { coreR: 0.68, haloR: 1.2, spike: 0,    dim: SPRITE_DIMS[0] },
        { coreR: 1.15, haloR: 2.6, spike: 0,    dim: SPRITE_DIMS[1] },
        { coreR: 1.55, haloR: 3.8, spike: 4.5,  dim: SPRITE_DIMS[2] },
      ];
      const rowH = SPRITE_DIMS[2];
      const atlasW = SPRITE_DIMS[0] + SPRITE_DIMS[1] + SPRITE_DIMS[2];
      const atlasH = rowH * STAR_DARK_TINTS.length;

      const c = document.createElement('canvas');
      c.width = Math.round(atlasW * dpr);
      c.height = Math.round(atlasH * dpr);
      const g = c.getContext && c.getContext('2d');
      if (!g) return null;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);

      const cells = [];
      for (let t = 0; t < STAR_DARK_TINTS.length; t++) {
        const row = [];
        const tint = dark ? STAR_DARK_TINTS[t] : STAR_LIGHT_CORE;
        const r = tint[0], gCol = tint[1], b = tint[2];
        let ox = 0;
        const oy = t * rowH;
        for (const sp of specs) {
          const half = sp.dim / 2;
          g.save();
          g.translate(ox, oy + (rowH - sp.dim) / 2);
          const grd = g.createRadialGradient(half, half, 0, half, half, sp.haloR);
          grd.addColorStop(0, dark ? `rgba(${r},${gCol},${b},1)` : 'rgba(255,255,255,0.98)');
          grd.addColorStop(0.28, `rgba(${r},${gCol},${b},${dark ? 0.42 : 0.30})`);
          grd.addColorStop(1, `rgba(${r},${gCol},${b},0)`);
          g.fillStyle = grd;
          g.beginPath(); g.arc(half, half, sp.haloR, 0, Math.PI * 2); g.fill();

          // 高锐度针尖核心
          g.fillStyle = dark ? '#FFFFFF' : `rgba(${r},${gCol},${b},0.65)`;
          g.beginPath(); g.arc(half, half, sp.coreR * 0.65, 0, Math.PI * 2); g.fill();

          if (sp.spike > 0) {
            g.strokeStyle = `rgba(${r},${gCol},${b},${dark ? 0.34 : 0.22})`;
            g.lineWidth = 0.65;
            g.beginPath();
            g.moveTo(half - sp.spike, half); g.lineTo(half + sp.spike, half);
            g.moveTo(half, half - sp.spike); g.lineTo(half, half + sp.spike);
            g.stroke();
          }
          g.restore();
          // 源矩形按设备像素存，drawImage 才不会被 dpr 缩放二次采样
          row.push({ sx: Math.round(ox * dpr), sy: Math.round((oy + (rowH - sp.dim) / 2) * dpr),
                     sdim: Math.round(sp.dim * dpr), dim: sp.dim });
          ox += sp.dim;
        }
        cells.push(row);
      }
      starSprites = { c, cells };
      starSpritesKey = key;
      return starSprites;
    }

    // 查找宿主主应用根容器，挂 data-voyage-app 让内容稳稳在 z-index:0 画布之上。
    // DSH 真实挂载根常常是 body 下的无 ID 裸 <div>，只认 #root/#app 会漏掉 → 退化为按特征挑。
    function markAppRoot() {
      const candidate = document.querySelector('#root, #app')
        || [...document.body.children].find(el =>
          el.tagName === 'DIV'
          && !el.id.startsWith('voyage-')
          && !el.hasAttribute('data-radix-portal')
          && !el.hasAttribute('role'));
      if (candidate && candidate !== canvas && candidate !== overlay) {
        if (state.appRoot && state.appRoot !== candidate) state.appRoot.removeAttribute('data-voyage-app');
        candidate.setAttribute('data-voyage-app', '');
        state.appRoot = candidate;
      }
    }

    /* 打通激活会话页（data-phase="active"）里那层不透明舞台容器。
       做法：从视口右上方取命中链，只给「面积 ≥ 42% 视口 且 有不透明底色」的层打标记，
       侧栏/卡片/弹窗/菜单一律跳过，避免把正文和输入框也抠成透明。 */
    /* 切会话时宿主会重建整棵 DOM；Set 里留着已脱树的旧节点 = 泄漏。
       只在 selftest/回调频率很低的地方调用，不进每帧路径。 */
    function pruneDetached(set) {
      if (!set || !set.size) return;
      for (const el of set) {
        if (!el || !el.isConnected) set.delete(el);
      }
    }

    function clearOpaqueStage() {
      if (typeof document.elementsFromPoint !== 'function' || typeof getComputedStyle !== 'function') return;
      /* 性能闸门：elementsFromPoint + getBoundingClientRect 会强制同步布局，
         流式输出时 mutation 很密，若每 120ms 跑一次会持续制造重排。
         这里限到 800ms 一次；舞台层不是每帧都变的。 */
      const tick = Date.now();
      if (tick - (state.lastStageScan || 0) < STAGE_SCAN_MS) return;
      state.lastStageScan = tick;
      const W = window.innerWidth || 1280, H = window.innerHeight || 800;
      const hits = document.elementsFromPoint(Math.round(W * 0.62), Math.round(H * 0.28));
      for (const el of hits) {
        if (!el || el === document.body || el === document.documentElement) break;
        if (el.id && el.id.startsWith('voyage-')) continue;
        const r = el.getBoundingClientRect();
        /* 面积：>=42% 视口即可，全屏舞台（80–100%）本身就是要抠的那个。
           判据只看元素自身的形状与角色——绝不能看内部有没有 pre/img/table，
           否则满是代码块和图片的会话主舞台会被永远跳过。 */
        if (r.width * r.height < W * H * 0.42) continue;
        const role = (el.getAttribute && (el.getAttribute('role') || '')) || '';
        if (/^(dialog|alertdialog|menu|listbox|tooltip)$/.test(role)) continue;
        if (el.hasAttribute && el.hasAttribute('aria-modal')) continue;
        if (el.matches && el.matches('aside,[role="dialog"],[role="menu"],[role="listbox"]')) continue;
        if (radiusOf(el) > 10) continue;                      // 大圆角 = 卡片，不抠
        if (el === state.sidebarEl || el === state.readoutHost) continue;
        const bg = getComputedStyle(el).backgroundColor;
        if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
          el.setAttribute('data-voyage-stage-clear', '');
          state.clearedStages.add(el);
        }
      }
      pruneDetached(state.clearedStages);
      pruneDetached(state.hiddenCanvases);
      // 会话切换会重建 DOM：及时丢掉已脱离文档的引用，避免 Set 无限增长
      if (state.clearedStages.size > 24) {
        for (const el of state.clearedStages) {
          if (!el.isConnected) {
            if (el.removeAttribute) el.removeAttribute('data-voyage-stage-clear');
            state.clearedStages.delete(el);
          }
        }
      }
    }

    /* ───────── Medium（sun）日全食轻量经典版：珍珠白/香槟金静谧日冕 + 6 芒钻石星芒 ─────────
       与 Max 黑洞（-22° 斜宽盘、深绯红移、高速涡旋）形成清晰对比；每帧仅 2 次 drawImage。 */
    function paintSunStatic(g, mid, r, cGold, cRose, cHot, dark) {
      // 1. 静谧珍珠白/淡香槟金丝状日冕柔光
      const corona = g.createRadialGradient(mid, mid, r * 0.85, mid, mid, r * 2.25);
      corona.addColorStop(0.00, rgba(cGold, 0));
      corona.addColorStop(0.14, rgba(cHot, dark ? 0.36 : 0.22));
      corona.addColorStop(0.36, rgba(cGold, dark ? 0.24 : 0.14));
      corona.addColorStop(0.68, rgba(cRose, dark ? 0.09 : 0.05));
      corona.addColorStop(1.00, rgba(cRose, 0));
      g.fillStyle = corona;
      g.beginPath(); g.arc(mid, mid, r * 2.25, 0, Math.PI * 2); g.fill();

      // 2. 紧贴日缘的两道克制磁环日珥
      g.save();
      g.filter = 'blur(1.5px)';
      g.strokeStyle = rgba(cRose, dark ? 0.58 : 0.36);
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(mid + r * 0.78, mid - r * 0.56);
      g.quadraticCurveTo(mid + r * 1.24, mid - r * 0.48, mid + r * 0.94, mid - r * 0.18);
      g.stroke();
      g.beginPath();
      g.moveTo(mid - r * 0.88, mid + r * 0.40);
      g.quadraticCurveTo(mid - r * 1.20, mid + r * 0.66, mid - r * 0.62, mid + r * 0.76);
      g.stroke();
      g.restore();

      // 3. 暗紫黑蚀盘（真实遮挡后方星尘）
      g.fillStyle = dark ? '#08050D' : '#F4ECE1';
      g.beginPath(); g.arc(mid, mid, r * 0.97, 0, Math.PI * 2); g.fill();

      // 4. 内冕亮边（11 点方向最亮）
      const rim = g.createLinearGradient(mid - r, mid - r, mid + r, mid + r);
      rim.addColorStop(0.00, rgba(cHot, dark ? 0.96 : 0.80));
      rim.addColorStop(0.40, rgba(cGold, dark ? 0.68 : 0.46));
      rim.addColorStop(1.00, rgba(cRose, dark ? 0.18 : 0.12));
      g.strokeStyle = rim;
      g.lineWidth = 1.5;
      g.beginPath(); g.arc(mid, mid, r * 0.985, 0, Math.PI * 2); g.stroke();
    }

    function buildSunBundle(r, size, dpr) {
      const dark = state.dark;
      const cGold = dark ? '#FCD34D' : ANCHORS.sun.light;
      const cRose = dark ? ANCHORS.sun.dark2 : ANCHORS.sun.light2;
      const cHot = '#FFFDF5';
      const mid = size / 2;

      const disk = makeLayer(size, dpr);
      if (!disk) return null;
      paintSunStatic(disk.g, mid, r, cGold, cRose, cHot, dark);

      // 11 点方向 6 芒衍射星芒 sprite（JWST 风格钻石环）
      const ss = Math.ceil(r * 1.5);
      const star = makeLayer(ss, dpr);
      if (!star) { disposeCanvas(disk.c); return null; }
      const h = ss / 2, sg = star.g;
      const glow = sg.createRadialGradient(h, h, 0, h, h, h * 0.42);
      glow.addColorStop(0, rgba(cHot, 1));
      glow.addColorStop(0.3, rgba(cGold, dark ? 0.52 : 0.34));
      glow.addColorStop(1, rgba(cGold, 0));
      sg.fillStyle = glow;
      sg.beginPath(); sg.arc(h, h, h * 0.42, 0, Math.PI * 2); sg.fill();
      sg.translate(h, h);
      for (let k = 0; k < 6; k++) {
        sg.save();
        sg.rotate(k * Math.PI / 3 + Math.PI / 12);
        const lg = sg.createLinearGradient(0, 0, h, 0);
        lg.addColorStop(0, rgba(cHot, dark ? 0.92 : 0.72));
        lg.addColorStop(1, rgba(cGold, 0));
        sg.fillStyle = lg;
        sg.beginPath();
        sg.moveTo(0, -0.85);
        sg.lineTo(h * (k % 2 ? 0.68 : 1), 0);
        sg.lineTo(0, 0.85);
        sg.closePath();
        sg.fill();
        sg.restore();
      }

      return {
        key: 'sun:' + size + '@' + dpr + '|' + (dark ? 'd' : 'l'),
        size, r, starS: ss,
        layers: { disk: disk.c, star: star.c },
      };
    }

    function drawEclipse(B, px, py, now, intensity, appearA, sz) {
      const L = B.layers, s = sz / B.size, t = now / 1000;
      const baseA = clamp01(intensity * appearA);
      const pulse = 0.90 + 0.10 * Math.sin(2 * Math.PI * t / 7);
      const rr = B.r * s;

      ctx2d.save();
      ctx2d.translate(px, py);
      ctx2d.globalAlpha = clamp01(baseA * pulse);
      ctx2d.drawImage(L.disk, -sz / 2, -sz / 2, sz, sz);

      ctx2d.globalCompositeOperation = state.dark ? 'lighter' : 'source-over';
      const ssz = B.starS * s * (1 + 0.12 * Math.sin(2 * Math.PI * t / 7 + 1.3));
      ctx2d.globalAlpha = clamp01(baseA * (0.85 + 0.15 * pulse) * (state.dark ? 1 : 0.6));
      ctx2d.drawImage(L.star, -rr * 0.64 - ssz / 2, -rr * 0.74 - ssz / 2, ssz, ssz);
      ctx2d.restore();
      ctx2d.globalAlpha = 1;
      ctx2d.globalCompositeOperation = 'source-over';
    }

    /* ───────── High（deep）量子脉冲星：灯塔扫束 + 心跳脉冲 + 激波环 + 偶极磁力线 + 风云 + 22 光子流 ───────── */
    function paintPulsarBody(g, mid, r, cViolet, cCyan, cWhite, dark) {
      // 1. 远场紫青电离星云晕
      const nebula = g.createRadialGradient(mid, mid, 2, mid, mid, r * 2.2);
      nebula.addColorStop(0.00, rgba(cCyan, dark ? 0.34 : 0.20));
      nebula.addColorStop(0.32, rgba(cViolet, dark ? 0.22 : 0.12));
      nebula.addColorStop(1.00, rgba(cViolet, 0));
      g.fillStyle = nebula;
      g.beginPath(); g.arc(mid, mid, r * 2.2, 0, Math.PI * 2); g.fill();

      // D5. 4 条偶极磁力线回路（经典苹果形，极淡 0.12 透明度融入深空）
      g.save();
      g.translate(mid, mid);
      g.strokeStyle = rgba(cViolet, dark ? 0.12 : 0.08);
      g.lineWidth = 0.9;
      for (const side of [-1, 1]) {
        for (const span of [0.95, 1.42]) {
          g.beginPath();
          g.moveTo(0, -r * 0.18);
          g.bezierCurveTo(side * r * span * 1.15, -r * span * 0.68, side * r * span * 1.15, r * span * 0.68, 0, r * 0.18);
          g.stroke();
        }
      }
      g.restore();

      // 3. 紫青双层赤道磁层环（内环 blur(3px) 等离子柔光 + 亮线，外环 0.35 克制存在感）
      g.save();
      g.translate(mid, mid);
      g.scale(1, 0.30);
      const ringGrd = g.createLinearGradient(-r * 1.4, 0, r * 1.4, 0);
      ringGrd.addColorStop(0.00, rgba(cViolet, 0));
      ringGrd.addColorStop(0.28, rgba(cViolet, dark ? 0.72 : 0.48));
      ringGrd.addColorStop(0.50, rgba(cCyan, dark ? 0.90 : 0.65));
      ringGrd.addColorStop(0.72, rgba(cViolet, dark ? 0.72 : 0.48));
      ringGrd.addColorStop(1.00, rgba(cViolet, 0));
      g.lineWidth = 2.6;
      g.strokeStyle = rgba(cViolet, dark ? 0.55 : 0.36);
      g.filter = 'blur(3px)';
      g.beginPath(); g.arc(0, 0, r * 1.15, 0, Math.PI * 2); g.stroke();
      g.filter = 'none';
      g.lineWidth = 2.2;
      g.strokeStyle = ringGrd;
      g.beginPath(); g.arc(0, 0, r * 1.15, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = rgba(cViolet, dark ? 0.42 : 0.28);
      g.lineWidth = 1.0;
      g.globalAlpha = 0.35;
      g.beginPath(); g.arc(0, 0, r * 1.55, 0, Math.PI * 2); g.stroke();
      g.restore();

      // 4. 白青中子星基底核心
      const coreR = Math.max(4, r * 0.09);
      const core = g.createRadialGradient(mid, mid, 0, mid, mid, coreR);
      core.addColorStop(0, rgba(cWhite, 1));
      core.addColorStop(0.35, rgba(cCyan, dark ? 0.85 : 0.60));
      core.addColorStop(1, rgba(cCyan, 0));
      g.fillStyle = core;
      g.beginPath(); g.arc(mid, mid, coreR, 0, Math.PI * 2); g.fill();
    }

    function buildPulsarBundle(r, size, dpr) {
      const dark = state.dark;
      const cViolet = dark ? ANCHORS.deep.dark : ANCHORS.deep.light;
      const cCyan = dark ? ANCHORS.deep.dark2 : ANCHORS.deep.light2;
      const cWhite = '#F0FDFF';
      const mid = size / 2;

      const body = makeLayer(size, dpr);
      const wind = makeLayer(size, Math.min(dpr, 1)); // 柔和风云本就低频渐变，1× DPR 省 55% 显存
      const jet = makeLayer(size, dpr);
      const coreS = Math.ceil(r * 0.9);
      const core = makeLayer(coreS, dpr);
      if (!body || !wind || !jet || !core) {
        if (body) disposeCanvas(body.c);
        if (wind) disposeCanvas(wind.c);
        if (jet) disposeCanvas(jet.c);
        if (core) disposeCanvas(core.c);
        return null;
      }

      paintPulsarBody(body.g, mid, r, cViolet, cCyan, cWhite, dark);

      // D6. 脉冲星风云（赤道面极淡双色环状星云，逐帧 12s 周期呼吸）
      const wg = wind.g;
      wg.save();
      wg.translate(mid, mid);
      wg.scale(1, 0.34);
      const wGrd = wg.createRadialGradient(0, 0, r * 0.55, 0, 0, r * 1.95);
      wGrd.addColorStop(0.00, rgba(cCyan, 0));
      wGrd.addColorStop(0.38, rgba(cCyan, dark ? 0.20 : 0.11));
      wGrd.addColorStop(0.68, rgba(cViolet, dark ? 0.16 : 0.09));
      wGrd.addColorStop(1.00, rgba(cViolet, 0));
      wg.fillStyle = wGrd;
      wg.beginPath(); wg.arc(0, 0, r * 1.95, 0, Math.PI * 2); wg.fill();
      wg.restore();

      // 喷流独立成层：外层狭长锥柔雾（核心 2px → 端点 14px）+ 核心激波细线
      const jetLen = r * 2.55;
      const g = jet.g;
      const jetGrad = (alphaMul) => {
        const grd = g.createLinearGradient(mid, mid - jetLen, mid, mid + jetLen);
        grd.addColorStop(0.00, rgba(cCyan, 0));
        grd.addColorStop(0.32, rgba(cCyan, (dark ? 0.36 : 0.22) * alphaMul));
        grd.addColorStop(0.50, rgba(cWhite, (dark ? 0.96 : 0.78) * alphaMul));
        grd.addColorStop(0.68, rgba(cCyan, (dark ? 0.36 : 0.22) * alphaMul));
        grd.addColorStop(1.00, rgba(cCyan, 0));
        return grd;
      };
      g.save();
      g.filter = 'blur(7px)';
      g.fillStyle = jetGrad(0.55);
      g.beginPath();
      g.moveTo(mid - 1, mid);
      g.lineTo(mid - 7, mid - jetLen);
      g.lineTo(mid + 7, mid - jetLen);
      g.lineTo(mid + 1, mid);
      g.lineTo(mid + 7, mid + jetLen);
      g.lineTo(mid - 7, mid + jetLen);
      g.closePath();
      g.fill();
      g.restore();
      g.strokeStyle = jetGrad(1);
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(mid, mid - jetLen);
      g.lineTo(mid, mid + jetLen);
      g.stroke();

      // 心跳核心光斑 sprite
      const ch = coreS / 2;
      const cg = core.g.createRadialGradient(ch, ch, 0, ch, ch, ch);
      cg.addColorStop(0, rgba(cWhite, 1));
      cg.addColorStop(0.18, rgba(cCyan, dark ? 0.75 : 0.50));
      cg.addColorStop(1, rgba(cCyan, 0));
      core.g.fillStyle = cg;
      core.g.fillRect(0, 0, coreS, coreS);

      // 光子拖尾 sprite（竖直：头在上亮、尾在下暗），青、紫两色
      const mkPhoton = (col) => {
        const p = makeLayer(16, dpr);
        if (!p) return null;
        const pg = p.g.createLinearGradient(0, 0, 0, 16);
        pg.addColorStop(0, rgba(cWhite, 1));
        pg.addColorStop(0.25, rgba(col, 0.8));
        pg.addColorStop(1, rgba(col, 0));
        p.g.fillStyle = pg;
        p.g.fillRect(6.5, 0, 3, 16);
        return p.c;
      };
      const phCyan = mkPhoton(cCyan);
      const phViolet = mkPhoton(cViolet);

      const rnd = mulberry32(0x5EED + size);
      const photons = new Float32Array(22 * 3); // [phaseOffset, speedMul, lenMul]
      for (let i = 0; i < 22; i++) {
        const tier = i % 3;
        photons[i * 3] = rnd();
        photons[i * 3 + 1] = [0.75, 1.0, 1.45][tier];
        photons[i * 3 + 2] = [0.7, 1.0, 1.5][tier];
      }

      return {
        key: 'deep:' + size + '@' + dpr + '|' + (dark ? 'd' : 'l'),
        size, r, coreS, jetLen, cCyan,
        layers: { body: body.c, wind: wind.c, jet: jet.c, core: core.c, phCyan, phViolet },
        photons,
      };
    }

    const DEG = Math.PI / 180;
    function drawPulsar(B, px, py, now, dtSec, intensity, appearA, sz) {
      const L = B.layers, s = sz / B.size;
      const tempo = clamp01(((state.thrust || 1) - 1) / 0.85);
      const dark = state.dark, add = dark ? 'lighter' : 'source-over';
      const lightMul = dark ? 1 : 0.6;
      const baseA = clamp01(intensity * appearA);

      // 心跳相位累加（变速不跳相）：空闲 1.4s → 生成中 0.9s
      const period = lerp(1.4, 0.9, tempo);
      state.pulsePhase = ((state.pulsePhase || 0) + dtSec / period) % 1;
      const ph = state.pulsePhase;
      const beat = ph < 0.08 ? ph / 0.08 : Math.exp(-(ph - 0.08) * 6);
      const sweep = state.reduced ? 0 : Math.sin(now / 9000 * Math.PI * 2) * 7 * DEG;

      ctx2d.save();
      ctx2d.translate(px, py);

      // 1. 本体（星云 / 偶极磁力线 / 磁层环 / 核心底）
      ctx2d.rotate(PULSAR_TILT);
      ctx2d.globalAlpha = baseA;
      ctx2d.drawImage(L.body, -sz / 2, -sz / 2, sz, sz);

      // 2. D6 脉冲星风云（12s 周期呼吸 0.50–0.70）
      if (L.wind && state.quality >= 1) {
        const wPulse = 0.60 + 0.10 * Math.sin(now / 12000 * Math.PI * 2);
        ctx2d.globalCompositeOperation = add;
        ctx2d.globalAlpha = clamp01(baseA * wPulse * lightMul);
        ctx2d.drawImage(L.wind, -sz / 2, -sz / 2, sz, sz);
      }

      // 3. 喷流：灯塔扫束 + 心跳增亮 ≤ 18%
      ctx2d.rotate(sweep);
      ctx2d.globalCompositeOperation = add;
      ctx2d.globalAlpha = clamp01(baseA * (0.86 + 0.18 * beat));
      ctx2d.drawImage(L.jet, -sz / 2, -sz / 2, sz, sz);

      // 4. 光子流（22 颗 / Q1 11 颗 / Q0 0 颗，跟随扫束角度）
      const q = state.quality;
      const n = state.reduced ? 0 : (q >= 2 ? 22 : q === 1 ? 11 : 0);
      const jl = B.jetLen * s;
      for (let i = 0; i < n; i++) {
        const o = B.photons[i * 3], sp = B.photons[i * 3 + 1], lm = B.photons[i * 3 + 2];
        const t = (o + now * 0.00042 * sp * (1 + 0.8 * tempo)) % 1;
        const dir = i & 1 ? 1 : -1;
        const len = 7 * lm * s;
        const y = dir * (6 * s + t * jl);
        ctx2d.globalAlpha = clamp01(Math.sin(t * Math.PI) * 0.85 * baseA * lightMul);
        const img = t > 0.6 ? L.phViolet : L.phCyan;
        if (!img) continue;
        if (dir < 0) ctx2d.drawImage(img, -1.5, y, 3, len);
        else {
          ctx2d.save();
          ctx2d.scale(1, -1);
          ctx2d.drawImage(img, -1.5, -y, 3, len);
          ctx2d.restore();
        }
      }
      ctx2d.rotate(-sweep);

      // 5. D3 激波环：赤道面，每次心跳向外扩散一次（alpha ≤ 0.35）
      if (q >= 1 && !state.reduced) {
        const e = easeOutCubic(ph);
        const rr = B.r * s * (0.35 + 2.6 * e);
        ctx2d.globalAlpha = clamp01(0.35 * (1 - ph) * (1 - ph) * baseA * lightMul);
        ctx2d.strokeStyle = B.cCyan;
        ctx2d.lineWidth = 1;
        ctx2d.beginPath();
        ctx2d.ellipse(0, 0, rr, rr * 0.30, 0, 0, Math.PI * 2);
        ctx2d.stroke();
      }

      // 6. 心跳核心：缩放 1→1.18，亮度跟随
      const cs = B.coreS * s * (1 + 0.18 * beat);
      ctx2d.globalAlpha = clamp01(baseA * (0.75 + 0.25 * beat) * (dark ? 1 : 0.72));
      ctx2d.drawImage(L.core, -cs / 2, -cs / 2, cs, cs);

      ctx2d.restore();
      ctx2d.globalAlpha = 1;
      ctx2d.globalCompositeOperation = 'source-over';
    }

    // 精准隐藏宿主会话区自带的底层背景画布，绝不误伤图表/Mermaid/PDF/编辑器等业务 canvas
    // 每个已测量的 canvas 记入 checkedCanvases WeakSet，避免生成期间每 120ms 强制同步布局
    function hideHostBgCanvases() {
      const list = document.querySelectorAll('canvas');
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      for (const c of list) {
        if (c === canvas || c.id === 'voyage-canvas') continue;
        if (c.hasAttribute('data-voyage-bg-hidden')) continue;
        if (state.checkedCanvases.has(c)) continue;
        const cls = typeof c.className === 'string' ? c.className : '';
        const isNamedBg = /(?:^|_|-)canvas\b|backdrop|bgCanvas/i.test(cls);
        let isBehind = false;
        let coversMain = false;
        let measured = false;
        if (typeof getComputedStyle === 'function') {
          try {
            const cs = getComputedStyle(c);
            isBehind = cs.zIndex === '-1' || (cs.pointerEvents === 'none' && (cs.position === 'absolute' || cs.position === 'fixed'));
          } catch (e) { /* noop */ }
        }
        if (typeof c.getBoundingClientRect === 'function') {
          try {
            const r = c.getBoundingClientRect();
            measured = r.width > 0 || r.height > 0;
            coversMain = (r.width === 0 && r.height === 0 && isNamedBg) || (r.width * r.height >= vw * vh * 0.35);
          } catch (e) { /* noop */ }
        }
        if (isNamedBg && (isBehind || coversMain) && !c.getAttribute('aria-label') && !c.getAttribute('role')) {
          c.setAttribute('data-voyage-bg-hidden', '1');
          state.hiddenCanvases.add(c);
        }
        if (measured || isNamedBg) state.checkedCanvases.add(c);
      }
    }

    function restoreHostBgCanvases() {
      for (const c of state.hiddenCanvases) {
        if (c && c.removeAttribute) c.removeAttribute('data-voyage-bg-hidden');
      }
      state.hiddenCanvases.clear();
      for (const c of document.querySelectorAll('canvas[data-voyage-bg-hidden]')) {
        c.removeAttribute('data-voyage-bg-hidden');
      }
    }

    function insertAtBodyFront(node, afterNode) {
      if (document.body.insertBefore) {
        if (afterNode && afterNode.parentElement === document.body) {
          document.body.insertBefore(node, afterNode.nextSibling || null);
          return;
        }
        if (document.body.firstChild) {
          document.body.insertBefore(node, document.body.firstChild);
          return;
        }
      }
      document.body.appendChild(node);
    }

    function ensureDom() {
      markAppRoot();
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.id = 'voyage-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        /* 纯净底层画布：z-index:0，位于 body 背景之上、宿主内容（#root 抬到 z-index:1）之下。
           不再用置顶 + mix-blend-mode —— screen 会让黑洞暗盘挡不住后方星尘，
           multiply 会吃掉浅色白核只剩灰斑。可见性改由「舞台容器透明化」解决。 */
        Object.assign(canvas.style, {
          position: 'fixed', inset: '0', width: '100vw', height: '100vh',
          pointerEvents: 'none', zIndex: '0',
        });
        insertAtBodyFront(canvas, null);
        ctx2d = canvas.getContext('2d');
        resizeCanvas();
      }
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'voyage-overlay';
        overlay.setAttribute('aria-hidden', 'true');
        // 阅读区保护遮罩：紧随 canvas 之后（z-index: 0）、位于宿主内容（z-index: 1）之下，真正生效
        Object.assign(overlay.style, {
          position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '0',
        });
        insertAtBodyFront(overlay, canvas);
      }
      if (!readoutEl) {
        readoutEl = document.createElement('div');
        readoutEl.id = 'voyage-readout';
        readoutEl.setAttribute('role', 'status');
        readoutEl.setAttribute('aria-live', 'polite');
        readoutEl.style.display = state.config.readout ? '' : 'none';

        // 5 段迷你轨道高度刻度点
        readoutScale = document.createElement('span');
        readoutScale.className = 'voyage-scale';
        readoutScale.setAttribute('aria-hidden', 'true');
        readoutDots = [];
        for (let i = 0; i < ANCHOR_ORDER.length; i++) {
          const dot = document.createElement('span');
          dot.className = 'voyage-dot';
          readoutScale.appendChild(dot);
          readoutDots.push(dot);
        }
        readoutEl.appendChild(readoutScale);

        readoutLayerA = document.createElement('span');
        readoutLayerA.className = 'voyage-readout-layer';
        readoutLayerB = document.createElement('span');
        readoutLayerB.className = 'voyage-readout-layer voyage-readout-layer-b';
        readoutEl.appendChild(readoutLayerA);
        readoutEl.appendChild(readoutLayerB);
        /* 点铭牌展开「迷你控制台」（滑块 / 开关 / 帧率 / 重置） */
        readoutEl.addEventListener('click', e => {
          if (e && e.stopPropagation) e.stopPropagation();
          togglePanel();
        });
      }
      hideHostBgCanvases();
    }

    function resizeCanvas() {
      if (!canvas || !ctx2d) return;
      const W = window.innerWidth || 0, H = window.innerHeight || 0;
      if (W < 16 || H < 16) return;                  // Electron 最小化会给出 0×0，直接跳过
      const dpr = Math.min(window.devicePixelRatio || 1, CANVAS_DPR_MAX);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      disposeCanvas(arcLayer); arcLayer = null; arcKey = '';
      disposeCanvas(dustLayer); dustLayer = null; dustKey = '';
      disposeCanvas(flareLayer); flareLayer = null; flareKey = '';
      disposeAllBundles();
      // 跨屏/跨 DPR 迁移时必须重建 sprite，否则沿用旧 DPR 的位图会糊
      if (starSprites && starSprites.c) disposeCanvas(starSprites.c);
      starSprites = null; starSpritesKey = '';
      for (const s of state.stars) s.init = false;
    }

    // 地球弧光条带化预渲染：仅分配底部 H*e + 64px 条带（节省 >75% 显存），离屏做 blur(8px)
    function ensureArcLayer() {
      const P = state.toParams || state.params;
      if (!P || !(P.e > 0)) return null;
      const W = window.innerWidth, H = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
      const bandH = Math.min(H, Math.max(88, Math.ceil(H * P.e + 64)));
      const key = W + 'x' + bandH + '@' + dpr + '|' + (state.dark ? 'd' : 'l') + '|' + P.e.toFixed(3);
      if (arcLayer && key === arcKey) return arcLayer;

      const c = document.createElement('canvas');
      c.width = Math.round(W * dpr);
      c.height = Math.round(bandH * dpr);
      const g = c.getContext && c.getContext('2d');
      if (!g) return null;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);

      const R = 2.2 * W;
      const ax = W / 2;
      const ayLocal = (bandH - H * P.e) + R;
      const stroke = state.dark ? ARC_STROKE.dark : ARC_STROKE.light;
      const glow = state.dark ? ARC_STROKE.darkGlow : ARC_STROKE.lightGlow;

      /* 三阶瑞利散射：厚重深海柔雾 → 电离青主体带 → 冰白晨线。
         只在离屏层做一次高斯模糊，逐帧仅 drawImage，成本与旧版相同。 */
      // 1. 外层厚重散射雾（深海蓝 → 电离青）
      g.save();
      g.filter = 'blur(16px)';
      g.beginPath(); g.arc(ax, ayLocal, R, 0, Math.PI * 2);
      g.lineWidth = P.e >= 0.05 ? 24 : 8;
      g.strokeStyle = rgba(glow, state.dark ? 0.34 : 0.22);
      g.stroke();
      g.restore();

      // 2. 中层大气散射主体带
      g.save();
      g.filter = 'blur(4px)';
      g.beginPath(); g.arc(ax, ayLocal, R, 0, Math.PI * 2);
      g.lineWidth = P.e >= 0.05 ? 4.5 : 2;
      g.strokeStyle = rgba(stroke, state.dark ? 0.85 : 0.55);
      g.stroke();
      g.restore();

      // 3. 冰白晨线（1x 锐利）
      g.beginPath(); g.arc(ax, ayLocal, R, 0, Math.PI * 2);
      g.lineWidth = P.e >= 0.05 ? 1.2 : 0.9;
      g.strokeStyle = rgba(state.dark ? ARC_STROKE.darkCore : ARC_STROKE.lightCore, state.dark ? 0.92 : 0.85);
      g.stroke();

      arcLayer = c;
      arcKey = key;
      arcBandH = bandH;
      return arcLayer;
    }

    // 星辰坠入事件视界瞬间的 X 射线微光环缓冲（固定 6 槽 [dx, dy, t0]，零每帧分配）
    const MAX_INFALL_GLINTS = 6;
    const horizonFlashes = new Float32Array(MAX_INFALL_GLINTS * 3);
    let horizonFlashIdx = 0;
    function pushHorizonGlint(dx, dy, now) {
      const base = horizonFlashIdx * 3;
      horizonFlashes[base] = dx;
      horizonFlashes[base + 1] = dy;
      horizonFlashes[base + 2] = now;
      horizonFlashIdx = (horizonFlashIdx + 1) % MAX_INFALL_GLINTS;
    }

    /* ───────── Max（horizon）卡冈图雅黑洞：弯曲时空井 + 真 3D 旋转螺旋吸积盘 + 蓝白 ISCO 光子环 + 聚束耀斑热斑 ─────────
       设计区分：-22° 宽幅旋转涡盘（2.25r）+ 漆黑奇点（#010104）+ 蓝白临界内环→熔岩橙→深绯红移 + 弯曲时空测地线，
       与 Medium 日全食（正圆对称、珍珠白/香槟金静谧日冕 + 6 芒星芒）和 High 脉冲星（双极扫束）彻底区分。 */
    function buildRingBundle(r, size, dpr) {
      const dark = state.dark;
      const cIsco = dark ? '#E0F2FE' : '#FFF7ED';                      // 极高能蓝白 ISCO 临界内缘
      const cCore = dark ? RING_COLOR.darkCore : RING_COLOR.lightCore; // #FFF6DE
      const cMid  = dark ? '#FF7A1A' : RING_COLOR.lightMid;            // 炽烈熔岩橙
      const cOut  = dark ? '#E11D48' : RING_COLOR.lightOuter;          // 深绯红移尾焰
      const mid = size / 2;

      const back = makeLayer(size, dpr);
      // 显存瘦身：frontDisk 仅需横向窄条带（-68% 显存），photon 仅需 3.2r 小方框（-67% 显存），
      // swirl 带 blur(1.8px) 用 1× DPR（-55% 显存），整体显存砍半且锐度零损失。
      const frontH = Math.max(24, Math.ceil(r * 1.8));
      const frontC = document.createElement('canvas');
      frontC.width = Math.max(1, Math.round(size * dpr));
      frontC.height = Math.max(1, Math.round(frontH * dpr));
      const fg = frontC.getContext && frontC.getContext('2d');
      if (fg) fg.setTransform(dpr, 0, 0, dpr, 0, 0);
      const swirl = makeLayer(size, Math.min(dpr, 1));
      const photonSize = Math.ceil(r * 3.2);
      const photon = makeLayer(photonSize, dpr);
      if (!back || !fg || !swirl || !photon) {
        if (back) disposeCanvas(back.c);
        disposeCanvas(frontC);
        if (swirl) disposeCanvas(swirl.c);
        if (photon) disposeCanvas(photon.c);
        return null;
      }

      // ── 1. back 层：深绯红移晕 + 弯曲时空引力井测地线网格 + 引力透镜上下双拱 ──
      const bg = back.g;
      const halo = bg.createRadialGradient(mid - r * 0.18, mid, r * 0.72, mid, mid, r * 2.60);
      halo.addColorStop(0.00, rgba(cMid, 0));
      halo.addColorStop(0.24, rgba(cMid, dark ? 0.28 : 0.14));
      halo.addColorStop(0.55, rgba(cOut, dark ? 0.15 : 0.06));
      halo.addColorStop(1.00, rgba(cOut, 0));
      bg.fillStyle = halo;
      bg.beginPath(); bg.arc(mid, mid, r * 2.60, 0, Math.PI * 2); bg.fill();

      // H0. 弯曲时空引力井测地线网格（仅深色，极淡 0.08–0.11，逐帧 0 开销）
      if (dark) {
        bg.save();
        bg.translate(mid, mid);
        // 3 圈逐渐向视界收缩的引力等势细环
        for (let k = 0; k < 3; k++) {
          const gr = r * (1.35 + k * 0.48);
          bg.strokeStyle = rgba(k === 0 ? cMid : cOut, 0.10 - k * 0.025);
          bg.lineWidth = 0.75;
          bg.beginPath(); bg.ellipse(0, 0, gr, gr * 0.42, 0, 0, Math.PI * 2); bg.stroke();
        }
        // 12 条向心折弯的时空测地线（弯曲坠向视界）
        bg.lineWidth = 0.7;
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          const x0 = Math.cos(a) * r * 2.55, y0 = Math.sin(a) * r * 1.45;
          const cx1 = Math.cos(a + 0.32) * r * 1.55, cy1 = Math.sin(a + 0.32) * r * 0.95;
          const x1 = Math.cos(a + 0.55) * r * 1.02, y1 = Math.sin(a + 0.55) * r * 1.02;
          const lGrd = bg.createLinearGradient(x0, y0, x1, y1);
          lGrd.addColorStop(0, rgba(cOut, 0));
          lGrd.addColorStop(0.55, rgba(cOut, 0.09));
          lGrd.addColorStop(1, rgba(cMid, 0.14));
          bg.strokeStyle = lGrd;
          bg.beginPath(); bg.moveTo(x0, y0); bg.quadraticCurveTo(cx1, cy1, x1, y1); bg.stroke();
        }
        bg.restore();
      }

      // 引力透镜上下双拱（上主拱明亮清晰，下副像克制微现）
      const archGrd = bg.createLinearGradient(mid - r * 1.25, mid, mid + r * 1.25, mid);
      archGrd.addColorStop(0.00, rgba(cCore, dark ? 0.98 : 0.75));
      archGrd.addColorStop(0.36, rgba(cMid,  dark ? 0.74 : 0.50));
      archGrd.addColorStop(1.00, rgba(cOut,  dark ? 0.28 : 0.18));

      bg.save();
      bg.filter = 'blur(5px)';
      bg.strokeStyle = archGrd;
      bg.lineWidth = 5.5;
      bg.beginPath(); bg.arc(mid, mid, r * 1.06, Math.PI * 1.02, Math.PI * 1.98); bg.stroke();
      bg.lineWidth = 3.2;
      bg.globalAlpha = 0.58;
      bg.beginPath(); bg.arc(mid, mid, r * 1.04, Math.PI * 0.06, Math.PI * 0.94); bg.stroke();
      bg.restore();

      bg.strokeStyle = archGrd;
      bg.lineWidth = 1.75;
      bg.beginPath(); bg.arc(mid, mid, r * 1.02, Math.PI * 1.02, Math.PI * 1.98); bg.stroke();
      bg.strokeStyle = rgba(cMid, dark ? 0.40 : 0.22);
      bg.lineWidth = 1.1;
      bg.beginPath(); bg.arc(mid, mid, r * 1.03, Math.PI * 0.08, Math.PI * 0.92); bg.stroke();

      // ── 2. frontDisk 层：宽幅三层不对称多普勒前景吸积盘（窄条带 size × frontH，横向延展至 2.25r） ──
      const frontMidY = frontH / 2;
      const drawDiskBand = (radiusScale, width, alphaMul, blurPx) => {
        const rad = r * radiusScale;
        fg.save();
        if (blurPx > 0) fg.filter = 'blur(' + blurPx + 'px)';
        fg.translate(mid, frontMidY);
        fg.scale(1, 0.23);
        const grd = fg.createLinearGradient(-rad * 1.12, 0, rad * 1.12, 0);
        grd.addColorStop(0.00, rgba(cOut,  0));
        grd.addColorStop(0.12, rgba(cMid,  (dark ? 0.58 : 0.36) * alphaMul));
        grd.addColorStop(0.26, rgba(cCore, (dark ? 1.00 : 0.80) * alphaMul));
        grd.addColorStop(0.50, rgba(cMid,  (dark ? 0.74 : 0.50) * alphaMul));
        grd.addColorStop(0.78, rgba(cOut,  (dark ? 0.44 : 0.24) * alphaMul));
        grd.addColorStop(1.00, rgba(cOut,  0));
        fg.strokeStyle = grd;
        fg.lineWidth = width;
        fg.lineCap = 'round';
        fg.beginPath(); fg.arc(0, 0, rad, -0.20, Math.PI + 0.20); fg.stroke();
        fg.restore();
      };
      drawDiskBand(2.25, 18,  0.42, 7);   // 外层深绯红移等离子柔雾盘
      drawDiskBand(1.74, 8.0, 0.82, 2);   // 中层炽橙主吸积盘
      drawDiskBand(1.30, 2.5, 1.00, 0);   // 内层白热高速流丝

      // ── 3. swirl 层：正圆对数螺旋等离子涡纹（绘制时压扁成椭圆并绕心自转，呈现真实流体卷入） ──
      const sg = swirl.g;
      sg.save();
      sg.translate(mid, mid);
      const sRnd = mulberry32(0x5A1B + size);
      sg.filter = 'blur(1.8px)';
      for (let arm = 0; arm < 14; arm++) {
        const startAng = (arm / 14) * Math.PI * 2 + sRnd() * 0.3;
        const rStart = r * (1.12 + sRnd() * 0.25);
        const rEnd = r * (1.85 + sRnd() * 0.48);
        const spanAng = 1.1 + sRnd() * 1.1;
        const col = arm % 3 === 0 ? cCore : (arm % 3 === 1 ? cMid : cOut);
        sg.strokeStyle = rgba(col, dark ? (0.16 + sRnd() * 0.22) : (0.10 + sRnd() * 0.12));
        sg.lineWidth = 1.2 + sRnd() * 2.4;
        sg.beginPath();
        const steps = 14;
        for (let st = 0; st <= steps; st++) {
          const u = st / steps;
          const a = startAng + u * spanAng;
          const rad = lerp(rStart, rEnd, u);
          const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
          if (st === 0) sg.moveTo(px, py); else sg.lineTo(px, py);
        }
        sg.stroke();
      }
      sg.restore();

      // ── 4. photon 层：极高能蓝白 ISCO 临界内光子环 + 左侧多普勒聚束亮斑（紧凑 3.2r 方框） ──
      const pg = photon.g;
      const pMid = photonSize / 2;
      const iscoGrd = pg.createLinearGradient(pMid - r, pMid, pMid + r, pMid);
      iscoGrd.addColorStop(0.00, rgba(cIsco, dark ? 0.96 : 0.72));
      iscoGrd.addColorStop(0.28, rgba(cCore, dark ? 0.85 : 0.62));
      iscoGrd.addColorStop(0.60, rgba(cMid,  dark ? 0.48 : 0.30));
      iscoGrd.addColorStop(1.00, rgba(cOut,  dark ? 0.16 : 0.10));
      pg.strokeStyle = iscoGrd;
      pg.lineWidth = 1.35;
      pg.beginPath(); pg.arc(pMid, pMid, r * 0.962, 0, Math.PI * 2); pg.stroke();
      const hotSpot = pg.createRadialGradient(pMid - r * 0.97, pMid, 0, pMid - r * 0.97, pMid, r * 0.48);
      hotSpot.addColorStop(0.00, rgba(cIsco, dark ? 0.92 : 0.58));
      hotSpot.addColorStop(0.24, rgba(cCore, dark ? 0.68 : 0.38));
      hotSpot.addColorStop(0.55, rgba(cMid,  dark ? 0.26 : 0.14));
      hotSpot.addColorStop(1.00, rgba(cMid,  0));
      pg.fillStyle = hotSpot;
      pg.beginPath(); pg.arc(pMid - r * 0.97, pMid, r * 0.48, 0, Math.PI * 2); pg.fill();

      // ── 5. 预渲染等离子拖尾 sprite（20×6）+ 耀斑热斑 sprite（28×12） ──
      const mkStreak = (headCol, tailCol) => {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(20 * dpr));
        c.height = Math.max(1, Math.round(6 * dpr));
        const g2 = c.getContext && c.getContext('2d');
        if (!g2) { disposeCanvas(c); return null; }
        g2.setTransform(dpr, 0, 0, dpr, 0, 0);
        const grd = g2.createLinearGradient(0, 3, 20, 3);
        grd.addColorStop(0.00, rgba(tailCol, 0));
        grd.addColorStop(0.65, rgba(tailCol, 0.72));
        grd.addColorStop(1.00, rgba(headCol, 1));
        g2.fillStyle = grd;
        g2.beginPath(); g2.ellipse(10, 3, 9.5, 1.35, 0, 0, Math.PI * 2); g2.fill();
        return c;
      };
      const streakHot = mkStreak(cIsco, cMid);
      const streakRed = mkStreak(cMid, cOut);

      // 内轨高速聚束耀斑热斑 sprite（28×12，拖长椭圆形强光团）
      let knotC = document.createElement('canvas');
      knotC.width = Math.max(1, Math.round(28 * dpr));
      knotC.height = Math.max(1, Math.round(12 * dpr));
      const kg = knotC.getContext && knotC.getContext('2d');
      if (kg) {
        kg.setTransform(dpr, 0, 0, dpr, 0, 0);
        kg.save();
        kg.translate(14, 6);
        kg.scale(2.2, 0.9);
        const kGrd = kg.createRadialGradient(0, 0, 0, 0, 0, 6);
        kGrd.addColorStop(0.00, rgba(cIsco, 1));
        kGrd.addColorStop(0.28, rgba(cCore, 0.88));
        kGrd.addColorStop(0.62, rgba(cMid, 0.42));
        kGrd.addColorStop(1.00, rgba(cOut, 0));
        kg.fillStyle = kGrd;
        kg.beginPath(); kg.arc(0, 0, 6, 0, Math.PI * 2); kg.fill();
        kg.restore();
      } else {
        disposeCanvas(knotC);
        knotC = null;
      }

      // ── 6. 28 颗拖尾粒子（22 颗前景开普勒吸积流 + 6 颗上引力拱掠过微粒） ──
      const rnd = mulberry32(0xB1AC + size);
      const particles = new Float32Array(28 * 4); // [orbitMul, speed, phase0, isArch]
      for (let i = 0; i < 28; i++) {
        const isArch = i >= 22 ? 1 : 0;
        const lane = i % 6;
        particles[i * 4]     = isArch ? (1.02 + rnd() * 0.08) : (1.16 + lane * 0.18 + rnd() * 0.08);
        particles[i * 4 + 1] = isArch ? (0.85 + rnd() * 0.35) : (1.55 - lane * 0.16);
        particles[i * 4 + 2] = rnd() * Math.PI * 2;
        particles[i * 4 + 3] = isArch;
      }

      return {
        key: 'horizon:' + size + '@' + dpr + '|' + (dark ? 'd' : 'l'),
        size, r, frontH, photonSize, cIsco, cCore, cMid, cOut,
        layers: { back: back.c, frontDisk: frontC, swirl: swirl.c, photon: photon.c, streakHot, streakRed, knot: knotC },
        particles,
      };
    }

    function drawBlackHole(B, cx, cy, now, dtSec, intensity, appearA, sz) {
      const L = B.layers, s = sz / B.size;
      const tempo = clamp01(((state.thrust || 1) - 1) / 0.85);
      const dark = state.dark, add = dark ? 'lighter' : 'source-over';
      const baseA = clamp01(intensity * appearA);
      const rr = B.r * s;
      const q = state.quality;
      const phase = state.flowPhase || 0;
      const rot = state.reduced ? HOLE_TILT : (HOLE_TILT + Math.sin(now / 9000) * 0.045);

      ctx2d.save();
      ctx2d.translate(cx, cy);
      ctx2d.rotate(rot);

      // 1. 底层：红移晕 + 弯曲时空测地线引力井 + 引力透镜上下双拱
      const bodyOp = (0.88 + 0.08 * Math.sin(2 * Math.PI * (now / 1000) / RING_PERIOD_S)) * baseA;
      ctx2d.globalAlpha = clamp01(bodyOp);
      ctx2d.drawImage(L.back, -sz / 2, -sz / 2, sz, sz);

      // 2. 真 3D 后半圈旋转螺旋吸积涡盘（位于黑洞奇点背后，被视界真实遮挡）
      const swirlAng = state.reduced ? 0 : (phase * 0.42);
      if (q >= 2 && L.swirl) {
        ctx2d.save();
        ctx2d.beginPath();
        ctx2d.rect(-sz / 2, -sz / 2, sz, sz / 2);
        ctx2d.clip();
        ctx2d.scale(1, 0.23);
        ctx2d.rotate(swirlAng);
        ctx2d.globalCompositeOperation = add;
        ctx2d.globalAlpha = clamp01(baseA * (dark ? 0.55 : 0.35));
        ctx2d.drawImage(L.swirl, -sz / 2, -sz / 2, sz, sz);
        ctx2d.restore();
      }

      // 3. 绝对漆黑事件视界奇点（实心遮挡后半盘与背景星尘）
      ctx2d.globalCompositeOperation = 'source-over';
      ctx2d.globalAlpha = clamp01(appearA);
      ctx2d.fillStyle = dark ? '#010104' : '#ECE5DC';
      ctx2d.beginPath();
      ctx2d.arc(0, 0, rr * 0.95, 0, Math.PI * 2);
      ctx2d.fill();

      // 4. 蓝白 ISCO 临界光子环 + 左侧多普勒迎面亮斑微闪烁（紧凑 photonSize 方框）
      const shimmer = 0.82 + 0.18 * Math.sin(now * (0.0048 + 0.0032 * tempo));
      const pSz = B.photonSize * s;
      ctx2d.globalCompositeOperation = add;
      ctx2d.globalAlpha = clamp01(baseA * shimmer * (dark ? 1 : 0.65));
      ctx2d.drawImage(L.photon, -pSz / 2, -pSz / 2, pSz, pSz);

      // 5. 宽幅前景吸积盘（窄条带 sz × fH）+ 真 3D 前半圈旋转螺旋涡盘（横跨黑洞前方）
      const fH = B.frontH * s;
      ctx2d.globalCompositeOperation = 'source-over';
      ctx2d.globalAlpha = clamp01(bodyOp);
      ctx2d.drawImage(L.frontDisk, -sz / 2, -fH / 2, sz, fH);

      if (q >= 1 && L.swirl) {
        ctx2d.save();
        ctx2d.beginPath();
        ctx2d.rect(-sz / 2, -rr * 0.04, sz, sz / 2 + rr * 0.04);
        ctx2d.clip();
        ctx2d.scale(1, 0.23);
        ctx2d.rotate(swirlAng);
        ctx2d.globalCompositeOperation = add;
        ctx2d.globalAlpha = clamp01(baseA * (dark ? 0.78 : 0.45));
        ctx2d.drawImage(L.swirl, -sz / 2, -sz / 2, sz, sz);
        ctx2d.restore();
      }

      // 6. 内轨 3 团多普勒聚束耀斑热斑（高速狂飙：左侧迎面爆亮、右侧红移暗淡）
      const nKnots = state.reduced ? 0 : (q >= 2 ? 3 : q === 1 ? 2 : 0);
      if (nKnots && L.knot) {
        ctx2d.globalCompositeOperation = add;
        for (let k = 0; k < nKnots; k++) {
          const kr = rr * (1.18 + k * 0.11);
          const kAng = (phase * (2.35 - k * 0.28) + k * 2.094) % (Math.PI * 2);
          if (Math.sin(kAng) < -0.10) continue; // 绕到视界后方隐没
          const kx = Math.cos(kAng) * kr;
          const ky = Math.sin(kAng) * kr * 0.23;
          const kvx = -Math.sin(kAng) * kr;
          const kvy = Math.cos(kAng) * kr * 0.23;
          const beaming = clamp01(0.62 - (kx / (rr * 1.9)));
          const vis = Math.sin(clamp01((Math.sin(kAng) + 0.10) / 1.10) * Math.PI);
          const ka = (0.18 + 0.82 * beaming * beaming) * vis * baseA * (dark ? 1 : 0.55);
          if (ka < 0.03) continue;
          const kw = (18 + 16 * beaming) * s, kh = (6.5 + 4.5 * beaming) * s;
          ctx2d.save();
          ctx2d.translate(kx, ky);
          ctx2d.rotate(Math.atan2(kvy, kvx));
          ctx2d.globalAlpha = clamp01(ka);
          ctx2d.drawImage(L.knot, -kw / 2, -kh / 2, kw, kh);
          ctx2d.restore();
        }
      }

      // 7. 28 颗开普勒拖尾流粒 + 上引力拱掠过微粒
      const n = state.reduced ? 0 : (q >= 2 ? 28 : q === 1 ? 14 : 0);
      const P = B.particles;
      ctx2d.globalCompositeOperation = add;
      for (let i = 0; i < n; i++) {
        const oMul = P[i * 4], spd = P[i * 4 + 1], p0 = P[i * 4 + 2], isArch = P[i * 4 + 3];
        const ang = (phase * spd + p0) % (Math.PI * 2);
        let x, y, vx, vy, vis;
        if (isArch) {
          if (Math.sin(ang) > -0.08) continue;
          const ar = rr * oMul;
          x = Math.cos(ang) * ar; y = Math.sin(ang) * ar;
          vx = -Math.sin(ang); vy = Math.cos(ang);
          vis = Math.sin(clamp01(-Math.sin(ang)) * Math.PI * 0.5) * 0.72;
        } else {
          if (Math.sin(ang) < -0.15) continue;
          const dr = rr * oMul;
          x = Math.cos(ang) * dr; y = Math.sin(ang) * dr * 0.23;
          vx = -Math.sin(ang) * dr; vy = Math.cos(ang) * dr * 0.23;
          vis = Math.sin(clamp01((Math.sin(ang) + 0.15) / 1.15) * Math.PI);
        }
        const doppler = clamp01(0.55 - (x / (rr * 2.4)));
        const a = (0.28 + 0.68 * doppler) * vis * baseA * (dark ? 1 : 0.6);
        if (a < 0.02) continue;
        const img = doppler > 0.52 ? L.streakHot : L.streakRed;
        if (!img) continue;
        const w = (10 + 9 * doppler) * s, h = (2.6 + 1.2 * doppler) * s;
        ctx2d.save();
        ctx2d.translate(x, y);
        ctx2d.rotate(Math.atan2(vy, vx));
        ctx2d.globalAlpha = clamp01(a);
        ctx2d.drawImage(img, -w * 0.65, -h / 2, w, h);
        ctx2d.restore();
      }

      // 8. H5 相对论引力波微涟漪（仅 AI 生成中 + 深色 + quality≥1，alpha ≤ 0.22）
      if (dark && q >= 1 && !state.reduced && tempo > 0.15) {
        state.gravPhase = ((state.gravPhase || 0) + dtSec / 2.4) % 1;
        const gp = state.gravPhase, ge = easeOutCubic(gp);
        const gr = rr * (1.0 + 1.55 * ge);
        ctx2d.globalAlpha = clamp01(0.22 * (1 - gp) * (1 - gp) * tempo * baseA);
        ctx2d.strokeStyle = B.cOut;
        ctx2d.lineWidth = 1.1;
        ctx2d.beginPath(); ctx2d.arc(0, 0, gr, 0, Math.PI * 2); ctx2d.stroke();
      }

      ctx2d.restore();

      // 9. 星辰坠落事件视界瞬间的 X 射线微闪（世界坐标，280ms 极速衰减）
      if (dark && q >= 1 && !state.reduced) {
        ctx2d.save();
        ctx2d.globalCompositeOperation = 'lighter';
        for (let i = 0; i < MAX_INFALL_GLINTS; i++) {
          const base = i * 3;
          const t0 = horizonFlashes[base + 2];
          if (!t0) continue;
          const u = (now - t0) / 280;
          if (u >= 1 || u < 0) { horizonFlashes[base + 2] = 0; continue; }
          const gx = cx + horizonFlashes[base];
          const gy = cy + horizonFlashes[base + 1];
          const ga = (1 - u) * (1 - u) * 0.72 * baseA;
          const gr = 1.8 + 4.5 * u;
          ctx2d.globalAlpha = clamp01(ga);
          ctx2d.fillStyle = B.cCore;
          ctx2d.beginPath(); ctx2d.arc(gx, gy, 1.4 * (1 - u * 0.5), 0, Math.PI * 2); ctx2d.fill();
          ctx2d.strokeStyle = B.cMid;
          ctx2d.lineWidth = 0.85;
          ctx2d.beginPath(); ctx2d.arc(gx, gy, gr, 0, Math.PI * 2); ctx2d.stroke();
        }
        ctx2d.restore();
      }

      ctx2d.globalAlpha = 1;
      ctx2d.globalCompositeOperation = 'source-over';
    }

    function drawSignatureCue(P, W, H, now, intensity) {
      const anchor = P.anchor || state.anchorKeys[state.gearIndex] || 'leo';
      const dark = state.dark;
      if (anchor === 'moon') {
        // 02 月球轨道：左下角克制的冷银月面边缘弧线剪影
        const R = Math.min(W, H) * 0.52;
        const mx = W * 0.08;
        const my = H + R * 0.82;
        const col = dark ? MOON_COLOR.dark : MOON_COLOR.light;
        ctx2d.save();
        ctx2d.globalAlpha = clamp01((dark ? 0.22 : 0.16) * intensity);
        ctx2d.beginPath();
        ctx2d.arc(mx, my, R, -Math.PI * 0.65, -Math.PI * 0.12);
        ctx2d.lineWidth = 1.6;
        ctx2d.strokeStyle = col;
        ctx2d.stroke();
        ctx2d.restore();
      } else if (anchor === 'sun') {
        /* 03 太阳轨道：右上角水平变形镜头炫光（预渲染离屏条带，每帧仅 1 次 drawImage） */
        const fLayer = ensureSunFlareLayer(W);
        if (fLayer) {
          const fx = W * 0.86, fy = H * 0.10;
          const span = W * 0.36;
          const pulse = 0.84 + 0.16 * Math.sin(now / 2200);
          ctx2d.globalAlpha = clamp01(pulse * intensity);
          ctx2d.drawImage(fLayer, fx - span, fy - 2, flareW, 4);
          ctx2d.globalAlpha = 1;
        }
      }
    }

    // 模块级复用对象，消除每帧闭包与对象分配
    const appear = { a: 1, sz: 0 };
    function calcAppearInto(now, out) {
      out.sz = featureSize;
      if (state.reduced || !state.featureAppearT0) { out.a = 1; return out; }
      const e = easeOutCubic(clamp01((now - state.featureAppearT0) / FEATURE_APPEAR_MS));
      out.a = e;
      out.sz = featureSize * (0.93 + 0.07 * e);
      return out;
    }

    function renderFrame(now) {
      if (!ctx2d) return;
      const W = window.innerWidth, H = window.innerHeight;
      if (!(W >= 16) || !(H >= 16)) return;          // 最小化/极窄窗口直接跳过本帧
      ctx2d.clearRect(0, 0, W, H);
      const P = state.params || steadyParams();
      const dark = state.dark;
      const intensity = state.config.intensity * (dark ? 1 : state.config.lightStrength);
      if (intensity <= 0.001) return;

      const dtSec = state.lastFrame ? Math.min((now - state.lastFrame) / 1000, 0.1) : 0.016;

      /* 引擎推进：生成中把巡航节流推到 1.85×（平滑阻尼，收尾自然回落到 1.0）。
         tempo 直接由 thrust 推导，同步驱动脉冲星心跳/光子、黑洞光子环/引力涟漪与吸积流粒。 */
      const targetThrust = state.generating ? 1.85 : 1.0;
      state.thrust = lerp(state.thrust || 1, targetThrust, Math.min(1, dtSec * 2.5));
      const thrust = state.thrust;
      state.flowPhase = (state.flowPhase + dtSec * 0.55 * thrust) % (Math.PI * 2000);

      /* 极轻 3D 舷窗视差：鼠标归一化位移 → 指数平滑（按 dt 归一化，60fps/30fps 手感一致） */
      let parX = 0, parY = 0;
      if (state.config.parallax && !state.reduced) {
        const pk = Math.min(1, dtSec * 4.8);
        state.pmx = lerp(state.pmx, state.mx, pk);
        state.pmy = lerp(state.pmy, state.my, pk);
        parX = state.pmx; parY = state.pmy;
      }

      const isHorizon = !!P.ring;
      const cx = W * (isHorizon ? HOLE_X : 0.56);
      const cy = H * (isHorizon ? HOLE_Y : 0.42);
      const ringR = Math.min(W, H) * 0.115;

      // 检测运动模式切换：平滑复位星星坐标，避免从 converge/stretch 切回 twinkle 卡在原位
      if (state.lastMotion && state.lastMotion !== P.motion) {
        state.rehomeT0 = now;
        for (const s of state.stars) {
          s.rx = s.init ? s.px : s.x * W;
          s.ry = s.init ? s.py : s.y * H;
        }
      }
      state.lastMotion = P.motion;
      const rehomeU = state.rehomeT0 ? clamp01((now - state.rehomeT0) / REHOME_MS) : 1;
      if (rehomeU >= 1) state.rehomeT0 = 0;

      // 跃迁（Warp）过渡系数：650ms 内先拉长再回落
      let warpAmt = 0;
      if (state.warpT0 && state.config.warp && !state.reduced) {
        const wu = (now - state.warpT0) / WARP_MS;
        if (wu >= 1) { state.warpT0 = 0; state.warpDir = 0; }
        else warpAmt = Math.sin(Math.PI * clamp01(wu));
      }

      // 0. 远景星尘（预渲染静态离屏层：每帧仅 1 次 drawImage）
      const dustScale = (P.motion === 'stretch' && !state.reduced)
        ? 1 + 0.018 * Math.sin(now / 4000)
        : 1;
      const dLayer = ensureDustLayer(W, H);
      if (dLayer) {
        ctx2d.save();
        ctx2d.globalAlpha = clamp01(intensity);
        if (dustScale !== 1) {
          ctx2d.translate(cx + parX * 1.5, cy + parY * 1.5);
          ctx2d.scale(dustScale, dustScale);
          ctx2d.drawImage(dLayer, -cx, -cy, W, H);
        } else {
          ctx2d.drawImage(dLayer, parX * 1.5, parY * 1.5, W, H);
        }
        ctx2d.restore();
        ctx2d.globalAlpha = 1;
      }

      // 1. 档位标志天体特征（月球弧线 / 太阳变形镜头光晕）
      drawSignatureCue(P, W, H, now, intensity);

      // 2. 地球弧光：离屏条带层 + globalAlpha
      const arcOp = P.arc * (dark ? 1 : 0.78) * intensity;
      if (P.e > 0 && arcOp > 0.001) {
        const layer = ensureArcLayer();
        if (layer) {
          ctx2d.globalAlpha = clamp01(arcOp);
          ctx2d.drawImage(layer, parX * 3.5, H - arcBandH + parY * 3.5, W, arcBandH);
          ctx2d.globalAlpha = 1;
        }
      }

      /* 3. 档位标志天体：Medium 轻量日全食 / High 量子脉冲星 / Max 卡冈图雅黑洞。
         全部走双 bundle 缓存（getBundle 刷新 featureSize 与 featureAppearT0），
         之后调用 calcAppearInto 拿最新包络，粒子与天体同步 0→1 淡入。 */
      const artPX = W * HOLE_X, artPY = H * HOLE_Y;
      const artAnchor = P.anchor || '';
      if (artAnchor === 'sun') {
        const spec = bundleSpecFor('sun');
        const B = spec && getBundle(spec.key, spec.build);
        if (B) {
          calcAppearInto(now, appear);
          drawEclipse(B, artPX + parX * 3.5, artPY + parY * 3.5, now, intensity, appear.a, appear.sz);
        }
      } else if (artAnchor === 'deep') {
        const spec = bundleSpecFor('deep');
        const B = spec && getBundle(spec.key, spec.build);
        if (B) {
          calcAppearInto(now, appear);
          drawPulsar(B, artPX + parX * 3.5, artPY + parY * 3.5, now, dtSec, intensity, appear.a, appear.sz);
        }
      } else if (P.ring) {
        const spec = bundleSpecFor('horizon');
        const B = spec && getBundle(spec.key, spec.build);
        if (B) {
          calcAppearInto(now, appear);
          drawBlackHole(B, cx + parX * 3.5, cy + parY * 3.5, now, dtSec, intensity, appear.a, appear.sz);
        }
      }

      // 4. 近景星点（sprite 绘制 + 画质阶梯 + 四种运动 + D7 多普勒星轨 + H4 潮汐红移吸入 + 跃迁光尾）
      const sprites = ensureStarSprites();
      const starMul = state.quality >= 2 ? 1 : 0.6;
      const nShow = sprites ? Math.min(Math.round(P.stars * starMul), STAR_CAP) : 0;
      const dt = state.lastFrame ? Math.min((now - state.lastFrame) / 1000, 0.1) : 0;
      const streakColor = dark ? '#C8D8F5' : '#6A7FA2';
      const dopplerStreakColor = dark ? '#A5B4FC' : '#6366F1';

      for (let i = 0; i < STAR_CAP; i++) {
        const s = state.stars[i];
        const target = i < nShow ? 1 : 0;
        const k = Math.min(1, dt / 0.55);
        state.starAlpha[i] = clamp01(state.starAlpha[i] + (target - state.starAlpha[i]) * k);
        const vis = state.starAlpha[i];
        if (vis <= 0.01) continue;

        if (!s.init) { s.px = s.x * W; s.py = s.y * H; s.init = true; }
        if (rehomeU < 1) {
          const ease = easeOutCubic(rehomeU);
          s.px = lerp(s.rx, s.x * W, ease);
          s.py = lerp(s.ry, s.y * H, ease);
        }

        let op = s.base * P.bright * vis * intensity * (dark ? 1 : 0.72);
        let drawX = s.px, drawY = s.py;

        if (P.motion === 'twinkle') {
          op *= 0.68 + 0.32 * Math.sin(2 * Math.PI * (now / 1000) / s.period + s.phase);
        } else if (P.motion === 'parallax') {
          s.px += P.speed * thrust * (0.5 + s.depth) * dt;
          if (s.px > W) s.px -= W;
          drawX = s.px;
        } else if (P.motion === 'stretch') {
          let dx = s.px - cx, dy = s.py - cy;
          const d = Math.hypot(dx, dy) || 1;
          const maxR = Math.hypot(W, H) * 0.5;
          const distRatio = clamp01(d / maxR);
          dx /= d; dy /= d;
          const v = P.speed * thrust * (0.25 + 1.15 * distRatio) * (0.5 + s.depth);
          s.px += dx * v * dt;
          s.py += dy * v * dt;
          if (s.px < 0 || s.px > W || s.py < 0 || s.py > H) {
            const r0 = (0.04 + 0.08 * s.depth) * Math.min(W, H);
            s.px = cx + dx * r0; s.py = cy + dy * r0;
          }
          drawX = s.px; drawY = s.py;
          const len = (1.2 + (dark ? 22 : 13) * Math.pow(distRatio, 1.6)) * (0.5 + 0.5 * s.depth);
          const xm = drawX + dx * (len * 0.55), ym = drawY + dy * (len * 0.55);
          const x2 = drawX + dx * len, y2 = drawY + dy * len;
          ctx2d.lineWidth = dark ? 0.95 : 0.75;
          ctx2d.strokeStyle = streakColor;
          ctx2d.globalAlpha = clamp01(op * 0.28);
          ctx2d.beginPath(); ctx2d.moveTo(drawX, drawY); ctx2d.lineTo(xm, ym); ctx2d.stroke();
          // D7. 星轨多普勒蓝移：外缘高角速度星轨切冷靛色，不用渐变零开销
          ctx2d.strokeStyle = distRatio > 0.6 ? dopplerStreakColor : streakColor;
          ctx2d.globalAlpha = clamp01(op * (0.35 + 0.55 * distRatio));
          ctx2d.beginPath(); ctx2d.moveTo(xm, ym); ctx2d.lineTo(x2, y2); ctx2d.stroke();
          ctx2d.globalAlpha = 1;
          continue;
        } else if (P.motion === 'converge') {
          let dx = cx - s.px, dy = cy - s.py;
          let d = Math.hypot(dx, dy) || 1;
          const ux = dx / d, uy = dy / d;
          s.px += ux * P.speed * thrust * dt;
          s.py += uy * P.speed * thrust * dt;
          s.px += -uy * P.speed * thrust * 0.32 * dt;
          s.py += ux * P.speed * thrust * 0.32 * dt;
          d = Math.hypot(cx - s.px, cy - s.py);
          if (d <= ringR * 1.25) {
            if (dark && state.quality >= 1 && !state.reduced) pushHorizonGlint(s.px - cx, s.py - cy, now);
            const ang = (i * 137.5) * Math.PI / 180;
            const r0 = 0.58 * Math.min(W, H);
            s.px = cx + Math.cos(ang) * r0; s.py = cy + Math.sin(ang) * r0;
            d = r0;
          }
          // 靠近事件视界时的引力透镜切向偏折 + H4 潮汐红移吸入短尾迹
          const bendZone = ringR * 2.2;
          if (d < bendZone && d > ringR * 1.05) {
            const bend = Math.min(14, (ringR * 0.14) / Math.max(0.15, (d - ringR) / ringR));
            drawX = s.px + (-uy) * bend;
            drawY = s.py + ux * bend;
            if (dark && state.quality >= 1 && !state.reduced && d > ringR * 1.25) {
              const pull = clamp01(1 - (d - ringR * 1.25) / (ringR * 0.95));
              const tLen = 4 + 6 * pull;
              const pDistT = 7 * (0.35 + 0.65 * s.depth);
              const sx = drawX + parX * pDistT, sy = drawY + parY * pDistT;
              ctx2d.strokeStyle = pull > 0.45 ? '#FF8B3D' : '#FFF4D6';
              ctx2d.lineWidth = 0.9;
              ctx2d.globalAlpha = clamp01(op * (0.45 + 0.45 * pull));
              ctx2d.beginPath();
              ctx2d.moveTo(sx, sy);
              ctx2d.lineTo(sx - (ux * 0.72 - uy * 0.68) * tLen, sy - (uy * 0.72 + ux * 0.68) * tLen);
              ctx2d.stroke();
            }
          } else {
            drawX = s.px; drawY = s.py;
          }
          if (d < ringR * 1.6) op *= clamp01((d - ringR * 1.25) / (ringR * 0.35));
        }

        // 换档跃迁光尾（Warp Streak）
        if (warpAmt > 0.04) {
          let wx = drawX - cx, wy = drawY - cy;
          const wd = Math.hypot(wx, wy) || 1;
          wx /= wd; wy /= wd;
          const wLen = (10 + 14 * s.depth) * warpAmt * state.warpDir;
          ctx2d.strokeStyle = streakColor;
          ctx2d.lineWidth = 1;
          ctx2d.globalAlpha = clamp01(op * 0.65 * warpAmt);
          ctx2d.beginPath();
          ctx2d.moveTo(drawX, drawY);
          ctx2d.lineTo(drawX - wx * wLen, drawY - wy * wLen);
          ctx2d.stroke();
        }

        const sp = sprites.cells[s.tintIdx][s.sizeTier];
        ctx2d.globalAlpha = clamp01(op);
        const pDist = 7 * (0.35 + 0.65 * s.depth);
        ctx2d.drawImage(
          sprites.c, sp.sx, sp.sy, sp.sdim, sp.sdim,
          drawX + parX * pDist - sp.dim / 2, drawY + parY * pDist - sp.dim / 2, sp.dim, sp.dim,
        );
      }
      ctx2d.globalAlpha = 1;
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
    function frameLoop(now) {
      if (!state.on || state.reduced || state.config.fps === 0) { state.raf = 0; return; }
      state.raf = requestAnimationFrame(frameLoop);

      const dv = state.lastRaf ? now - state.lastRaf : 0;
      state.lastRaf = now;
      if (dv > 2 && dv < 50) state.vsyncMs = state.vsyncMs ? state.vsyncMs * 0.95 + dv * 0.05 : dv;
      const vs = state.vsyncMs || 16.67;

      const targetFps = effFps() || TARGET_FPS;
      const div = Math.max(1, Math.round((1000 / targetFps) / vs));
      state.frameDiv = div;
      state.rafTick = ((state.rafTick || 0) + 1) % div;
      if (state.rafTick !== 0) return;

      updateLerpParams(now);
      if ((window.innerWidth || 0) < 16 || (window.innerHeight || 0) < 16) { state.lastFrame = now; return; }

      const t0 = perfNow();
      try {
        renderFrame(now);
        state.renderErrors = 0;
      } catch (err) {
        state.renderErrors = (state.renderErrors || 0) + 1;
        if (state.renderErrors >= 5) {
          stopLoop();
          warnOnce('渲染连续异常，已自动停帧: ' + ((err && err.message) || err));
        }
      }
      trackFrameCost(perfNow() - t0, dv);
      state.lastFrame = now;
    }

    function renderStatic() {
      state.params = steadyParams();
      state.lastFrame = 0;
      state.warpT0 = 0;
      state.rehomeT0 = 0;
      const nShow = Math.min(state.params.stars, STAR_CAP);
      state.starAlpha = state.stars.map((_, i) => (i < nShow ? 1 : 0));
      renderFrame(perfNow());
    }

    function startLoop() {
      stopLoop();
      if (!state.on) return;
      if (state.reduced || state.config.fps === 0) { renderStatic(); return; }
      if (typeof document !== 'undefined' && document.hidden) return;
      state.lastRaf = 0;
      state.rafTick = 0;
      state.lastFrame = 0;
      resetPerf();
      state.raf = requestAnimationFrame(frameLoop);
    }
    function stopLoop() {
      if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; }
      state.lastFrame = 0;
    }

    /* ══════════ 四、样式（CSS 大气层 + 舷窗玻璃 + 强调色渗透 + 信号竖线）══════════ */
    /* 宿主若启用严格 CSP（style-src 无 unsafe-inline），<style> 会被静默丢弃：
       插件看起来「装了但一点效果都没有」。注入后立刻验一次变量是否生效。 */
    function verifyStylesApplied() {
      if (typeof getComputedStyle !== 'function') return;
      try {
        const probe = getComputedStyle(document.body).getPropertyValue('--voyage-bg');
        if (!probe || !probe.trim()) {
          warnOnce('样式表未生效（可能被 CSP style-src 拦截），皮肤可能只有画布没有配色');
        }
      } catch (e) { /* noop */ }
    }

    function buildStyles() {
      if (styleEl) styleEl.remove();
      styleEl = document.createElement('style');
      styleEl.id = 'voyage-styles';
      styleEl.dataset.plugin = '@local/voyage-theme';
      styleEl.dataset.pluginCss = '@local/voyage-theme/styles';
      const T = `${state.reduced ? REDUCED_COLOR_MS : 400}ms ease-out`;
      const BG_MS = state.reduced ? REDUCED_COLOR_MS : 600;
      const ENTRY = state.reduced ? REDUCED_ENTRY_MS : ENTRY_MS;

      styleEl.textContent = `
/* ═══ 远航：变量与五档色温大气层（零画布显存）═══ */
html body[data-voyage-root]{--voyage-bg:${DARK_BG.leo};--voyage-atm:none}
html body[data-voyage-root][data-voyage="0"]{--voyage-accent-dark:${ANCHORS.leo.dark};--voyage-accent2-dark:${ANCHORS.leo.dark2};--voyage-accent-light:${ANCHORS.leo.light};--voyage-accent2-light:${ANCHORS.leo.light2}}
html body[data-voyage-root][data-voyage="1"]{--voyage-accent-dark:${ANCHORS.moon.dark};--voyage-accent2-dark:${ANCHORS.moon.dark2};--voyage-accent-light:${ANCHORS.moon.light};--voyage-accent2-light:${ANCHORS.moon.light2}}
html body[data-voyage-root][data-voyage="2"]{--voyage-accent-dark:${ANCHORS.sun.dark};--voyage-accent2-dark:${ANCHORS.sun.dark2};--voyage-accent-light:${ANCHORS.sun.light};--voyage-accent2-light:${ANCHORS.sun.light2}}
html body[data-voyage-root][data-voyage="3"]{--voyage-accent-dark:${ANCHORS.deep.dark};--voyage-accent2-dark:${ANCHORS.deep.dark2};--voyage-accent-light:${ANCHORS.deep.light};--voyage-accent2-light:${ANCHORS.deep.light2}}
html body[data-voyage-root][data-voyage="4"]{--voyage-accent-dark:${ANCHORS.horizon.dark};--voyage-accent2-dark:${ANCHORS.horizon.dark2};--voyage-accent-light:${ANCHORS.horizon.light};--voyage-accent2-light:${ANCHORS.horizon.light2}}

html body[data-voyage-root][data-ds-dark-theme]{
  --voyage-accent:var(--voyage-accent-dark);
  --voyage-accent-2:var(--voyage-accent2-dark);
  --voyage-grad:linear-gradient(135deg,var(--voyage-accent),var(--voyage-accent-2));
  --voyage-glass:color-mix(in srgb,var(--voyage-bg) 68%,rgba(14,20,32,0.72));
  /* 侧栏单层通透深空玻璃：星云与弧光清晰透出，不再是内外套两层叠出的 92% 死黑块 */
  --voyage-sidebar-glass:linear-gradient(180deg,
    color-mix(in srgb,var(--voyage-bg) 56%,color-mix(in srgb,var(--voyage-accent) 6%,transparent)) 0%,
    color-mix(in srgb,var(--voyage-bg) 44%,transparent) 55%,
    color-mix(in srgb,var(--voyage-bg) 52%,color-mix(in srgb,var(--voyage-accent-2) 7%,transparent)) 100%);
  --voyage-glass-card:color-mix(in srgb,var(--voyage-bg) 74%,rgba(18,24,38,0.78));
  --voyage-glass-strong:color-mix(in srgb,var(--voyage-bg) 92%,rgba(16,20,30,0.94));
}
html body[data-voyage-root]:not([data-ds-dark-theme]){
  --voyage-accent:var(--voyage-accent-light);
  --voyage-accent-2:var(--voyage-accent2-light);
  --voyage-grad:linear-gradient(135deg,var(--voyage-accent),var(--voyage-accent-2));
  --voyage-sidebar-glass:linear-gradient(180deg,rgba(248,252,255,0.62) 0%,rgba(242,248,255,0.48) 100%);
  --voyage-glass:rgba(248,250,254,0.72);
  --voyage-glass-card:rgba(255,255,255,0.80);
  --voyage-glass-strong:rgba(252,253,255,0.95);
}
html body[data-voyage-root]{
  --voyage-accent-dim:color-mix(in srgb,var(--voyage-accent) 42%,transparent);
  --voyage-accent-faint:color-mix(in srgb,var(--voyage-accent) 13%,transparent);
  --voyage-accent-soft:color-mix(in srgb,var(--voyage-accent) 22%,transparent);
}

/* 深色五档专属底色 + CSS 大气渐变 */
html body[data-voyage-root][data-ds-dark-theme][data-voyage="0"]{
  --voyage-bg:${DARK_BG.leo};
  --voyage-atm:
    radial-gradient(ellipse 110% 48% at 50% 108%,rgba(0,229,255,0.34) 0%,rgba(56,189,248,0.18) 42%,transparent 76%),
    radial-gradient(ellipse 46% 36% at 10% 12%,rgba(56,189,248,0.14) 0%,transparent 70%);
}
html body[data-voyage-root][data-ds-dark-theme][data-voyage="1"]{
  --voyage-bg:${DARK_BG.moon};
  --voyage-atm:
    radial-gradient(ellipse 75% 52% at 14% 102%,rgba(165,243,252,0.22) 0%,rgba(96,165,250,0.10) 48%,transparent 78%),
    radial-gradient(ellipse 50% 40% at 88% 14%,rgba(96,165,250,0.12) 0%,transparent 72%);
}
html body[data-voyage-root][data-ds-dark-theme][data-voyage="2"]{
  --voyage-bg:${DARK_BG.sun};
  --voyage-atm:
    radial-gradient(ellipse 68% 58% at 88% 8%,rgba(251,191,36,0.24) 0%,rgba(251,113,133,0.10) 42%,transparent 74%),
    radial-gradient(ellipse 55% 42% at 8% 92%,rgba(251,113,133,0.12) 0%,transparent 72%);
}
html body[data-voyage-root][data-ds-dark-theme][data-voyage="3"]{
  --voyage-bg:${DARK_BG.deep};
  /* 左上离子青星云透过侧栏玻璃 + 右下量子紫星云，中央保持深邃留白 */
  --voyage-atm:
    radial-gradient(ellipse 56% 52% at 12% 24%,rgba(34,211,238,0.18) 0%,rgba(124,58,237,0.10) 48%,transparent 78%),
    radial-gradient(ellipse 64% 56% at 86% 84%,rgba(167,139,250,0.24) 0%,rgba(76,29,149,0.12) 48%,transparent 78%);
}
html body[data-voyage-root][data-ds-dark-theme][data-voyage="4"]{
  --voyage-bg:${DARK_BG.horizon};
  --voyage-atm:
    radial-gradient(circle at 78% 30%,rgba(255,158,61,0.20) 0%,rgba(244,63,94,0.08) 28%,transparent 58%),
    radial-gradient(ellipse 42% 48% at 6% 78%,rgba(244,63,94,0.11) 0%,transparent 72%);
}

/* 浅色五档：高空晨昏 / 平流层 */
html body[data-voyage-root]:not([data-ds-dark-theme])[data-voyage="0"]{
  --voyage-bg:${LIGHT_BG.leo};
  --voyage-atm:linear-gradient(180deg,#F7FAFE 0%,#E9F1FC 62%,#D4E4F8 100%);
}
html body[data-voyage-root]:not([data-ds-dark-theme])[data-voyage="1"]{
  --voyage-bg:${LIGHT_BG.moon};
  --voyage-atm:linear-gradient(180deg,#F7F8FB 0%,#ECEFF5 64%,#DFE6F0 100%);
}
html body[data-voyage-root]:not([data-ds-dark-theme])[data-voyage="2"]{
  --voyage-bg:${LIGHT_BG.sun};
  --voyage-atm:radial-gradient(ellipse 70% 58% at 88% 10%,rgba(240,198,128,0.30) 0%,transparent 68%),linear-gradient(180deg,#F9F8F5 0%,#EFF1F5 100%);
}
html body[data-voyage-root]:not([data-ds-dark-theme])[data-voyage="3"]{
  --voyage-bg:${LIGHT_BG.deep};
  --voyage-atm:linear-gradient(180deg,#F6F5FB 0%,#ECEAF7 60%,#DFDBF0 100%);
}
html body[data-voyage-root]:not([data-ds-dark-theme])[data-voyage="4"]{
  --voyage-bg:${LIGHT_BG.horizon};
  --voyage-atm:radial-gradient(circle at 72% 26%,rgba(218,162,92,0.18) 0%,transparent 52%),linear-gradient(180deg,#F9F7F3 0%,#F0E9DE 100%);
}

/* ═══ 层叠与宿主底色接管 ═══ */
html body[data-voyage-root]{
  background-color:var(--voyage-bg)!important;
  background-image:var(--voyage-atm)!important;
  background-attachment:fixed!important;
  transition:background-color ${BG_MS}ms ease-out;
  caret-color:var(--voyage-accent);
  --dsw-alias-bg-base:transparent;
  --dsw-alias-link:var(--voyage-accent);
  --dsw-alias-state-business-primary:var(--voyage-accent);
  --dsw-alias-bg-document-selection:var(--voyage-accent-faint);
  --dsw-focus-ring-color:var(--voyage-accent);
  --dsh-scrollbar-thumb:var(--voyage-accent-dim);
  --dsh-scrollbar-thumb-hover:var(--voyage-accent);
}
html body[data-voyage-root] > :is(#root,#app,[data-voyage-app]){position:relative;z-index:1}

/* 会话舞台穿透：宿主在激活对话里会铺一层不透明底（实机为 #151517），
   只把「大面积的框架/舞台」抠透，侧栏、卡片、菜单保持原样。 */
html body[data-voyage-root] :is(
  [class*="_frame"],[class*="_centerCol"],[class*="_mainPanel"],
  [class*="_scrollBody"],[data-phase],[data-voyage-stage-clear]
){background-color:transparent!important;background-image:none!important}

/* 仅隐藏运行时识别出的宿主底层背景画布，绝不误伤业务图表/PDF/绘图 canvas */
html body[data-voyage-root] canvas[data-voyage-bg-hidden]{display:none!important}

/* ═══ 阅读区文字保护遮罩（位于画布之上、内容之下）═══ */
html body[data-voyage-root][data-ds-dark-theme] #voyage-overlay{
  background:radial-gradient(ellipse 52% 62% at 56% 46%,color-mix(in srgb,var(--voyage-bg) 58%,transparent) 0%,transparent 74%);
}
html body[data-voyage-root]:not([data-ds-dark-theme]) #voyage-overlay{
  background:radial-gradient(ellipse 54% 62% at 56% 46%,rgba(255,255,255,0.50) 0%,transparent 76%);
}

/* ═══ 舷窗玻璃（半透明 + 模糊，让星空透过侧栏与输入舱可见）═══ */
/* 侧栏：只有最外层画一层通透舰桥玻璃；blur 降到 10px 且去掉 saturate，减轻每帧 GPU 合成负担 */
html body[data-voyage-root][data-voyage-glass] :is([class*="_sidebarCol"],aside){
  position:relative;
  background:var(--voyage-sidebar-glass)!important;
  backdrop-filter:blur(10px);
  -webkit-backdrop-filter:blur(10px);
  border-right:1px solid color-mix(in srgb,var(--voyage-accent) 18%,transparent)!important;
  box-shadow:inset -1px 0 24px -18px var(--voyage-accent);
  transition:border-color ${T},box-shadow ${T},background ${T};
}
html body[data-voyage-root][data-voyage-glass] :is(
  [class*="_sidebarCol"] [class*="_quietBars"],
  [class*="_sidebarCol"] [class*="_root"],
  [class*="_sidebarCol"] [class*="_scrollRegion"],
  [class*="_sidebarCol"] [class*="_scrollArea"],
  [class*="_sidebarCol"] [class*="_listArea"]
){
  background:transparent!important;
  backdrop-filter:none!important;
  -webkit-backdrop-filter:none!important;
}
/* 侧栏右缘能量光丝（两头渐隐、中段泛双色光谱） */
html body[data-voyage-root][data-voyage-glass] [class*="_sidebarCol"]::after{
  content:"";position:absolute;top:8%;bottom:8%;right:-1px;width:1px;pointer-events:none;z-index:5;
  background:linear-gradient(180deg,
    transparent 0%,
    color-mix(in srgb,var(--voyage-accent) 55%,transparent) 32%,
    color-mix(in srgb,var(--voyage-accent-2) 65%,transparent) 65%,
    transparent 100%);
  opacity:0.85;
}
/* 「+ 新会话」升级为全息舱门按钮 */
html body[data-voyage-root] [class*="_sidebarCol"] :is(button[class*="_new"],button[class*="_create"],button[aria-label*="新会话"],button[aria-label*="New"]){
  background:linear-gradient(135deg,
    color-mix(in srgb,var(--voyage-accent) 18%,transparent),
    color-mix(in srgb,var(--voyage-accent-2) 10%,transparent))!important;
  border:1px solid color-mix(in srgb,var(--voyage-accent) 38%,transparent)!important;
  box-shadow:inset 0 1px 0 0 color-mix(in srgb,var(--voyage-accent-2) 28%,transparent),
             0 4px 16px -8px var(--voyage-accent-dim);
  transition:all 240ms ease;
}
html body[data-voyage-root] [class*="_sidebarCol"] :is(button[class*="_new"],button[class*="_create"],button[aria-label*="新会话"],button[aria-label*="New"]):hover{
  border-color:var(--voyage-accent)!important;
  box-shadow:inset 0 1px 0 0 color-mix(in srgb,var(--voyage-accent-2) 45%,transparent),
             0 0 18px -4px var(--voyage-accent-dim);
}
/* 侧栏列表项悬停扫描微光 */
html body[data-voyage-root] [class*="_sidebarCol"] :is([role="treeitem"],[class*="_sessionRow"],[class*="_navItem"]):hover{
  background:color-mix(in srgb,var(--voyage-accent) 9%,transparent)!important;
}
/* 普通卡片只保留半透明底色与微光边框，不挂 backdrop-filter（避免消息流大量重模糊拖垮合成帧率） */
html body[data-voyage-root][data-voyage-glass] [class*="_card"]{
  background:var(--voyage-glass-card)!important;
  border-color:var(--voyage-accent-dim)!important;
  box-shadow:inset 0 0 0 1px var(--voyage-accent-faint),0 10px 30px -14px var(--voyage-accent-dim);
  transition:border-color ${T},box-shadow ${T},background ${T};
}
/* 毛玻璃仅保留给输入舱本身（通过 _composerCard / :has(textarea) / 运行时几何标记 data-voyage-composer 精准命中） */
html body[data-voyage-root][data-voyage-glass] :is([class*="_composerCard"],[class*="_card"]:has(textarea),[data-voyage-composer]){
  position:relative;
  background:var(--voyage-glass-card)!important;
  backdrop-filter:blur(12px);
  -webkit-backdrop-filter:blur(12px);
  border-color:var(--voyage-accent-dim)!important;
  box-shadow:inset 0 0 0 1px var(--voyage-accent-faint),0 10px 30px -14px var(--voyage-accent-dim);
  transition:border-color ${T},box-shadow ${T},background ${T};
}
/* 输入框聚焦：边框亮起 + 极柔的双色外光，让「准备打字」这件事有明确的呼吸反馈 */
html body[data-voyage-root][data-voyage-glass] :is([class*="_composerCard"],[class*="_card"]:has(textarea),[data-voyage-composer]):focus-within{
  border-color:var(--voyage-accent)!important;
  box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--voyage-accent-2) 28%,transparent),
             0 10px 32px -12px var(--voyage-accent-dim);
}
/* 生成中输入舱底边 1px 双色推进器流光（纯 CSS background-position，零 JS 开销） */
html body[data-voyage-root][data-voyage-generating] :is([class*="_composerCard"],[class*="_card"]:has(textarea),[data-voyage-composer])::after{
  content:"";position:absolute;left:12px;right:12px;bottom:0;height:1.5px;border-radius:1px;pointer-events:none;
  background:linear-gradient(90deg,transparent 0%,var(--voyage-accent) 28%,var(--voyage-accent-2) 52%,var(--voyage-accent) 76%,transparent 100%);
  background-size:200% 100%;
  animation:voyage-beam 1.8s linear infinite;
  opacity:0.9;
}
@keyframes voyage-beam{
  0%{background-position:150% 0}
  100%{background-position:-50% 0}
}
/* 弹层 / 菜单 / 对话框高不透明度兜底（无 backdrop-filter，省去大面积弹窗重模糊） */
html body[data-voyage-root] :is([role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[data-radix-popper-content-wrapper] > *){
  background:var(--voyage-glass-strong)!important;
  border-color:var(--voyage-accent-faint);
}

/* ═══ 强调色渗透（仅状态与行动点，不染正文）═══ */
html body[data-voyage-root] :is(button[type="submit"],[class*="_sendBtn"],[class*="_sendButton"],button[aria-label*="发送"],button[aria-label*="Send"]):not(:disabled){
  background-color:var(--voyage-accent)!important;
  border-color:var(--voyage-accent)!important;
  transition:background-color ${T},box-shadow 220ms ease;
}
html body[data-voyage-root] :is(button[type="submit"],[class*="_sendBtn"],[class*="_sendButton"],button[aria-label*="发送"],button[aria-label*="Send"]):not(:disabled):hover{
  box-shadow:0 0 0 3px var(--voyage-accent-soft),0 4px 16px -4px var(--voyage-accent-dim);
}
html body[data-voyage-root][data-voyage-generating] :is(button[type="submit"],[class*="_sendBtn"],[class*="_sendButton"]){
  animation:voyage-thruster 2.4s ease-in-out infinite;
}
@keyframes voyage-thruster{
  0%,100%{box-shadow:0 0 0 0 var(--voyage-accent-dim)}
  50%{box-shadow:0 0 0 5px var(--voyage-accent-faint)}
}
/* 选中会话左侧 2px 轨道指示条 */
html body[data-voyage-root] :is([class*="_sessionRow"][class*="_selected"],[role="treeitem"][aria-selected="true"]){
  background:var(--voyage-accent-faint)!important;
  box-shadow:inset 2px 0 0 0 var(--voyage-accent);
  transition:background ${T},box-shadow ${T};
}
/* 激活 Tab 与代码/引用块细边线 */
html body[data-voyage-root] [role="tab"][aria-selected="true"]{
  color:var(--voyage-accent)!important;
  border-bottom-color:var(--voyage-accent)!important;
}
html body[data-voyage-root] :is(pre,blockquote){
  border-left:2px solid var(--voyage-accent-dim);
}

/* ═══ 用户气泡 ═══ */
html body[data-voyage-root] [data-message-bubble]{
  background:var(--voyage-accent-faint)!important;
  border:1px solid var(--voyage-accent-dim)!important;
  box-shadow:inset 0 1px 0 0 color-mix(in srgb,var(--voyage-accent) 20%,transparent);
  transition:background ${T},border-color ${T};
}

/* ═══ AI 消息块：左侧 1px 渐变竖线 + 生成中信号脉冲 ═══ */
html body[data-voyage-root] [data-chat-flow-key]:not([data-chat-group-key]):not([data-chat-flow-kind="user"]):not([data-chat-flow-kind="steering"]):not([data-chat-flow-kind="turn-trigger"]){
  position:relative;padding-left:14px;
}
html body[data-voyage-root] [data-chat-flow-key]:not([data-chat-group-key]):not([data-chat-flow-kind="user"]):not([data-chat-flow-kind="steering"]):not([data-chat-flow-kind="turn-trigger"])::before{
  content:"";position:absolute;left:0;top:2px;bottom:2px;width:1.5px;border-radius:1px;
  background:linear-gradient(180deg,var(--voyage-accent-2) 0%,var(--voyage-accent) 35%,transparent 100%);
  box-shadow:0 0 8px -1px var(--voyage-accent-dim);
  opacity:var(--voyage-line,0.34);
  transition:opacity 400ms ease-out;
}
html body[data-voyage-root][data-voyage-generating] [data-chat-flow-key]:not([data-chat-group-key]):not([data-chat-flow-kind="user"]):not([data-chat-flow-kind="steering"]):not([data-chat-flow-kind="turn-trigger"])::before{
  background:linear-gradient(180deg,transparent 0%,var(--voyage-accent) 42%,#FFFFFF 50%,var(--voyage-accent) 58%,transparent 100%);
  background-size:100% 240%;
  animation:voyage-signal 2.4s ease-in-out infinite;
}
@keyframes voyage-signal{
  0%{background-position:0% 100%;opacity:calc(var(--voyage-line,0.34)*0.65)}
  50%{opacity:var(--voyage-line,0.34)}
  100%{background-position:0% -100%;opacity:calc(var(--voyage-line,0.34)*0.65)}
}
html body[data-voyage-root]:not([data-voyage-generating]) [data-chat-flow-key]::before{transition:opacity 300ms ease-out}

/* ═══ 正文 HUD 精致联动（表格线 / 行内 code 芯片 / 顶部氛围光带，绝不干扰可读性）═══ */
/* 行内 code：去掉粗糙灰底，改带极细轨道冷光边线的科幻微芯片 */
html body[data-voyage-root] :not(pre) > code{
  background:color-mix(in srgb,var(--voyage-accent) 11%,color-mix(in srgb,var(--voyage-bg) 78%,transparent))!important;
  border:1px solid color-mix(in srgb,var(--voyage-accent) 24%,transparent)!important;
  border-radius:5px;
  padding:1px 5px;
  transition:border-color ${T},background ${T};
}
/* 表格细线与表头：融入轨道色温 */
html body[data-voyage-root] table :is(tr,th,td){
  border-color:color-mix(in srgb,var(--voyage-accent) 18%,transparent)!important;
}
/* 多行代码块：同源深空微透玻璃底 + 1px 轨道微光线，不再是纯灰盒子 */
html body[data-voyage-root] pre{
  background:color-mix(in srgb,var(--voyage-bg) 74%,rgba(8,12,24,0.82))!important;
  border:1px solid color-mix(in srgb,var(--voyage-accent) 22%,transparent);
  border-left:2px solid var(--voyage-accent)!important;
  box-shadow:inset 0 1px 0 0 color-mix(in srgb,var(--voyage-accent-2) 14%,transparent);
}
/* 浅色下代码块必须走浅玻璃，否则会与深色 8,12,24 混出一块脏灰 */
html body[data-voyage-root]:not([data-ds-dark-theme]) pre{
  background:color-mix(in srgb,var(--voyage-bg) 62%,rgba(255,255,255,0.86))!important;
  border-color:color-mix(in srgb,var(--voyage-accent) 26%,transparent);
}
/* 正文二级标题：左侧 3px 双色胶囊徽标，像"星际任务简报"的秩序感 */
html body[data-voyage-root] [data-chat-flow-key] h2{
  padding-left:10px;
  border-left:2.5px solid var(--voyage-accent);
}
/* 顶部 1.5px 全宽舰桥氛围光带（贯穿侧栏与主舞台）；Max 事件视界档中央呈现奇点暗核剪影 */
html body[data-voyage-root]::before{
  content:"";position:fixed;top:0;left:0;right:0;height:1.5px;pointer-events:none;z-index:20;
  background:linear-gradient(90deg,
    transparent 0%,
    var(--voyage-accent) 18%,
    var(--voyage-accent-2) 52%,
    var(--voyage-accent) 82%,
    transparent 100%);
  opacity:0.75;
  transition:opacity 400ms ease;
}
html body[data-voyage-root][data-ds-dark-theme][data-voyage="4"]::before{
  background:linear-gradient(90deg,
    transparent 0%,
    var(--voyage-accent-2) 22%,
    var(--voyage-accent) 46%,
    #FFF6DE 48.8%,
    #010104 49.4%,
    #010104 50.6%,
    #FFF6DE 51.2%,
    var(--voyage-accent) 54%,
    var(--voyage-accent-2) 78%,
    transparent 100%);
  opacity:0.92;
}

/* ═══ 新消息入场（只对新增节点）═══ */
html body[data-voyage-root] .voyage-enter{animation:voyage-enter ${ENTRY}ms cubic-bezier(0.22,1,0.36,1)}
@keyframes voyage-enter{from{opacity:0;transform:translateY(6px);filter:blur(1.5px)}to{opacity:1;transform:translateY(0);filter:blur(0)}}

/* ═══ 读数行（5 段迷你轨道刻度 + 双层滚动数值）═══ */
#voyage-readout{
  /* 右下角有宿主的「回到底部」浮圆按钮，铭牌右移 38px 让位 */
  position:absolute;right:54px;bottom:calc(100% + 8px);
  display:inline-flex;align-items:center;gap:7px;
  white-space:nowrap;width:max-content;
  padding:2px 9px;border-radius:999px;
  /* 铭牌是常驻小件：不挂 backdrop-filter（会单独分配一块 GPU 合成缓冲），
     改用更实的底色即可达到同样观感 */
  background:color-mix(in srgb,var(--voyage-bg) 82%,transparent);
  border:1px solid var(--voyage-accent-faint);
  font-family:${MONO_FONT};font-size:10.5px;line-height:16px;font-variant-numeric:tabular-nums;
  letter-spacing:0.10em;color:var(--voyage-accent);opacity:0.92;
  pointer-events:auto;cursor:pointer;height:16px;z-index:2;
}
/* 迷你控制台：高不透明深空浮层，贴在铭牌正上方 */
#voyage-panel{
  position:fixed;z-index:500;width:220px;box-sizing:border-box;
  padding:11px 12px 10px;border-radius:12px;
  background:var(--voyage-glass-strong);
  border:1px solid var(--voyage-accent-faint);
  box-shadow:0 18px 48px -20px rgba(0,0,0,0.72),inset 0 1px 0 0 color-mix(in srgb,var(--voyage-accent-2) 12%,transparent);
  font-family:${MONO_FONT};font-size:11px;color:var(--voyage-accent);letter-spacing:0.04em;
}
#voyage-panel[hidden]{display:none}
#voyage-panel .vp-title{
  display:flex;align-items:center;gap:6px;
  font-size:10px;letter-spacing:0.18em;text-transform:uppercase;
  opacity:0.66;margin-bottom:9px;
}
#voyage-panel .vp-title::before{
  content:"";width:5px;height:5px;border-radius:50%;
  background:var(--voyage-accent-2);box-shadow:0 0 6px var(--voyage-accent-2);
}
#voyage-panel .vp-row{display:flex;align-items:center;gap:8px;margin-bottom:9px}
#voyage-panel .vp-row span{flex:0 0 auto;opacity:0.7}
#voyage-panel .vp-row b{flex:0 0 34px;text-align:right;font-weight:600}
#voyage-panel input[type=range]{
  flex:1 1 auto;min-width:0;height:14px;appearance:none;background:transparent;cursor:pointer;
}
#voyage-panel input[type=range]::-webkit-slider-runnable-track{
  height:3px;border-radius:2px;
  background:linear-gradient(90deg,var(--voyage-accent),var(--voyage-accent-2));
  opacity:0.65;
}
#voyage-panel input[type=range]::-webkit-slider-thumb{
  appearance:none;width:11px;height:11px;margin-top:-4px;border-radius:50%;
  background:var(--voyage-accent-2);border:1px solid var(--voyage-accent);
  box-shadow:0 0 8px -1px var(--voyage-accent-2);
}
#voyage-panel .vp-toggles,#voyage-panel .vp-foot{display:flex;gap:5px;flex-wrap:wrap}
#voyage-panel .vp-toggles{margin-bottom:8px}
#voyage-panel button{
  flex:1 1 auto;padding:4px 6px;border-radius:6px;cursor:pointer;
  font-family:inherit;font-size:10px;letter-spacing:0.04em;
  color:color-mix(in srgb,var(--voyage-accent) 72%,transparent);
  background:transparent;border:1px solid var(--voyage-accent-faint);
  transition:all 180ms ease;
}
#voyage-panel button:hover{border-color:var(--voyage-accent-dim);color:var(--voyage-accent)}
#voyage-panel button.vp-on{
  color:var(--voyage-bg);
  background:linear-gradient(135deg,var(--voyage-accent),var(--voyage-accent-2));
  border-color:transparent;
}
.voyage-scale{display:inline-flex;align-items:center;gap:3px;flex-shrink:0}
.voyage-dot{
  width:3.5px;height:3.5px;border-radius:50%;
  background:var(--voyage-accent-dim);opacity:0.45;
  transition:transform 200ms ease,background-color 200ms ease,opacity 200ms ease,box-shadow 200ms ease;
}
.voyage-dot:nth-child(1){transition-delay:0ms}
.voyage-dot:nth-child(2){transition-delay:60ms}
.voyage-dot:nth-child(3){transition-delay:120ms}
.voyage-dot:nth-child(4){transition-delay:180ms}
.voyage-dot:nth-child(5){transition-delay:240ms}
.voyage-dot-passed{
  background:color-mix(in srgb,var(--voyage-accent) 68%,transparent);opacity:0.78;
}
.voyage-dot-active{
  background:var(--voyage-accent);opacity:1;transform:scale(1.35);
  box-shadow:0 0 6px var(--voyage-accent-dim);
}
.voyage-readout-layer{position:absolute;right:0;top:0;line-height:16px;display:inline-block}
.voyage-readout-layer-b{position:relative;line-height:16px;display:inline-block}
.voyage-readout-up-in{animation:voyage-up-in ${READOUT_MOVE_MS}ms cubic-bezier(0.22,1,0.36,1)}
.voyage-readout-up-out{animation:voyage-up-out ${READOUT_MOVE_MS}ms cubic-bezier(0.22,1,0.36,1) forwards}
.voyage-readout-down-in{animation:voyage-down-in ${READOUT_MOVE_MS}ms cubic-bezier(0.22,1,0.36,1)}
.voyage-readout-down-out{animation:voyage-down-out ${READOUT_MOVE_MS}ms cubic-bezier(0.22,1,0.36,1) forwards}
.voyage-readout-fade-in{animation:voyage-fade-in ${READOUT_MOVE_MS}ms ease}
.voyage-readout-fade-out{animation:voyage-fade-out ${READOUT_MOVE_MS}ms ease forwards}
@keyframes voyage-up-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
@keyframes voyage-up-out{from{opacity:1;transform:translateY(0)}to{opacity:0;transform:translateY(-6px)}}
@keyframes voyage-down-in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:translateY(0)}}
@keyframes voyage-down-out{from{opacity:1;transform:translateY(0)}to{opacity:0;transform:translateY(6px)}}
@keyframes voyage-fade-in{from{opacity:0}to{opacity:1}}
@keyframes voyage-fade-out{from{opacity:1}to{opacity:0}}

/* ═══ 控件外观 ═══ */
html body[data-voyage-root] [data-voyage-anchor]{position:relative}
html body[data-voyage-root] [data-voyage-anchor]:focus-visible{outline:1px solid var(--voyage-accent);outline-offset:2px}
html body[data-voyage-root] [role=menuitemradio]{transition:color 400ms ease-out}
html body[data-voyage-root] [role=menuitemradio][aria-checked=true]{color:var(--voyage-accent)}
html body[data-voyage-root] [class*=triggerEffort]{color:var(--voyage-accent)}

/* 空输入时的禁用发送按钮也并入当前轨道色系，不再突兀回退原生灰蓝 */
html body[data-voyage-root] :is(button[type="submit"],[class*="_sendBtn"],[class*="_sendButton"],button[aria-label*="发送"],button[aria-label*="Send"]):is(:disabled,[aria-disabled="true"]){
  background-color:color-mix(in srgb,var(--voyage-accent) 22%,transparent)!important;
  border-color:var(--voyage-accent-faint)!important;
  color:var(--voyage-accent-dim)!important;
}

/* ═══ reduced-motion 降级 ═══ */
@media (prefers-reduced-motion:reduce){
  html body[data-voyage-root],
  html body[data-voyage-root] [data-message-bubble],
  html body[data-voyage-root] [role=menuitemradio],
  html body[data-voyage-root] [class*="_card"]{transition:none!important}
  html body[data-voyage-root] [data-chat-flow-key]::before{animation:none!important;transition:none!important}
  html body[data-voyage-root][data-voyage-generating] :is(button[type="submit"],[class*="_sendBtn"],[class*="_sendButton"]){animation:none!important}
  html body[data-voyage-root][data-voyage-generating] :is([class*="_composerCard"],[class*="_card"]:has(textarea),[data-voyage-composer])::after{animation:none!important}
  html body[data-voyage-root] .voyage-enter{animation:voyage-enter-rm ${REDUCED_ENTRY_MS}ms linear}
  @keyframes voyage-enter-rm{from{opacity:0}to{opacity:1}}
  #voyage-readout,#voyage-readout .voyage-readout-layer,.voyage-dot{animation:none!important;transition:none!important}
}
`;
      document.head.appendChild(styleEl);
      verifyStylesApplied();
    }

    /* ══════════ 五、读数行（5 段轨道刻度 + 两层滚动）══════════ */
    /* 去序号、去单位后缀：只剩一句英文轨道名，档位靠左侧 5 颗刻度点表示 */
    function formatReadout(i) {
      const k = state.anchorKeys[i];
      return ANCHOR_LABELS[k] || (ANCHOR_LABELS[ANCHOR_ORDER[i]] || '');
    }

    /* ══════════ 五之二、迷你控制台（点读数铭牌展开）══════════ */
    function syncPanel() {
      if (!panelEl) return;
      const cfg = state.config;
      if (state.panelSlider) state.panelSlider.value = String(Math.round(cfg.intensity * 100));
      if (state.panelVal) state.panelVal.textContent = Math.round(cfg.intensity * 100) + '%';
      const btns = state.panelBtns || {};
      for (const key of Object.keys(btns)) btns[key].classList.toggle('vp-on', cfg[key] !== false);
      const fpsBtns = panelEl.querySelectorAll('[data-fps]');
      for (let i = 0; i < fpsBtns.length; i++) {
        fpsBtns[i].classList.toggle('vp-on', Number(fpsBtns[i].dataset.fps) === Number(cfg.fps));
      }
    }

    function buildPanel() {
      if (panelEl) return panelEl;
      const p = document.createElement('div');
      p.id = 'voyage-panel';
      p.setAttribute('role', 'dialog');
      p.setAttribute('aria-label', '远航控制台');
      p.setAttribute('hidden', '');

      const title = document.createElement('div');
      title.className = 'vp-title';
      title.textContent = '舰桥控制台';
      p.appendChild(title);

      // 背景强度滑块
      const row = document.createElement('label');
      row.className = 'vp-row';
      const lab = document.createElement('span');
      lab.textContent = '背景强度';
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '0'; slider.max = '150'; slider.step = '5';
      const val = document.createElement('b');
      slider.addEventListener('input', () => {
        updateConfig({ intensity: Number(slider.value) / 100 });
        syncPanel();
      });
      row.appendChild(lab); row.appendChild(slider); row.appendChild(val);
      p.appendChild(row);

      // 三个观感开关
      const toggles = document.createElement('div');
      toggles.className = 'vp-toggles';
      const btns = {};
      const TOGGLE_DEFS = [['glass', '舷窗玻璃'], ['warp', '换档跃迁'], ['parallax', '3D 视差']];
      for (const def of TOGGLE_DEFS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.k = def[0];
        b.textContent = def[1];
        b.addEventListener('click', () => {
          updateConfig({ [def[0]]: state.config[def[0]] === false });
          syncPanel();
        });
        btns[def[0]] = b;
        toggles.appendChild(b);
      }
      p.appendChild(toggles);

      // 帧率（流畅 60 / 静态）+ 重置
      const foot = document.createElement('div');
      foot.className = 'vp-foot';
      for (const fps of [60, 0]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.fps = String(fps);
        b.textContent = fps ? '流畅 60' : '静态';
        b.addEventListener('click', () => { updateConfig({ fps }); syncPanel(); });
        foot.appendChild(b);
      }
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.dataset.reset = '1';
      reset.textContent = '重置';
      reset.addEventListener('click', () => { updateConfig(Object.assign({}, DEFAULT_CONFIG)); syncPanel(); });
      foot.appendChild(reset);
      p.appendChild(foot);

      state.panelBtns = btns;
      state.panelSlider = slider;
      state.panelVal = val;
      document.body.appendChild(p);
      panelEl = p;
      syncPanel();
      return p;
    }

    function togglePanel(force) {
      if (!panelEl && force === false) return;
      const p = buildPanel();
      const isOpen = !p.hasAttribute('hidden');
      const next = typeof force === 'boolean' ? force : !isOpen;
      if (!next) { p.setAttribute('hidden', ''); return; }
      /* 宿主已弹模态对话框时不叠上去：面板层级只有 400，按 Esc/点外部的回收
         逻辑会和对话框抢焦点，干脆让位。 */
      try {
        if (document.querySelector('[role="dialog"],[aria-modal="true"]')) return;
      } catch (e) { /* noop */ }
      syncPanel();
      p.removeAttribute('hidden');
      // 贴在铭牌正上方；只在打开时量一次，避免每帧 getBoundingClientRect
      try {
        const r = readoutEl.getBoundingClientRect();
        p.style.right = Math.max(10, (window.innerWidth || 0) - r.right) + 'px';
        p.style.bottom = Math.max(10, (window.innerHeight || 0) - r.top + 8) + 'px';
      } catch (e) { /* noop */ }
    }

    function updateReadoutDots(anchorIdx) {
      for (let i = 0; i < readoutDots.length; i++) {
        const dot = readoutDots[i];
        if (!dot || !dot.classList) continue;
        dot.classList.toggle('voyage-dot-passed', i < anchorIdx);
        dot.classList.toggle('voyage-dot-active', i === anchorIdx);
      }
    }

    function updateReadout() {
      if (!readoutEl) return;
      const prev = state.readoutPrevGear;
      const next = state.gearIndex;
      const anchorKey = state.anchorKeys[next] || ANCHOR_ORDER[next];
      const anchorIdx = ANCHOR_ORDER.indexOf(anchorKey);
      updateReadoutDots(anchorIdx);

      const newText = formatReadout(next);
      if (state.readoutHost) state.readoutHost.setAttribute('data-voyage-readout', newText);

      if (prev === next) {
        readoutLayerA.textContent = '';
        readoutLayerB.textContent = newText;
        return;
      }
      const kPrev = state.anchorKeys[prev], kNext = state.anchorKeys[next];
      const horizon = kPrev === 'horizon' || kNext === 'horizon';
      const oldText = formatReadout(prev);
      readoutLayerA.textContent = oldText;
      readoutLayerB.textContent = newText;
      for (const el of [readoutLayerA, readoutLayerB]) {
        el.classList.remove(
          'voyage-readout-up-in', 'voyage-readout-up-out',
          'voyage-readout-down-in', 'voyage-readout-down-out',
          'voyage-readout-fade-in', 'voyage-readout-fade-out',
        );
      }
      void readoutEl.offsetWidth;
      if (state.reduced || prev < 0) {
        readoutLayerA.textContent = '';
        readoutLayerB.textContent = newText;
      } else if (horizon) {
        readoutLayerA.classList.add('voyage-readout-fade-out');
        readoutLayerB.classList.add('voyage-readout-fade-in');
      } else if (next > prev) {
        readoutLayerA.classList.add('voyage-readout-up-out');
        readoutLayerB.classList.add('voyage-readout-up-in');
      } else {
        readoutLayerA.classList.add('voyage-readout-down-out');
        readoutLayerB.classList.add('voyage-readout-down-in');
      }
      state.readoutPrevGear = next;
      /* 兜底清场：animationend 一旦丢失，A 层会残留成重影；180ms 动画 + 60ms 余量后强制清空 */
      if (state.readoutTimer) clearTimeout(state.readoutTimer);
      state.readoutTimer = setTimeout(() => {
        state.readoutTimer = 0;
        if (!readoutLayerA || !readoutLayerB) return;
        readoutLayerA.textContent = '';
        for (const el of [readoutLayerA, readoutLayerB]) {
          el.classList.remove(
            'voyage-readout-up-in', 'voyage-readout-up-out',
            'voyage-readout-down-in', 'voyage-readout-down-out',
            'voyage-readout-fade-in', 'voyage-readout-fade-out',
          );
        }
      }, READOUT_MOVE_MS + 60);
    }

    function applyGearToDom() {
      const anchorKey = state.anchorKeys[state.gearIndex] || ANCHOR_ORDER[state.gearIndex];
      state.anchorKey = anchorKey;
      document.body.setAttribute('data-voyage', String(ANCHOR_ORDER.indexOf(anchorKey)));
      document.body.style.setProperty('--voyage-line', String(gearLineOpacity()));
      updateReadout();
    }

    /* ══════════ 六、控件读取（effort 菜单/触发器）══════════ */
    function findTrigger() {
      const btns = document.querySelectorAll('button[aria-haspopup=menu]');
      for (const b of btns) {
        const label = b.getAttribute('aria-label') || '';
        if (label.includes('推理等级') || label.includes('reasoning effort') || label.includes('推理強度')) return b;
        if (b.querySelector('[class*=triggerEffort]')) return b;
      }
      return null;
    }

    function effortKeyFromCaption(caption) {
      const t = normText(caption);
      if (!t) return null;
      for (const key of Object.keys(EFFORT_CAPTIONS)) {
        if (EFFORT_CAPTIONS[key].includes(t)) return key;
      }
      for (const key of Object.keys(EFFORT_CAPTIONS)) {
        if (EFFORT_CAPTIONS[key].some(v => v.length > 2 && t.startsWith(v))) return key;
      }
      return null;
    }

    function captionGearIndex(key, count) {
      const step = EFFORT_LADDER.indexOf(key);
      if (step < 0) return -1;
      if (count <= 1) return 0;
      const t = step / (EFFORT_LADDER.length - 1);
      return Math.max(0, Math.min(count - 1, Math.round(t * (count - 1))));
    }

    function readGearFromMenu() {
      const trigger = findTrigger();
      if (!trigger) {
        warnOnce('找不到推理等级控件（button[aria-haspopup=menu] / [class*=triggerEffort]），档位暂不同步');
        return null;
      }
      const capEl = trigger.querySelector('[class*=triggerEffort]');
      const caption = normText(capEl ? capEl.textContent : '');
      for (const menu of document.querySelectorAll('[role=menu]')) {
        const items = [...menu.querySelectorAll('[role=menuitemradio]')];
        if (items.length < 1 || items.length > MAX_GEARS) continue;
        const texts = items.map(el => normText(el.textContent));
        let idx = items.findIndex(el => el.getAttribute('aria-checked') === 'true');
        if (idx < 0 && caption) idx = texts.indexOf(caption);
        if (idx < 0) continue;
        state.menuTexts = texts;
        return { count: items.length, index: idx, caption };
      }
      return null;
    }

    function syncFromControl() {
      /* React 重渲染有可能把我们的子节点摘掉（换会话/重挂输入框）：
         发现脱树就立刻补挂，否则铭牌会「消失到下次切档」。 */
      if (readoutEl && state.readoutHost && !readoutEl.isConnected) {
        state.readoutHost = null;
        const t0 = findTrigger();
        if (t0) mountReadout(t0);
      }
      const menu = readGearFromMenu();
      if (menu) {
        state.effortCountSeen = menu.count;
        setGearCount(menu.count);
        setGear(menu.index, true);
        mountReadout(findTrigger());
        return;
      }
      const trigger = findTrigger();
      if (!trigger) return;
      mountReadout(trigger);
      const capEl = trigger.querySelector('[class*=triggerEffort]');
      // 统一使用 normText，确保与 readGearFromMenu 中存储的 state.menuTexts 格式一致
      const caption = normText(capEl ? capEl.textContent : '');
      if (!caption) return;
      const count = state.effortCountSeen || state.gearCount;
      if (state.menuTexts) {
        const idx = state.menuTexts.indexOf(caption);
        if (idx >= 0) {
          if (idx === state.gearIndex && count === state.gearCount) { state.justClickedGear = 0; return; }
          if (state.justClickedGear && idx !== state.justClickedGear - 1) return;
          state.justClickedGear = 0;
          setGearCount(count);
          setGear(idx, true);
          return;
        }
      }
      const key = effortKeyFromCaption(caption);
      if (!key) { warnOnce('推理等级文案 "' + caption + '" 不在已知档位表里，档位暂不同步'); return; }
      const resolved = key === 'default' ? 'high' : key;
      const idx = captionGearIndex(resolved, count);
      if (idx < 0) return;
      setGearCount(count);
      setGear(idx, true);
    }

    function setGearCount(count) {
      if (!count || count === state.gearCount) return;
      state.gearCount = count;
      state.anchorKeys = buildAnchorsFor(count);
      state.readoutPrevGear = -1;
      state.params = null;
    }

    function setGear(index, animate) {
      if (!state.gearCount) return;
      const prev = state.gearIndex;
      const next = Math.max(0, Math.min(index, state.gearCount - 1));
      state.gearIndex = next;
      if (state.on && animate && prev !== next && !state.reduced && state.config.fps > 0) {
        state.fromParams = state.params ? Object.assign({}, state.params) : paramsAtGear(prev);
        state.toParams = paramsAtGear(next);
        state.paramT0 = perfNow();
        if (state.config.warp) {
          state.warpT0 = state.paramT0;
          state.warpDir = next > prev ? 1 : -1;
        }
        prewarmBundle(state.anchorKeys[next]);
        horizonFlashes.fill(0);
        resetPerf();
      } else if (!state.reduced) {
        state.fromParams = state.toParams = null;
        state.params = steadyParams();
        state.warpT0 = 0;
      }
      if ((state.reduced || state.config.fps === 0) && state.on) renderStatic();
      applyGearToDom();
    }

    /* ══════════ 七、新消息入场标记 ══════════ */
    function markEnterNodes(mutations) {
      if (state.reduced) return;
      for (const m of mutations) {
        if (m.type !== 'childList' || !m.addedNodes) continue;
        for (const node of m.addedNodes) {
          if (node.nodeType !== 1) continue;
          const rows = node.matches && node.matches('[data-chat-flow-key]:not([data-chat-group-key])')
            ? [node]
            : node.querySelectorAll ? [...node.querySelectorAll('[data-chat-flow-key]:not([data-chat-group-key])')] : [];
          for (const row of rows) {
            if (state.seenRows.has(row)) continue;
            state.seenRows.add(row);
            row.classList.add('voyage-enter');
          }
        }
      }
    }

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

    function syncGenerating() {
      const running = !!document.querySelector('[data-chat-running]');
      if (running !== state.generating) {
        const wasRunning = state.generating;
        state.generating = running;
        if (running) document.body.setAttribute('data-voyage-generating', '');
        else document.body.removeAttribute('data-voyage-generating');
        if (wasRunning && !running) resetPerf();
      }
    }

    function mutationsAddCanvas(muts) {
      if (!muts) return false;
      for (let i = 0; i < muts.length; i++) {
        const added = muts[i].addedNodes;
        if (!added) continue;
        for (let j = 0; j < added.length; j++) {
          const n = added[j];
          if (!n || n.nodeType !== 1) continue;
          if (n.tagName === 'CANVAS') return true;
          if (n.getElementsByTagName && n.getElementsByTagName('canvas').length) return true;
        }
      }
      return false;
    }

    function scheduleObserveWork() {
      if (state.observeTimer) return;
      state.observeTimer = setTimeout(() => {
        state.observeTimer = 0;
        if (!state.on) return;
        try {
          syncFromControl();
          if (!canvas || !canvas.isConnected || !overlay || !overlay.isConnected) {
            ensureDom();
            if (state.reduced || state.config.fps === 0) renderStatic();
          } else if (state.canvasDirty) {
            state.canvasDirty = false;
            hideHostBgCanvases();
          }
          syncGenerating();
          if (!state.generating) clearOpaqueStage();
        } catch (err) {
          state.taskErrors = (state.taskErrors || 0) + 1;
          if (state.taskErrors <= 3) warnOnce('同步任务异常已忽略: ' + ((err && err.message) || err));
        }
      }, state.generating ? 250 : OBSERVE_THROTTLE_MS);
    }

    function attachFlowObserver() {
      const flow = document.querySelector('[data-slot="conversation.chat.flow"]');
      if (!flow || flow === state.flowContainer) return;
      state.flowContainer = flow;
      const flowObs = new MutationObserver(safeObserve(mutations => { markEnterNodes(mutations); }));
      flowObs.observe(flow, { childList: true, subtree: true });
      state.observers.push(flowObs);
    }

    function watchDom() {
      // 若能精准挂载到会话流容器，减少无关子树触发；否则回退到 body
      attachFlowObserver();
      const obs = new MutationObserver(safeObserve(mutations => {
        if (!state.flowContainer) {
          attachFlowObserver();
          markEnterNodes(mutations);
        }
        if (!state.canvasDirty && mutationsAddCanvas(mutations)) state.canvasDirty = true;
        scheduleObserveWork();
      }));
      obs.observe(document.body, {
        childList: true, subtree: true, attributes: true,
        attributeFilter: ['data-chat-running', 'aria-label'],
      });
      state.observers.push(obs);

      const themeObs = new MutationObserver(safeObserve(() => {
        const dark = document.body.hasAttribute('data-ds-dark-theme');
        if (dark !== state.dark) {
          state.dark = dark;
          disposeCanvas(arcLayer); arcLayer = null; arcKey = '';
          disposeCanvas(dustLayer); dustLayer = null; dustKey = '';
          disposeCanvas(flareLayer); flareLayer = null; flareKey = '';
          disposeAllBundles();
          if (starSprites && starSprites.c) disposeCanvas(starSprites.c);
          starSprites = null;
          starSpritesKey = '';
          if (state.reduced || state.config.fps === 0) renderStatic();
        }
      }));
      themeObs.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] });
      state.observers.push(themeObs);

      const clickObs = function onCaptureClick(e) {
        const el = e.target && e.target.closest ? e.target.closest('[role=menuitemradio]') : null;
        if (!el) return;
        const menu = el.closest('[role=menu]');
        if (!menu) return;
        const items = [...menu.querySelectorAll('[role=menuitemradio]')];
        if (items.length < 1 || items.length > MAX_GEARS) return;
        const texts = items.map(x => normText(x.textContent));
        state.menuTexts = texts;
        const idx = items.indexOf(el);
        if (idx < 0) return;
        state.effortCountSeen = items.length;
        setGearCount(items.length);
        setGear(idx, true);
        state.justClickedGear = idx + 1;
        mountReadout(findTrigger());
      };
      on(document, 'click', clickObs, true);

      const onEnterEnd = e => {
        const t = e.target;
        if (t && t.classList && t.classList.contains('voyage-enter')) t.classList.remove('voyage-enter');
      };
      on(document.body, 'animationend', onEnterEnd);
      on(document.body, 'animationcancel', onEnterEnd);

      if (!state.mqReduced) state.mqReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
      on(state.mqReduced, 'change', onReducedChange);
      if (!mqForced && window.matchMedia) mqForced = window.matchMedia('(forced-colors: active)');
      if (mqForced) on(mqForced, 'change', onForcedColorsChange);
    }

    /* ── 目标解析：语义/几何优先，宿主哈希类名只作最后回退 ──
       宿主升版改类名时，几何规则仍然成立，最坏结果只是少装饰，不会套错元素。 */
    function rectOf(el) {
      try { return el.getBoundingClientRect(); } catch (e) { return null; }
    }
    function radiusOf(el) {
      if (typeof getComputedStyle !== 'function') return 0;
      try {
        const cs = getComputedStyle(el);
        return parseFloat(cs.borderTopLeftRadius) || 0;
      } catch (e) { return 0; }
    }

    /* 输入舱卡片：从触发按钮 / textarea 往上找「宽 > 360 且圆角 > 10」的外框。
       注意不能拿 [data-chat-flow-key] 当锚——那是消息流，不是输入卡。 */
    function resolveComposerCard(start) {
      const W = window.innerWidth || 1280;
      const node = start || document.querySelector('textarea');
      if (!node) return null;
      let el = node, depth = 0;
      while (el && el !== document.body && depth < 10) {
        const r = rectOf(el);
        if (r && r.width > 360 && r.width < W * 0.98 && radiusOf(el) > 10) return el;
        el = el.parentElement; depth++;
      }
      return null;
    }

    /* 侧栏：从 [role=treeitem] 往上，找到「左贴边 + 高 > 65% 视口 + 宽 200–380」。 */
    function resolveSidebarEl() {
      const H = window.innerHeight || 800;
      let seed = document.querySelector('[role="treeitem"]');
      if (!seed) return null;
      let el = seed, depth = 0;
      while (el && el !== document.body && depth < 12) {
        const r = rectOf(el);
        if (r && r.left < 40 && r.height > H * 0.65 && r.width > 200 && r.width < 380) return el;
        el = el.parentElement; depth++;
      }
      return null;
    }

    /* 滚动舞台：从消息流往上找第一个 overflow-y 为 auto/scroll 的祖先。 */
    function resolveScrollEl() {
      let seed = document.querySelector('[data-chat-flow-key]');
      if (!seed || typeof getComputedStyle !== 'function') return null;
      let el = seed.parentElement, depth = 0;
      while (el && el !== document.body && depth < 10) {
        try {
          const ov = getComputedStyle(el).overflowY;
          if (ov === 'auto' || ov === 'scroll') return el;
        } catch (e) { /* noop */ }
        el = el.parentElement; depth++;
      }
      return null;
    }

    function mountReadout(trigger) {
      if (!trigger || !readoutEl) return;
      /* A2：挂到输入卡片「外框」上（舷窗铭牌式，贴在右上沿外侧），
         彻底离开 textarea 打字区，多行输入也不会被压字。 */
      const resolvedCard = resolveComposerCard(trigger) || (trigger.closest && trigger.closest('[class*="_card"],[class*="_composerCard"]'));
      if (resolvedCard && resolvedCard !== state.composerEl) {
        if (state.composerEl && state.composerEl.removeAttribute) state.composerEl.removeAttribute('data-voyage-composer');
        resolvedCard.setAttribute('data-voyage-composer', '');
        state.composerEl = resolvedCard;
      }
      let card = resolvedCard || trigger.parentElement;
      if (!card) return;
      /* 卡片若自己裁剪溢出（overflow:hidden/clip），贴在它上沿外的铭牌会被切掉 →
         退到不裁剪的父级，保证读数始终可见。 */
      if (typeof getComputedStyle === 'function') {
        try {
          const ov = getComputedStyle(card).overflowY || getComputedStyle(card).overflow;
          if (ov && ov !== 'visible' && card.parentElement) card = card.parentElement;
        } catch (e) { /* noop */ }
      }
      if (state.readoutHost === card && readoutEl.isConnected) return;
      if (state.readoutHost) state.readoutHost.removeAttribute('data-voyage-anchor');
      card.appendChild(readoutEl);
      card.setAttribute('data-voyage-anchor', '');
      state.readoutHost = card;
      state.readoutPrevGear = -1;
      updateReadout();
    }

    /* 单实例保护：同一页面若被重复挂载（效果双跑、两个 profile 同时启用），
       会出现两张画布、两条 rAF、双倍 GPU 开销，且互相抢属性。第二个实例直接退出。 */
    const INSTANCE_KEY = '__voyageThemeOwner';
    const instanceId = 'vy-' + Math.random().toString(36).slice(2, 10);
    function claimInstance() {
      try {
        const owner = window[INSTANCE_KEY];
        if (owner && owner !== instanceId) return false;
        window[INSTANCE_KEY] = instanceId;
        return true;
      } catch (e) { return true; }
    }
    function releaseInstance() {
      try { if (window[INSTANCE_KEY] === instanceId) delete window[INSTANCE_KEY]; } catch (e) { /* noop */ }
    }

    function enable(ctx) {
      if (state.on) return;
      /* body 还没就绪时直接放弃这一轮，等宿主再次触发效果（而不是抛出 TypeError 把 entry 打死） */
      if (!document.body) { warnOnce('body 尚未就绪，本轮初始化跳过'); return; }
      if (!claimInstance()) { warnOnce('检测到皮肤已由另一实例挂载，本次跳过'); return; }
      state.on = true;
      state.focused = true;
      warnedOnce = false;
      // inject:[] 时读 ctx.config 会被宿主拒绝（cannot get property "config" without inject），
      // 整个 entry 因此激活失败、皮肤完全不出现。这里兜底：取不到就用默认配置。
      /* 高对比度模式：整层隐身，连样式表和 canvas 都不建，100% 原生界面。 */
      if (!mqForced && window.matchMedia) mqForced = window.matchMedia('(forced-colors: active)');
      if (mqForced && mqForced.matches) {
        state.on = false;
        warnOnce('系统高对比度模式已开启，远航皮肤不启用');
        if (mqForced && !state.mqForcedBound) { state.mqForcedBound = true; }
        return;
      }
      let cfgIn = null;
      try { cfgIn = ctx ? ctx.config : null; } catch (err) { cfgIn = null; }
      loadConfig(cfgIn);
      state.dark = document.body.hasAttribute('data-ds-dark-theme');
      if (!state.mqReduced) state.mqReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
      state.reduced = !!state.mqReduced.matches;
      ensureDom();
      /* 必须先挂 data-voyage-root 再 buildStyles：样式里所有变量都挂在
         `html body[data-voyage-root]` 下，buildStyles 末尾会立刻用
         getComputedStyle 校验 --voyage-bg 是否生效，属性晚挂就会误报「样式表未生效」。 */
      document.body.setAttribute('data-voyage-root', '');
      try { buildStyles(); }
      catch (err) { warnOnce('样式构建失败，已跳过配色：' + ((err && err.message) || err)); }
      buildStars();
      buildDust();
      state.sidebarEl = resolveSidebarEl();
      state.scrollEl = resolveScrollEl();
      if (state.config.glass) document.body.setAttribute('data-voyage-glass', '');
      for (const row of document.querySelectorAll('[data-chat-flow-key]')) state.seenRows.add(row);
      syncFromControl();
      if (!state.gearCount) { setGearCount(4); setGear(0, false); }
      applyGearToDom();
      watchDom();
      on(window, 'resize', onResize);
      if (canvas) {
        on(canvas, 'contextlost', onContextLost);
        on(canvas, 'contextrestored', onContextRestored);
      }
      on(window, 'blur', onBlur);
      on(window, 'focus', onFocus);
      /* 舷窗视差：只记录归一化位移，平滑与绘制都在 renderFrame 里做（无跳帧、无额外布局） */
      on(window, 'mousemove', e => {
        const W = window.innerWidth || 1, H = window.innerHeight || 1;
        state.mx = Math.max(-1, Math.min(1, (e.clientX / W) * 2 - 1));
        state.my = Math.max(-1, Math.min(1, (e.clientY / H) * 2 - 1));
      }, { passive: true });
      // 点面板外部收起控制台（capture 阶段，且不吞掉事件）
      on(document, 'click', e => {
        if (!panelEl || panelEl.hasAttribute('hidden')) return;
        const t = e && e.target;
        if (panelEl.contains(t) || (readoutEl && readoutEl.contains(t))) return;
        togglePanel(false);
      }, true);
      on(document, 'visibilitychange', onVisibility);
      scheduleObserveWork();
      startLoop();
    }

    function disable() {
      if (!state.on) return;
      releaseInstance();
      state.on = false;
      stopLoop();
      clearTimeout(state.observeTimer); state.observeTimer = 0;
      clearTimeout(state.resizeTimer); state.resizeTimer = 0;
      for (const obs of state.observers) obs.disconnect();
      state.observers = [];
      for (const [el, type, fn, opts] of state.listeners) el.removeEventListener(type, fn, opts);
      state.listeners = [];
      if (canvas) { canvas.remove(); canvas = null; ctx2d = null; }
      if (overlay) { overlay.remove(); overlay = null; }
      if (readoutEl) { readoutEl.remove(); readoutEl = null; readoutScale = null; readoutDots = []; readoutLayerA = readoutLayerB = null; }
      if (panelEl) { panelEl.remove(); panelEl = null; }
      if (styleEl) { styleEl.remove(); styleEl = null; }
      if (state.readoutHost) {
        state.readoutHost.removeAttribute('data-voyage-anchor');
        state.readoutHost.removeAttribute('data-voyage-readout');
        state.readoutHost = null;
      }
      if (state.composerEl) {
        state.composerEl.removeAttribute('data-voyage-composer');
        state.composerEl = null;
      }
      if (state.appRoot) { state.appRoot.removeAttribute('data-voyage-app'); state.appRoot = null; }
      for (const el of state.clearedStages) {
        if (el && el.removeAttribute) el.removeAttribute('data-voyage-stage-clear');
      }
      state.clearedStages.clear();
      restoreHostBgCanvases();
      document.body.removeAttribute('data-voyage-root');
      document.body.removeAttribute('data-voyage-glass');
      document.body.removeAttribute('data-voyage');
      document.body.removeAttribute('data-voyage-generating');
      document.body.style.removeProperty('--voyage-line');
      disposeAllBundles();
      disposeCanvas(arcLayer); arcLayer = null; arcKey = ''; arcBandH = 0;
      disposeCanvas(dustLayer); dustLayer = null; dustKey = '';
      disposeCanvas(flareLayer); flareLayer = null; flareKey = ''; flareW = 0;
      if (starSprites && starSprites.c) disposeCanvas(starSprites.c);
      starSprites = null; starSpritesDark = null; starSpritesKey = '';
      warnedOnce = false;
      state.focused = true;
      state.fpsCap = TARGET_FPS;
      state.quality = 2;
      state.readoutPrevGear = -1;
      state.generating = false;
      state.warpT0 = 0; state.warpDir = 0;
      state.rehomeT0 = 0; state.lastMotion = '';
      state.pulsePhase = 0; state.gravPhase = 0;
      horizonFlashes.fill(0); horizonFlashIdx = 0;
      state.flowContainer = null;
      state.checkedCanvases = new WeakSet();
      state.canvasDirty = true;
      state.seenRows = new WeakSet();
    }

    function onResize() {
      // 控制台是 fixed 定位、只量一次位置；窗口尺寸变了就收起，避免悬在错位处
      if (panelEl && !panelEl.hasAttribute('hidden')) togglePanel(false);
      clearTimeout(state.resizeTimer);
      state.resizeTimer = setTimeout(() => {
        try {
          resizeCanvas();
          if (state.reduced || state.config.fps === 0) renderStatic();
        } catch (err) {
          state.taskErrors = (state.taskErrors || 0) + 1;
          if (state.taskErrors <= 3) warnOnce('尺寸重算异常已忽略: ' + ((err && err.message) || err));
        }
      }, RESIZE_DEBOUNCE_MS);
    }
    /* 高对比度模式：不做 CSS 适配，直接把 100% 原生界面还给系统。
       只有 disable() 一条路径，不挂根标记、不注样式、不建 canvas。 */
    let mqForced = null;
    function onForcedColorsChange(e) {
      const on = !!(e && typeof e.matches === 'boolean' ? e.matches : (mqForced && mqForced.matches));
      if (on && state.on) { warnOnce('系统高对比度模式已开启，远航皮肤自动停用'); disable(); }
      else if (!on && !state.on) enable();
    }

    function onVisibility() {
      if (document.hidden) stopLoop();
      else if (state.on) startLoop();
    }
    /* 睡眠唤醒 / 显卡驱动重置会丢上下文：不 preventDefault 就再也拿不回来，
       拿回来时必须整轮作废离屏缓存，否则画出来是残图。 */
    function onContextLost(e) {
      if (e && e.preventDefault) e.preventDefault();
      stopLoop();
      warnOnce('画布上下文丢失，已暂停渲染，等待恢复');
    }
    function onContextRestored() {
      disposeCanvas(arcLayer); arcLayer = null; arcKey = '';
      disposeCanvas(dustLayer); dustLayer = null; dustKey = '';
      disposeCanvas(flareLayer); flareLayer = null; flareKey = '';
      disposeAllBundles();
      if (starSprites && starSprites.c) disposeCanvas(starSprites.c);
      starSprites = null; starSpritesKey = '';
      for (const st of state.stars) st.init = false;
      state.renderErrors = 0;
      horizonFlashes.fill(0);
      resetPerf();
      if (state.on && !state.reduced) startLoop();
    }

    function onBlur() { state.focused = false; }
    function onFocus() { state.focused = true; }
    function onReducedChange(e) {
      state.reduced = !!(e && typeof e.matches === 'boolean' ? e.matches : (state.mqReduced && state.mqReduced.matches));
      if (!state.on) return;
      buildStyles();
      if (state.reduced) { stopLoop(); renderStatic(); }
      else { startLoop(); }
    }

    if (typeof window !== 'undefined') {
      // 运行时轻量配置与性能遥测入口：支持调整强度/玻璃/跃迁/读数/帧率并自动持久化
      window.__voyageConfig = {
        get: () => Object.assign({}, state.config),
        set: patch => updateConfig(patch),
        reset: () => updateConfig(DEFAULT_CONFIG),
        perf: () => ({
          fps: effFps(),
          vsyncMs: Number((state.vsyncMs || 16.67).toFixed(2)),
          divisor: state.frameDiv || 1,
          quality: state.quality,
          p50: Number((state.p50 || 0).toFixed(2)),
          p90: Number((state.p90 || 0).toFixed(2)),
          longFrames: state.longFrames || 0,
        }),
      };
      if (window.__VOYAGE_DEBUG__) {
        window.__voyageDebug = {
          ANCHORS, ANCHOR_ORDER, GEAR_MAPS, EFFORT_LADDER, buildAnchorsFor, captionGearIndex,
          effortKeyFromCaption, paramsAtGear, formatReadout, setGear, setGearCount, gearLineOpacity,
          hideHostBgCanvases, updateConfig, state, on, safeObserve,
          resolveComposerCard, resolveSidebarEl, resolveScrollEl,
          getBundle, disposeBundle, prewarmBundle, resetPerf, trackFrameCost, mutationsAddCanvas,
          /* 宿主升级后自查：哪些装饰目标还能靠语义/几何找到，哪些已退化成类名或丢失 */
          report() {
            const tier = (ok, name) => (ok ? name : 'missing');
            const sidebar = state.sidebarEl || resolveSidebarEl();
            const card = resolveComposerCard(findTrigger()) || resolveComposerCard(null);
            const scroll = state.scrollEl || resolveScrollEl();
            const trigger = findTrigger();
            return {
              version: '1.5.0',
              enabled: !!state.on,
              forcedColors: !!(mqForced && mqForced.matches),
              reducedMotion: !!state.reduced,
              dark: !!state.dark,
              fps: effFps(),
              fpsCap: state.fpsCap,
              quality: state.quality,
              p50: Number((state.p50 || 0).toFixed(2)),
              p90: Number((state.p90 || 0).toFixed(2)),
              longFrames: state.longFrames || 0,
              gear: state.gearIndex,
              anchor: state.anchorKey,
              targets: {
                sidebar: tier(!!sidebar, 'geometry'),
                composerCard: tier(!!card, 'geometry'),
                scrollStage: tier(!!scroll, 'geometry'),
                effortTrigger: tier(!!trigger, 'semantic'),
                effortMenuItems: document.querySelectorAll('[role="menuitemradio"]').length,
                messageRows: document.querySelectorAll('[data-chat-flow-key]').length,
                sidebarRows: document.querySelectorAll('[role="treeitem"]').length,
              },
            };
          },
        };
      }
    }

    return {
      // package.json dsh.client.inject 声明加载顺序；client 内部对 ctx 零强依赖以保证宿主升级兼容性
      inject: [],
      apply(ctx) {
        ctx.effect(() => {
          /* 皮肤是纯装饰：任何初始化异常都不该把整个 client entry 打成 failed
             （历史事故：inject:[] 下读 ctx.config 直接让插件整块消失）。 */
          try {
            enable(ctx);
          } catch (err) {
            if (typeof console !== 'undefined') console.warn('[voyage-theme] 初始化失败，已放弃挂载：', err);
          }
          return () => { disable(); };
        }, 'voyage-theme: lifecycle');
      },
    };
  },
});
