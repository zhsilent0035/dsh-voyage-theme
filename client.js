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
    /* 自适应帧率阶梯与滞回阈值（毫秒 / 帧数） */
    const FPS_LADDER = [30, 15, 8, 6];
    const PERF_SLOW_MS = 12;
    const PERF_FAST_MS = 5;
    const PERF_SLOW_N = 60;
    /* 天体切档的浮现时长：与 650ms 跃迁星轨接续，读起来是「跃迁结束→天体浮现」 */
    const FEATURE_APPEAR_MS = 350;
    const PERF_FAST_N = 300;
    const MAX_GEARS = 12;
    const IDLE_FPS_MS = 250;
    const CONFIG_STORAGE_KEY = 'voyage-theme:config';

    const DEFAULT_CONFIG = {
      intensity: 1.0,      // 0..1.5 全局背景视觉强度
      glass: true,         // 舷窗玻璃半透明表面
      warp: true,          // 换档跃迁光尾过渡
      readout: true,       // 轨道读数行
      fps: 30,             // 30 / 15 / 0（0=静态）
      lightStrength: 1.0,  // 浅色晨昏强度倍率
      parallax: true,      // 舷窗 3D 鼠标视差
    };

    /* ══════════ 二、状态 ══════════ */
    const state = {
      on: false,
      gearIndex: 0,
      gearCount: 0,
      anchorKeys: [],
      effortCountSeen: 0,
      menuTexts: null,
      justClickedGear: 0,
      dark: true,
      reduced: false,
      mqReduced: null,
      readoutTimer: 0,
      fpsCap: 30,
      slowFrames: 0,
      fastFrames: 0,
      sidebarEl: null,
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
      starAlpha: [],
      params: null,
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
      cfg.fps = [0, 15, 30].includes(num(cfg.fps, -1, -1, 999)) ? num(cfg.fps, -1, -1, 999) : DEFAULT_CONFIG.fps;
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
    /* 单槽位天体缓存：黑洞吸积环 / 日蚀日冕 / 脉冲星共用一张离屏画布。
       切档先把旧图 width=height=0，主动归还 GPU backing store，显存上限锁死在一套。 */
    let featureLayer = null, featureKey = '', featureSize = 0;
    let starSprites = null, starSpritesDark = null;

    function disposeCanvas(c) {
      if (!c) return;
      try { c.width = 0; c.height = 0; } catch (e) { /* noop */ }
    }

    /* 分配（或确认已缓存）唯一槽位；命中缓存返回 null，调用方直接用 featureLayer */
    function allocFeature(key, cssSize, dpr) {
      if (cssSize < 16) return null;                 // 最小化 / 窗口极小时的 0×0 守卫
      if (featureLayer && featureKey === key) return null;
      disposeCanvas(featureLayer);
      featureLayer = null;
      const c = document.createElement('canvas');
      c.width = Math.round(cssSize * dpr);
      c.height = Math.round(cssSize * dpr);
      const g = c.getContext && c.getContext('2d');
      if (!g) { disposeCanvas(c); return null; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      featureLayer = c;
      featureKey = key;
      featureSize = cssSize;
      /* 单槽位切换是硬切（同一张 canvas 直接换图），记下建层时刻，
         renderFrame 用 350ms easeOutCubic 做「从深空浮现」，与 650ms 跃迁星轨接续。 */
      state.featureAppearT0 = perfNow();
      return g;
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

    /* ───────── Medium（sun）日蚀日冕 + 11 点方向钻石环 + 磁环日珥 ─────────
       共用唯一槽位，切档时上一档天体先 width=height=0 让出显存。 */
    function ensureEclipseLayer(rad) {
      const r = Math.max(24, Math.round(rad));
      const dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
      const size = Math.ceil(r * 4.8);
      const key = 'sun:' + size + '@' + dpr + '|' + (state.dark ? 'd' : 'l');
      if (featureLayer && featureKey === key) return featureLayer;
      const g = allocFeature(key, size, dpr);
      if (!g) return null;

      const mid = size / 2;
      const dark = state.dark;
      const cGold = dark ? ANCHORS.sun.dark : ANCHORS.sun.light;
      const cRose = dark ? ANCHORS.sun.dark2 : ANCHORS.sun.light2;
      const cHot = '#FFF7E0';

      // 1. 外层丝状日冕柔光
      const corona = g.createRadialGradient(mid, mid, r * 0.85, mid, mid, r * 2.3);
      corona.addColorStop(0.00, rgba(cGold, 0));
      corona.addColorStop(0.14, rgba(cGold, dark ? 0.42 : 0.24));
      corona.addColorStop(0.42, rgba(cRose, dark ? 0.16 : 0.08));
      corona.addColorStop(1.00, rgba(cRose, 0));
      g.fillStyle = corona;
      g.beginPath(); g.arc(mid, mid, r * 2.3, 0, Math.PI * 2); g.fill();

      // 2. 紧贴日缘的两道磁环日珥
      g.save();
      g.filter = 'blur(1.5px)';
      g.strokeStyle = rgba(cRose, dark ? 0.65 : 0.40);
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(mid + r * 0.78, mid - r * 0.56);
      g.quadraticCurveTo(mid + r * 1.28, mid - r * 0.48, mid + r * 0.94, mid - r * 0.18);
      g.stroke();
      g.beginPath();
      g.moveTo(mid - r * 0.88, mid + r * 0.40);
      g.quadraticCurveTo(mid - r * 1.24, mid + r * 0.68, mid - r * 0.62, mid + r * 0.76);
      g.stroke();
      g.restore();

      // 3. 暗紫黑蚀盘（不刺眼，并真实遮住背后星尘）
      g.fillStyle = dark ? '#08050D' : '#F4ECE1';
      g.beginPath(); g.arc(mid, mid, r * 0.97, 0, Math.PI * 2); g.fill();

      // 4. 内冕亮边（11 点方向最亮）
      const rim = g.createLinearGradient(mid - r, mid - r, mid + r, mid + r);
      rim.addColorStop(0.00, rgba(cHot, dark ? 0.96 : 0.80));
      rim.addColorStop(0.38, rgba(cGold, dark ? 0.70 : 0.48));
      rim.addColorStop(1.00, rgba(cRose, dark ? 0.22 : 0.14));
      g.strokeStyle = rim;
      g.lineWidth = 1.5;
      g.beginPath(); g.arc(mid, mid, r * 0.985, 0, Math.PI * 2); g.stroke();

      // 5. 钻石环爆发点
      const dx = mid - r * 0.64, dy = mid - r * 0.74;
      const gem = g.createRadialGradient(dx, dy, 0, dx, dy, r * 0.42);
      gem.addColorStop(0, rgba(cHot, dark ? 0.98 : 0.85));
      gem.addColorStop(0.28, rgba(cGold, dark ? 0.55 : 0.35));
      gem.addColorStop(1, rgba(cGold, 0));
      g.fillStyle = gem;
      g.beginPath(); g.arc(dx, dy, r * 0.42, 0, Math.PI * 2); g.fill();

      return featureLayer;
    }

    /* ───────── High（deep）量子脉冲星 + 双极相对论喷流 ───────── */
    function ensurePulsarLayer(rad) {
      const r = Math.max(26, Math.round(rad));
      const dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
      const size = Math.ceil(r * 5.6);
      const key = 'deep:' + size + '@' + dpr + '|' + (state.dark ? 'd' : 'l');
      if (featureLayer && featureKey === key) return featureLayer;
      const g = allocFeature(key, size, dpr);
      if (!g) return null;

      const mid = size / 2;
      const dark = state.dark;
      const cViolet = dark ? ANCHORS.deep.dark : ANCHORS.deep.light;
      const cCyan = dark ? ANCHORS.deep.dark2 : ANCHORS.deep.light2;
      const cWhite = '#F0FDFF';

      // 1. 远场紫青电离星云晕
      const nebula = g.createRadialGradient(mid, mid, 2, mid, mid, r * 2.2);
      nebula.addColorStop(0.00, rgba(cCyan, dark ? 0.34 : 0.20));
      nebula.addColorStop(0.32, rgba(cViolet, dark ? 0.22 : 0.12));
      nebula.addColorStop(1.00, rgba(cViolet, 0));
      g.fillStyle = nebula;
      g.beginPath(); g.arc(mid, mid, r * 2.2, 0, Math.PI * 2); g.fill();

      // 2. 双极喷流（局部 Y 轴，绘制时整体旋转 -32°）
      const jetLen = r * 2.55;
      const drawJet = (width, blurPx, alphaMul) => {
        const grd = g.createLinearGradient(mid, mid - jetLen, mid, mid + jetLen);
        grd.addColorStop(0.00, rgba(cCyan, 0));
        grd.addColorStop(0.32, rgba(cCyan, (dark ? 0.36 : 0.22) * alphaMul));
        grd.addColorStop(0.50, rgba(cWhite, (dark ? 0.96 : 0.78) * alphaMul));
        grd.addColorStop(0.68, rgba(cCyan, (dark ? 0.36 : 0.22) * alphaMul));
        grd.addColorStop(1.00, rgba(cCyan, 0));
        g.save();
        if (blurPx) g.filter = 'blur(' + blurPx + 'px)';
        g.strokeStyle = grd;
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(mid, mid - jetLen);
        g.lineTo(mid, mid + jetLen);
        g.stroke();
        g.restore();
      };
      /* 外层柔雾：等宽描边会被读成「矩形柱子」，改成从核心向两极张开的狭长锥
         （核心 2px → 端点 14px），才有喷流发散的真实物理感，顶端也不会像被拦腰切断。 */
      const drawCone = (halfCore, halfTip, blurPx, alphaMul) => {
        const grd = g.createLinearGradient(mid, mid - jetLen, mid, mid + jetLen);
        grd.addColorStop(0.00, rgba(cCyan, 0));
        grd.addColorStop(0.32, rgba(cCyan, (dark ? 0.36 : 0.22) * alphaMul));
        grd.addColorStop(0.50, rgba(cWhite, (dark ? 0.96 : 0.78) * alphaMul));
        grd.addColorStop(0.68, rgba(cCyan, (dark ? 0.36 : 0.22) * alphaMul));
        grd.addColorStop(1.00, rgba(cCyan, 0));
        g.save();
        if (blurPx) g.filter = 'blur(' + blurPx + 'px)';
        g.fillStyle = grd;
        g.beginPath();
        g.moveTo(mid - halfCore, mid);
        g.lineTo(mid - halfTip, mid - jetLen);
        g.lineTo(mid + halfTip, mid - jetLen);
        g.lineTo(mid + halfCore, mid);
        g.lineTo(mid + halfTip, mid + jetLen);
        g.lineTo(mid - halfTip, mid + jetLen);
        g.closePath();
        g.fill();
        g.restore();
      };
      drawCone(1, 7, 7, 0.55);  // 外层离子喷流柔雾锥（核心 2px → 端点 14px）
      drawJet(1.5, 0, 1.00);    // 核心高能激波细线（保持直描边）

      // 3. 紫青双层赤道磁层环
      g.save();
      g.translate(mid, mid);
      g.scale(1, 0.30);
      const ringGrd = g.createLinearGradient(-r * 1.4, 0, r * 1.4, 0);
      ringGrd.addColorStop(0.00, rgba(cViolet, 0));
      ringGrd.addColorStop(0.28, rgba(cViolet, dark ? 0.72 : 0.48));
      ringGrd.addColorStop(0.50, rgba(cCyan, dark ? 0.90 : 0.65));
      ringGrd.addColorStop(0.72, rgba(cViolet, dark ? 0.72 : 0.48));
      ringGrd.addColorStop(1.00, rgba(cViolet, 0));
      g.strokeStyle = ringGrd;
      /* 内层主线：先画一条紫青柔光（blur 3px）垫底，再压一条细亮线。
         纯 1px 几何环看起来像示意图轨道圈，加了这层才像等离子体。 */
      g.lineWidth = 2.6;
      g.strokeStyle = rgba(cViolet, dark ? 0.55 : 0.36);
      g.filter = 'blur(3px)';
      g.beginPath(); g.arc(0, 0, r * 1.15, 0, Math.PI * 2); g.stroke();
      g.filter = 'none';
      g.lineWidth = 2.2;
      g.strokeStyle = ringGrd;
      g.beginPath(); g.arc(0, 0, r * 1.15, 0, Math.PI * 2); g.stroke();
      /* 外层磁层：主板透明度再降一档（0.55 → 0.35），只留存在感不留铁丝感 */
      g.strokeStyle = rgba(cViolet, dark ? 0.42 : 0.28);
      g.lineWidth = 1.0;
      g.globalAlpha = 0.35;
      g.beginPath(); g.arc(0, 0, r * 1.55, 0, Math.PI * 2); g.stroke();
      g.restore();

      // 4. 白青中子星核心
      const coreR = Math.max(4, r * 0.09);
      const core = g.createRadialGradient(mid, mid, 0, mid, mid, coreR);
      core.addColorStop(0, rgba(cWhite, 1));
      core.addColorStop(0.35, rgba(cCyan, dark ? 0.85 : 0.60));
      core.addColorStop(1, rgba(cCyan, 0));
      g.fillStyle = core;
      g.beginPath(); g.arc(mid, mid, coreR, 0, Math.PI * 2); g.fill();

      return featureLayer;
    }

    /* High 实时脉冲微粒：10 颗光子沿双极喷流向外射出（纯 fillRect，极省 CPU） */
    function drawPulsarPhotons(px, py, rad, tilt, now, intensity) {
      if (state.reduced || !ctx2d) return;
      const jetLen = rad * 2.4;
      ctx2d.save();
      ctx2d.translate(px, py);
      ctx2d.rotate(tilt);
      ctx2d.fillStyle = state.dark ? '#CFFAFE' : '#0891B2';
      for (let i = 0; i < 10; i++) {
        const dir = i % 2 === 0 ? -1 : 1;
        const phase = ((now * 0.00045 * (state.thrust || 1)) + i * 0.19) % 1;
        const y = dir * (8 + phase * jetLen);
        const a = Math.sin(phase * Math.PI) * 0.85 * intensity;
        ctx2d.globalAlpha = clamp01(a);
        ctx2d.fillRect(-0.8, y - 3, 1.6, 6);
      }
      ctx2d.restore();
      ctx2d.globalAlpha = 1;
    }

    // 精准隐藏宿主会话区自带的底层背景画布，绝不误伤图表/Mermaid/PDF/编辑器等业务 canvas
    function hideHostBgCanvases() {
      const list = document.querySelectorAll('canvas');
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      for (const c of list) {
        if (c === canvas || c.id === 'voyage-canvas') continue;
        if (c.hasAttribute('data-voyage-bg-hidden')) continue;
        const cls = typeof c.className === 'string' ? c.className : '';
        const isNamedBg = /(?:^|_|-)canvas\b|backdrop|bgCanvas/i.test(cls);
        let isBehind = false;
        let coversMain = false;
        if (typeof getComputedStyle === 'function') {
          try {
            const cs = getComputedStyle(c);
            isBehind = cs.zIndex === '-1' || (cs.pointerEvents === 'none' && (cs.position === 'absolute' || cs.position === 'fixed'));
          } catch (e) { /* noop */ }
        }
        if (typeof c.getBoundingClientRect === 'function') {
          try {
            const r = c.getBoundingClientRect();
            coversMain = (r.width === 0 && r.height === 0 && isNamedBg) || (r.width * r.height >= vw * vh * 0.35);
          } catch (e) { /* noop */ }
        }
        if (isNamedBg && (isBehind || coversMain) && !c.getAttribute('aria-label') && !c.getAttribute('role')) {
          c.setAttribute('data-voyage-bg-hidden', '1');
          state.hiddenCanvases.add(c);
        }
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
      arcKey = '';
      disposeCanvas(featureLayer); featureLayer = null; featureKey = '';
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

    /* 事件视界预渲染层：实色视界暗盘 + 引力折弯背盘光拱 + 倾斜多普勒吸积盘。
       暗盘是「实色」的，所以它能真正挡住后方星尘（这是 screen 混合模式做不到的）。 */
    function ensureRingLayer(ringR) {
      const r = Math.max(28, Math.round(ringR));
      const dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
      const size = Math.ceil(r * 5.2);
      const key = 'horizon:' + size + '@' + dpr + '|' + (state.dark ? 'd' : 'l');
      if (featureLayer && key === featureKey) return featureLayer;
      const g = allocFeature(key, size, dpr);
      if (!g) return null;

      const mid = size / 2;
      const dark = state.dark;
      const cCore = dark ? RING_COLOR.darkCore : RING_COLOR.lightCore;
      const cMid = dark ? RING_COLOR.darkMid : RING_COLOR.lightMid;
      const cOut = dark ? RING_COLOR.darkOuter : RING_COLOR.lightOuter;

      // A. 远场等离子红橙大气辉光（体积光感）
      const halo = g.createRadialGradient(mid, mid, r * 0.75, mid, mid, r * 2.45);
      halo.addColorStop(0, rgba(cMid, 0));
      halo.addColorStop(0.22, rgba(cMid, dark ? 0.30 : 0.16));
      halo.addColorStop(0.50, rgba(cOut, dark ? 0.12 : 0.06));
      halo.addColorStop(1, rgba(cOut, 0));
      g.fillStyle = halo;
      g.beginPath(); g.arc(mid, mid, r * 2.45, 0, Math.PI * 2); g.fill();

      // B. 背面吸积盘被引力折弯成的完整闭合光拱（柔和外晕 + 亮内弧）
      const archGrd = g.createLinearGradient(mid - r * 1.15, mid, mid + r * 1.15, mid);
      archGrd.addColorStop(0, rgba(cCore, dark ? 0.92 : 0.75));
      archGrd.addColorStop(0.42, rgba(cMid, dark ? 0.68 : 0.50));
      archGrd.addColorStop(1, rgba(cOut, dark ? 0.24 : 0.18));

      g.save();
      g.filter = 'blur(5px)';
      g.strokeStyle = archGrd;
      g.lineWidth = 5;
      g.beginPath(); g.arc(mid, mid, r * 1.03, 0, Math.PI * 2); g.stroke();
      g.restore();

      g.strokeStyle = archGrd;
      g.lineWidth = 1.6;
      g.beginPath(); g.arc(mid, mid, r * 1.01, Math.PI * 1.02, Math.PI * 1.98); g.stroke();
      g.strokeStyle = rgba(cMid, dark ? 0.35 : 0.22);
      g.lineWidth = 1.0;
      g.beginPath(); g.arc(mid, mid, r * 1.03, Math.PI * 0.06, Math.PI * 0.94); g.stroke();

      // C. 事件视界纯黑实心奇点（彻底遮挡后方星尘）
      g.fillStyle = dark ? '#020206' : '#ECE5DC';
      g.beginPath(); g.arc(mid, mid, r * 0.95, 0, Math.PI * 2); g.fill();

      // D. 1px 白热光子环（紧贴视界边缘）
      const photon = g.createLinearGradient(mid - r, mid, mid + r, mid);
      photon.addColorStop(0, rgba(cCore, dark ? 0.95 : 0.72));
      photon.addColorStop(0.55, rgba(cMid, dark ? 0.58 : 0.42));
      photon.addColorStop(1, rgba(cOut, dark ? 0.22 : 0.15));
      g.strokeStyle = photon;
      g.lineWidth = 1.1;
      g.beginPath(); g.arc(mid, mid, r * 0.965, 0, Math.PI * 2); g.stroke();

      // E. 三层嵌套前景椭圆吸积盘（完整柔和衰减，绝不生硬截断）
      const drawDiskBand = (radiusScale, width, alphaMul, blurPx) => {
        const rad = r * radiusScale;
        g.save();
        if (blurPx > 0) g.filter = 'blur(' + blurPx + 'px)';
        g.translate(mid, mid);
        g.scale(1, 0.25); // 透视压扁椭圆盘面
        /* 渐变必须在 translate 之后、用相对坐标创建：
           渐变坐标是「填充时刻的 CTM」解释的，先建绝对坐标再 translate
           会把整条渐变推到右半边，左侧 arc 全落进 0% 的透明区（只剩一截亮尾巴）。 */
        const grd = g.createLinearGradient(-rad * 1.1, 0, rad * 1.1, 0);
        grd.addColorStop(0.00, rgba(cOut, 0));
        grd.addColorStop(0.14, rgba(cMid, dark ? 0.55 * alphaMul : 0.38 * alphaMul));
        grd.addColorStop(0.30, rgba(cCore, dark ? 0.98 * alphaMul : 0.80 * alphaMul));
        grd.addColorStop(0.58, rgba(cMid, dark ? 0.72 * alphaMul : 0.52 * alphaMul));
        grd.addColorStop(0.84, rgba(cOut, dark ? 0.32 * alphaMul : 0.20 * alphaMul));
        grd.addColorStop(1.00, rgba(cOut, 0));
        g.strokeStyle = grd;
        g.lineWidth = width;
        g.lineCap = 'round';
        // 前半弧横跨视界前方，两端平滑融进背面光拱
        g.beginPath();
        g.arc(0, 0, rad, -0.18, Math.PI + 0.18);
        g.stroke();
        g.restore();
      };

      drawDiskBand(1.78, 16, 0.45, 7);   // 外层红移等离子柔雾盘
      drawDiskBand(1.48, 7.5, 0.82, 2);  // 中层炽金主吸积盘
      drawDiskBand(1.24, 2.4, 1.00, 0);  // 内层白热高速流丝

      return featureLayer;
    }

    /* 事件视界实时绕盘等离子流粒：18 颗开普勒差动旋转，
       只画视界前方半周，左侧（迎面）白热、右侧（远离）暗红。零离屏开销。 */
    function drawAccretionFlow(cx, cy, ringR, tilt, phase, intensity) {
      if (state.reduced || !intensity) return;
      const dark = state.dark;
      const t = phase;
      ctx2d.save();
      ctx2d.translate(cx, cy);
      ctx2d.rotate(tilt);
      for (let i = 0; i < 18; i++) {
        const orbitR = ringR * (1.16 + (i % 6) * 0.13);
        const speed = 1.45 - (i % 6) * 0.15; // 开普勒差动旋转：越靠内转得越快
        const ang = (t * speed + i * 1.618) % (Math.PI * 2);
        // 只绘制位于黑洞前方半周（sin(ang) > -0.15）的流粒，后方被视界自然遮挡
        if (Math.sin(ang) < -0.15) continue;
        const x = Math.cos(ang) * orbitR;
        const y = Math.sin(ang) * orbitR * 0.25;
        // 多普勒效应：左侧（x < 0）亮白，右侧（x > 0）暗红橙
        const doppler = clamp01(0.55 - (x / (ringR * 2.2)));
        const a = (0.28 + 0.62 * doppler) * Math.sin(clamp01((Math.sin(ang) + 0.15) / 1.15) * Math.PI) * intensity;
        ctx2d.fillStyle = doppler > 0.55
          ? (dark ? '#FFF4D6' : '#EA580C')
          : (dark ? '#FF8B3D' : '#BE123C');
        ctx2d.globalAlpha = clamp01(a);
        ctx2d.beginPath();
        ctx2d.ellipse(x, y, 2.2 + doppler * 2.6, 0.85, 0, 0, Math.PI * 2);
        ctx2d.fill();
      }
      ctx2d.restore();
      ctx2d.globalAlpha = 1;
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
      }
      else if (anchor === 'sun') {
        /* 03 太阳轨道：右上角电影级水平变形镜头炫光（Anamorphic Flare）——
           极细 1.5px 水平拉丝，远离中央文字；日冕大范围辉光仍由 CSS --voyage-atm 承担。 */
        const fx = W * 0.86, fy = H * 0.10;
        const span = W * 0.36;
        const pulse = 0.84 + 0.16 * Math.sin(now / 2200);
        const grd = ctx2d.createLinearGradient(fx - span, fy, fx + span * 0.35, fy);
        grd.addColorStop(0, 'rgba(251,191,36,0)');
        grd.addColorStop(0.68, 'rgba(251,191,36,' + ((dark ? 0.42 : 0.28) * pulse * intensity).toFixed(3) + ')');
        grd.addColorStop(0.78, 'rgba(255,244,214,' + ((dark ? 0.85 : 0.65) * pulse * intensity).toFixed(3) + ')');
        grd.addColorStop(0.88, 'rgba(251,113,133,' + ((dark ? 0.32 : 0.20) * pulse * intensity).toFixed(3) + ')');
        grd.addColorStop(1, 'rgba(251,113,133,0)');
        ctx2d.save();
        ctx2d.fillStyle = grd;
        ctx2d.fillRect(fx - span, fy - 1, span * 1.35, 2);
        ctx2d.restore();
      }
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
         用户不看状态栏也能从星流速度感到「飞船正在全功率推理」。 */
      const targetThrust = state.generating ? 1.85 : 1.0;
      state.thrust = lerp(state.thrust || 1, targetThrust, Math.min(1, dtSec * 2.5));
      const thrust = state.thrust;
      // 吸积流粒相位累加（而不是拿 now 直接乘），这样推进倍率才真正作用于转速
      state.flowPhase = (state.flowPhase + dtSec * 0.55 * thrust) % (Math.PI * 2000);

      /* 极轻 3D 舷窗视差：鼠标归一化位移 → 指数平滑 → 分三层微偏移
         （远景星尘 ±1.5px / 黑洞·天体·弧光 ±3.5px / 近景星群 ±7px）。 */
      let parX = 0, parY = 0;
      if (state.config.parallax && !state.reduced) {
        state.pmx = lerp(state.pmx, state.mx, 0.08);
        state.pmy = lerp(state.pmy, state.my, 0.08);
        parX = state.pmx; parY = state.pmy;
      }

      /* A1：常规档居中于会话主区（0.56/0.42）；事件视界移到右上舷窗位（0.72/0.26），
         让吸积盘彻底避开中央标题与输入舱，不再横穿正文。 */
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

      // 0. 远景星尘（深色为细星尘，浅色为极淡高空微光；deep 档带缓慢景深呼吸）
      const dustScale = (P.motion === 'stretch' && !state.reduced)
        ? 1 + 0.018 * Math.sin(now / 4000)
        : 1;
      ctx2d.fillStyle = dark ? '#D6E2F5' : '#FFFFFF';
      for (let i = 0; i < state.dust.length; i++) {
        const d = state.dust[i];
        const dx = cx + (d.x * W - cx) * dustScale + parX * 1.5;
        const dy = cy + (d.y * H - cy) * dustScale + parY * 1.5;
        ctx2d.globalAlpha = clamp01(d.a * (dark ? 1 : 0.72) * intensity);
        ctx2d.fillRect(dx, dy, d.r * 1.4, d.r * 1.4);
      }
      ctx2d.globalAlpha = 1;

      // 1. 档位标志天体特征（月球弧线 / 太阳日冕）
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

      /* 3. 档位标志天体：Medium 日蚀日冕 / High 脉冲星喷流 / Max 黑洞吸积环。
         三者共用右上舷窗坐标与唯一离屏槽位，永不叠加占用显存。 */
      const artPX = W * HOLE_X, artPY = H * HOLE_Y;
      const artAnchor = P.anchor || '';
      /* 浮現包络：0.93 → 1.0 的透明度与缩放，350ms easeOutCubic。
         切换瞬间不是「啪」地换图，而是从深空里长出来。 */
      /* 注意顺序：必须在 ensure*Layer() 之后取包络。ensure 内部才调用 allocFeature()，
         它刷新 featureSize 与 state.featureAppearT0——提前算会拿到「上一档的尺寸 + 已归零的进度」，
         首帧先按旧尺寸闪一下、再按新尺寸变暗。 */
      const calcAppear = () => {
        if (state.reduced) return { a: 1, sz: featureSize };
        const t0 = state.featureAppearT0;
        if (!t0) return { a: 1, sz: featureSize };
        const e = easeOutCubic(clamp01((now - t0) / FEATURE_APPEAR_MS));
        /* 不透明度真正的「从深空浮现」是 0 → 1；0.93 → 1.0 只有 7%，肉眼等于没淡入。
           0.93 → 1.0 留给尺寸微缩放。 */
        return { a: e, sz: featureSize * (0.93 + 0.07 * e) };
      };
      if (artAnchor === 'sun') {
        const aR = ringR * 0.9;
        const eLayer = ensureEclipseLayer(aR);
        if (eLayer) {
          const { a, sz } = calcAppear();
          const pulse = 0.9 + 0.1 * Math.sin(2 * Math.PI * (now / 1000) / 7);
          ctx2d.save();
          ctx2d.globalAlpha = clamp01(pulse * intensity * a);
          ctx2d.translate(artPX + parX * 3.5, artPY + parY * 3.5);
          ctx2d.drawImage(eLayer, -sz / 2, -sz / 2, sz, sz);
          ctx2d.restore();
        }
      } else if (artAnchor === 'deep') {
        const aR = ringR * 0.86;
        const pLayer = ensurePulsarLayer(aR);
        if (pLayer) {
          const { a, sz } = calcAppear();
          ctx2d.save();
          ctx2d.globalAlpha = clamp01(intensity * a);
          ctx2d.translate(artPX + parX * 3.5, artPY + parY * 3.5);
          ctx2d.rotate(PULSAR_TILT);
          ctx2d.drawImage(pLayer, -sz / 2, -sz / 2, sz, sz);
          ctx2d.restore();
          /* 光子也要跟着淡入，否则天体还没亮起来、粒子先满屏跑 */
          drawPulsarPhotons(artPX + parX * 3.5, artPY + parY * 3.5, aR, PULSAR_TILT, now, intensity * a);
        }
      } else if (P.ring) {
        const rLayer = ensureRingLayer(ringR);
        if (rLayer) {
          const { a, sz } = calcAppear();
          const op = (0.82 + 0.12 * Math.sin(2 * Math.PI * (now / 1000) / RING_PERIOD_S)) * intensity;
          const rot = state.reduced ? HOLE_TILT : (HOLE_TILT + Math.sin(now / 9000) * 0.045);
          ctx2d.save();
          ctx2d.globalAlpha = clamp01(op * a);
          ctx2d.translate(cx + parX * 3.5, cy + parY * 3.5);
          ctx2d.rotate(rot);
          ctx2d.drawImage(rLayer, -sz / 2, -sz / 2, sz, sz);
          ctx2d.restore();
          drawAccretionFlow(cx + parX * 3.5, cy + parY * 3.5, ringR, rot, state.flowPhase, intensity * a);
        }
      }

      // 4. 近景星点（sprite 绘制 + 四种运动 + 引力透镜偏折 + 换档跃迁光尾）
      const sprites = ensureStarSprites();
      const nShow = sprites ? Math.min(P.stars, STAR_CAP) : 0;
      const dt = state.lastFrame ? Math.min((now - state.lastFrame) / 1000, 0.1) : 0;
      const streakColor = dark ? '#C8D8F5' : '#6A7FA2';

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
          // 越靠近视野边缘，视运动角速度越快（真实透视投影）
          const v = P.speed * thrust * (0.25 + 1.15 * distRatio) * (0.5 + s.depth);
          s.px += dx * v * dt;
          s.py += dy * v * dt;
          if (s.px < 0 || s.px > W || s.py < 0 || s.py > H) {
            const r0 = (0.04 + 0.08 * s.depth) * Math.min(W, H);
            s.px = cx + dx * r0; s.py = cy + dy * r0;
          }
          drawX = s.px; drawY = s.py;
          // 中心阅读区几乎为针尖短点，四周拉出修长星轨（1.6 次方纵深）
          const len = (1.2 + (dark ? 22 : 13) * Math.pow(distRatio, 1.6)) * (0.5 + 0.5 * s.depth);
          const xm = drawX + dx * (len * 0.55), ym = drawY + dy * (len * 0.55);
          const x2 = drawX + dx * len, y2 = drawY + dy * len;
          ctx2d.strokeStyle = streakColor;
          ctx2d.lineWidth = dark ? 0.95 : 0.75;
          ctx2d.globalAlpha = clamp01(op * 0.28);
          ctx2d.beginPath(); ctx2d.moveTo(drawX, drawY); ctx2d.lineTo(xm, ym); ctx2d.stroke();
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
            const ang = (i * 137.5) * Math.PI / 180;
            const r0 = 0.58 * Math.min(W, H);
            s.px = cx + Math.cos(ang) * r0; s.py = cy + Math.sin(ang) * r0;
            d = r0;
          }
          // 靠近事件视界时的引力透镜切向偏折
          const bendZone = ringR * 2.1;
          if (d < bendZone && d > ringR * 1.05) {
            const bend = Math.min(14, (ringR * 0.14) / Math.max(0.15, (d - ringR) / ringR));
            drawX = s.px + (-uy) * bend;
            drawY = s.py + ux * bend;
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
        // 近景星群视差最强（±7px），越远的星越贴住不动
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
      const base = state.config.fps || 30;
      const cap = state.fpsCap || 30;
      return Math.max(1, Math.min(base, cap));
    }
    /* 只降不升会让「偶发卡顿」永久留在低档；这里上下都给滞回：
       连续 60 帧超 12ms 降一档，连续 300 帧低于 5ms 升一档，且升不超过用户设定。 */
    function trackFrameCost(cost) {
      if (state.reduced || state.config.fps === 0) return;
      if (cost > PERF_SLOW_MS) { state.slowFrames = (state.slowFrames || 0) + 1; state.fastFrames = 0; }
      else if (cost < PERF_FAST_MS) { state.fastFrames = (state.fastFrames || 0) + 1; state.slowFrames = 0; }
      else { state.slowFrames = 0; state.fastFrames = 0; }
      if (state.slowFrames >= PERF_SLOW_N) {
        state.slowFrames = 0;
        const next = FPS_LADDER.filter(f => f < effFps())[0];
        if (next) { state.fpsCap = next; warnOnce('本机合成偏慢，帧率自动降到 ' + next + 'fps'); }
      } else if (state.fastFrames >= PERF_FAST_N) {
        state.fastFrames = 0;
        const cur = effFps();
        const up = FPS_LADDER.filter(f => f > cur).pop();
        if (up && up <= (state.config.fps || 30)) state.fpsCap = up;
      }
    }

    function frameLoop(now) {
      if (!state.on || state.reduced || state.config.fps === 0) { state.raf = 0; return; }
      state.raf = requestAnimationFrame(frameLoop);
      const minMs = state.focused ? Math.round(1000 / effFps()) : IDLE_FPS_MS;
      if (now - state.lastFrame < minMs) return;
      if (state.fromParams && state.toParams) {
        const t = clamp01((now - state.paramT0) / PARAM_TRANSITION_MS);
        const P = {};
        for (const key of ['stars', 'bright', 'arc', 'e', 'speed', 'line']) {
          P[key] = lerp(state.fromParams[key], state.toParams[key], t);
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
      /* 自适应降帧：测的是 renderFrame 自己的执行耗时，不是帧间隔
         （30fps 下帧间隔天然 33ms，用它当预算会永久误判）。 */
      if ((window.innerWidth || 0) < 16 || (window.innerHeight || 0) < 16) { state.lastFrame = now; return; }
      const t0 = perfNow();
      /* 熔断：某帧意外异常若在 rAF 里反复抛，会直接刷屏并卡死主线程 */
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
      trackFrameCost(perfNow() - t0);
      state.lastFrame = now;
    }

    function renderStatic() {
      state.params = steadyParams();
      state.lastFrame = 0;
      state.warpT0 = 0;
      state.rehomeT0 = 0;
      const nShow = Math.min(state.params.stars, STAR_CAP);
      state.starAlpha = state.stars.map((_, i) => (i < nShow ? 1 : 0));
      renderFrame(performance.now());
    }

    function startLoop() {
      stopLoop();
      if (!state.on) return;
      if (state.reduced || state.config.fps === 0) { renderStatic(); return; }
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
/* 侧栏：只有最外层画一层通透舰桥玻璃；内层一律透明，避免两层叠加成 92% 死黑 */
html body[data-voyage-root][data-voyage-glass] :is([class*="_sidebarCol"],aside){
  position:relative;
  background:var(--voyage-sidebar-glass)!important;
  backdrop-filter:blur(16px) saturate(1.35);
  -webkit-backdrop-filter:blur(16px) saturate(1.35);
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
html body[data-voyage-root][data-voyage-glass] :is([class*="_card"],[class*="_composerCard"]){
  background:var(--voyage-glass-card)!important;
  backdrop-filter:blur(16px) saturate(1.18);
  -webkit-backdrop-filter:blur(16px) saturate(1.18);
  border-color:var(--voyage-accent-dim)!important;
  box-shadow:inset 0 0 0 1px var(--voyage-accent-faint),0 10px 30px -14px var(--voyage-accent-dim);
  transition:border-color ${T},box-shadow ${T},background ${T};
}

/* 输入框聚焦：边框亮起 + 极柔的双色外光，让「准备打字」这件事有明确的呼吸反馈。
   放在普通卡片规则之后（覆盖顺序直观）；选择器只认输入卡片本身，
   不再带 [data-voyage-anchor]——那个标记是运行时挂的，万一降级挂到小按钮上，
   聚焦时会炸出一大圈不该有的卡片投影。 */
html body[data-voyage-root][data-voyage-glass] :is([class*="_card"],[class*="_composerCard"]):focus-within{
  border-color:var(--voyage-accent)!important;
  box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--voyage-accent-2) 28%,transparent),
             0 10px 32px -12px var(--voyage-accent-dim);
}
/* 弹层 / 菜单 / 对话框不透明兜底（防止 bg-base:transparent 影响对比度） */
html body[data-voyage-root] :is([role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[data-radix-popper-content-wrapper] > *){
  background:var(--voyage-glass-strong)!important;
  backdrop-filter:blur(20px) saturate(1.12);
  -webkit-backdrop-filter:blur(20px) saturate(1.12);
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
/* 顶部 1.5px 全宽舰桥氛围光带（贯穿侧栏与主舞台） */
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
/* 迷你控制台：半透明毛玻璃小浮层，贴在铭牌正上方 */
#voyage-panel{
  position:fixed;z-index:500;width:220px;box-sizing:border-box;
  padding:11px 12px 10px;border-radius:12px;
  background:color-mix(in srgb,var(--voyage-bg) 82%,rgba(8,12,24,0.9));
  border:1px solid var(--voyage-accent-faint);
  box-shadow:0 18px 48px -20px rgba(0,0,0,0.72),inset 0 1px 0 0 color-mix(in srgb,var(--voyage-accent-2) 12%,transparent);
  backdrop-filter:blur(18px) saturate(1.2);-webkit-backdrop-filter:blur(18px) saturate(1.2);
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
  transition:transform 220ms ease,background-color 220ms ease,opacity 220ms ease,box-shadow 220ms ease;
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

      // 帧率 + 重置
      const foot = document.createElement('div');
      foot.className = 'vp-foot';
      for (const fps of [30, 15, 0]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.fps = String(fps);
        b.textContent = fps ? fps + 'fps' : '静态';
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
        if (i === anchorIdx) dot.classList.add('voyage-dot-active');
        else dot.classList.remove('voyage-dot-active');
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
        state.generating = running;
        if (running) document.body.setAttribute('data-voyage-generating', '');
        else document.body.removeAttribute('data-voyage-generating');
      }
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
        } else {
          hideHostBgCanvases();
        }
          clearOpaqueStage();
          syncGenerating();
        } catch (err) {
          state.taskErrors = (state.taskErrors || 0) + 1;
          if (state.taskErrors <= 3) warnOnce('同步任务异常已忽略: ' + ((err && err.message) || err));
        }
      }, OBSERVE_THROTTLE_MS);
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
          arcKey = '';
          ringKey = '';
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
      let card = resolveComposerCard(trigger) || (trigger.closest && trigger.closest('[class*="_card"],[class*="_composerCard"]'))
        || trigger.parentElement;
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
      try { buildStyles(); }
      catch (err) { warnOnce('样式构建失败，已跳过配色：' + ((err && err.message) || err)); }
      buildStars();
      buildDust();
      state.sidebarEl = resolveSidebarEl();
      state.scrollEl = resolveScrollEl();
      document.body.setAttribute('data-voyage-root', '');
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
      arcLayer = null; arcKey = ''; arcBandH = 0;
      disposeCanvas(featureLayer); featureLayer = null; featureKey = ''; featureSize = 0;
      disposeCanvas(arcLayer); arcLayer = null; arcKey = '';
      starSprites = null; starSpritesDark = null;
      warnedOnce = false;
      state.focused = true;
      state.readoutPrevGear = -1;
      state.generating = false;
      state.warpT0 = 0; state.warpDir = 0;
      state.rehomeT0 = 0; state.lastMotion = '';
      state.flowContainer = null;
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
      arcKey = '';
      disposeCanvas(featureLayer); featureLayer = null; featureKey = '';
      if (starSprites && starSprites.c) disposeCanvas(starSprites.c);
      starSprites = null; starSpritesKey = '';
      for (const st of state.stars) st.init = false;
      state.renderErrors = 0;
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
      // 运行时轻量配置入口：支持调整强度/玻璃/跃迁/读数/帧率并自动持久化
      window.__voyageConfig = {
        get: () => Object.assign({}, state.config),
        set: patch => updateConfig(patch),
        reset: () => updateConfig(DEFAULT_CONFIG),
      };
      if (window.__VOYAGE_DEBUG__) {
        window.__voyageDebug = {
          ANCHORS, ANCHOR_ORDER, GEAR_MAPS, EFFORT_LADDER, buildAnchorsFor, captionGearIndex,
          effortKeyFromCaption, paramsAtGear, formatReadout, setGear, setGearCount, gearLineOpacity,
          hideHostBgCanvases, updateConfig, state, on, safeObserve,
          resolveComposerCard, resolveSidebarEl, resolveScrollEl,
          /* 宿主升级后自查：哪些装饰目标还能靠语义/几何找到，哪些已退化成类名或丢失 */
          report() {
            const tier = (ok, name) => (ok ? name : 'missing');
            const sidebar = state.sidebarEl || resolveSidebarEl();
            const card = resolveComposerCard(findTrigger()) || resolveComposerCard(null);
            const scroll = state.scrollEl || resolveScrollEl();
            const trigger = findTrigger();
            return {
              version: '1.3.4',
              enabled: !!state.on,
              forcedColors: !!(mqForced && mqForced.matches),
              reducedMotion: !!state.reduced,
              dark: !!state.dark,
              fps: effFps(),
              fpsCap: state.fpsCap,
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
