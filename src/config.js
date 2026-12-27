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
const MOON_COLOR = { dark: '#C8D3E4', light: '#3B4D6B' };

// 浅色「天文星图 / 昼间观测台」专属高对比色盘
const LIGHT_OBS = {
  bhCore: '#121420',       // 深曜石蓝黑事件视界奇点
  sunCore: '#1B1E32',      // 深墨靛日全食蚀盘
  geodesic: '#7C2D12',     // 铜版蚀刻弯曲时空测地线
  dust: '#334E7A',         // 昼间星图深靛星尘
  aurora: '#0D9488',       // 浅色平流层薄荷青极光
  sat: '#0369A1',          // 浅色低轨卫星反光
};

// 深色星点微色温（冷白 / 微蓝 / 微暖）；浅色星图改用深靛/钴蓝/暖褐高锐度点阵
const STAR_DARK_TINTS = [
  [232, 238, 248],
  [188, 214, 248],
  [246, 232, 212],
];
const STAR_LIGHT_TINTS = [
  [44, 62, 102],
  [30, 80, 140],
  [112, 68, 54],
];
const STAR_LIGHT_CORE = [44, 62, 102];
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
const WARP_MS = 1350;
const WARP_SHIP_MS = 1350;
const ARRIVAL_RIPPLE_MS = 700;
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
const AUTOPILOT_DEBOUNCE_MS = 600;
const AUTOPILOT_COOLDOWN_MS = 1500;
const AUTOPILOT_HYSTERESIS = 6;
const MAX_GEARS = 12;
const CONFIG_STORAGE_KEY = 'voyage-theme:config';
const EFFORT_MEMORY_STORAGE_KEY = 'voyage-theme:effort-memory';
const EFFORT_MEMORY_CAP = 48;
const DRAFT_STORAGE_KEY = 'voyage-theme:drafts';
const DRAFT_SESSION_CAP = 32;
const DRAFT_MAX_CHARS = 20000;
const DRAFT_DEBOUNCE_MS = 450;
const NOTIFY_MIN_ELAPSED_MS = 10000;
const CONTEXT_WARN_PCT = 80;
const CONTEXT_CRIT_PCT = 92;
const VISOR_MODES = ['cupola', 'subtle', 'off'];
const AUTOPILOT_POLICIES = ['upgrade-only', 'auto'];

const DEFAULT_CONFIG = {
  intensity: 1.0,                 // 0..1.5 全局背景视觉强度
  scrim: 0.5,                     // 0..1 阅读护盾浓度
  visorMode: 'cupola',            // 舷窗三形态：'cupola' | 'subtle' | 'off'
  glass: true,                    // 舷窗玻璃半透明表面
  warp: true,                     // 换档跃迁光尾过渡
  readout: true,                  // 轨道读数行
  fps: 60,                        // 60 / 0（0=静态；旧版 30/15 自动迁移为 60）
  lightStrength: 1.0,             // 浅色晨昏强度倍率
  parallax: true,                 // 舷窗 3D 鼠标视差
  autopilot: false,               // 本地全自动领航（默认关闭）
  autopilotPolicy: 'upgrade-only',// 领航升降策略：'upgrade-only'（只升不降）| 'auto'（自由升降）
  effortMemory: true,             // 按模型/会话记忆推理档位
  notifyDone: true,               // 后台长任务完成通知（>=10s）
  notifyApproval: true,           // 后台审批等待通知
  notifySound: false,             // 星舰轻提示音（默认静音）
  contextDot: true,               // 上下文水位 >80% 铭牌微点联动
  draftSave: true,                // 输入草稿按会话本地防丢
  orbitLock: null,                // 手动视觉锁轨（null=自动 | 'leo'|'moon'|'sun'|'deep'|'horizon'）
};


/* 只认白名单键：localStorage 或 __voyageConfig.set 塞进来的 __proto__ /
   constructor 之类的键一律丢弃，避免原型污染和意外的字段注入。 */
const CONFIG_KEYS = [
  'intensity', 'scrim', 'visorMode', 'glass', 'warp', 'readout', 'fps', 'lightStrength',
  'parallax', 'autopilot', 'autopilotPolicy', 'effortMemory',
  'notifyDone', 'notifyApproval', 'notifySound', 'contextDot', 'draftSave', 'orbitLock',
];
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
  cfg.scrim = Number(num(cfg.scrim, DEFAULT_CONFIG.scrim, 0, 1).toFixed(2));
  cfg.visorMode = (typeof cfg.visorMode === 'string' && VISOR_MODES.includes(cfg.visorMode))
    ? cfg.visorMode : DEFAULT_CONFIG.visorMode;
  cfg.lightStrength = num(cfg.lightStrength, DEFAULT_CONFIG.lightStrength, 0, 1.5);
  const fpsNum = Number(cfg.fps);
  cfg.fps = fpsNum === 0 ? 0 : TARGET_FPS; // 仅保留 60 / 静态（0）；旧版 30/15/脏值一律迁移为 60
  cfg.glass = cfg.glass !== false;
  cfg.warp = cfg.warp !== false;
  cfg.readout = cfg.readout !== false;
  cfg.parallax = cfg.parallax !== false;
  cfg.autopilot = cfg.autopilot === true;
  cfg.autopilotPolicy = (typeof cfg.autopilotPolicy === 'string' && AUTOPILOT_POLICIES.includes(cfg.autopilotPolicy))
    ? cfg.autopilotPolicy : DEFAULT_CONFIG.autopilotPolicy;
  cfg.effortMemory = cfg.effortMemory !== false;
  cfg.notifyDone = cfg.notifyDone !== false;
  cfg.notifyApproval = cfg.notifyApproval !== false;
  cfg.notifySound = cfg.notifySound === true;
  cfg.contextDot = cfg.contextDot !== false;
  cfg.draftSave = cfg.draftSave !== false;
  cfg.orbitLock = (typeof cfg.orbitLock === 'string' && ANCHOR_ORDER.includes(cfg.orbitLock)) ? cfg.orbitLock : null;
  state.config = cfg;
  return cfg;
}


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

