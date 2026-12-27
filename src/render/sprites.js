/* ══════════ 三、渲染（canvas：sprite 星点 + 条带弧光 + 标志天体 + WebGL 虫洞 + 实体曲面头盔舷窗）══════════ */
let canvas = null, ctx2d = null, overlay = null, visorEl = null, visorCanvas = null, visorCtx = null, styleEl = null;
let visorApertureKey = '';
let readoutEl = null, readoutScale = null, readoutDots = [], readoutLayerA = null, readoutLayerB = null;
let autoHudEl = null, autoHudText = null;
let panelEl = null;

// 离屏缓存（全部按需小尺寸分配，避免整屏三倍显存占用）
let arcLayer = null, arcKey = '', arcBandH = 0;
let dustLayer = null, dustKey = '';
let flareLayer = null, flareKey = '', flareW = 0;
let warpOptBundle = null, warpOptKey = '';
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
  // 深色下预叠两团极柔深空星际尘埃云 + 胶片级 anti-banding 微颗粒烘焙（零每帧开销，保持丝绒黑对比度）
  if (dark) {
    g.save();
    const w1 = g.createRadialGradient(W * 0.24, H * 0.30, 0, W * 0.24, H * 0.30, Math.min(W, H) * 0.44);
    w1.addColorStop(0.0, 'rgba(84,122,196,0.036)');
    w1.addColorStop(0.55, 'rgba(42,64,124,0.016)');
    w1.addColorStop(1.0, 'rgba(0,0,0,0)');
    g.fillStyle = w1;
    g.fillRect(0, 0, W, H);
    const w2 = g.createRadialGradient(W * 0.78, H * 0.72, 0, W * 0.78, H * 0.72, Math.min(W, H) * 0.40);
    w2.addColorStop(0.0, 'rgba(118,96,192,0.032)');
    w2.addColorStop(0.6, 'rgba(56,44,108,0.014)');
    w2.addColorStop(1.0, 'rgba(0,0,0,0)');
    g.fillStyle = w2;
    g.fillRect(0, 0, W, H);
    // 胶片微噪点防 8-bit 色彩断层（确定性 PRNG，一次性离屏烘焙，零 CSS url()）
    const grainRnd = mulberry32(0x9E37);
    const grainN = Math.min(480, Math.round((W * H) / 2800));
    g.fillStyle = '#E2ECFF';
    for (let i = 0; i < grainN; i++) {
      g.globalAlpha = 0.014 + grainRnd() * 0.022;
      g.fillRect(grainRnd() * W, grainRnd() * H, 1, 1);
    }
    g.restore();
  }
  g.fillStyle = dark ? '#D6E2F5' : LIGHT_OBS.dust;
  for (let i = 0; i < state.dust.length; i++) {
    const d = state.dust[i];
    g.globalAlpha = clamp01(d.a * (dark ? 1 : 0.62));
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
    const tint = dark ? STAR_DARK_TINTS[t] : STAR_LIGHT_TINTS[t];
    const r = tint[0], gCol = tint[1], b = tint[2];
    let ox = 0;
    const oy = t * rowH;
    for (const sp of specs) {
      const half = sp.dim / 2;
      g.save();
      g.translate(ox, oy + (rowH - sp.dim) / 2);
      const grd = g.createRadialGradient(half, half, 0, half, half, sp.haloR);
      grd.addColorStop(0, `rgba(${r},${gCol},${b},${dark ? 1 : 0.85})`);
      grd.addColorStop(0.28, `rgba(${r},${gCol},${b},${dark ? 0.42 : 0.28})`);
      grd.addColorStop(1, `rgba(${r},${gCol},${b},0)`);
      g.fillStyle = grd;
      g.beginPath(); g.arc(half, half, sp.haloR, 0, Math.PI * 2); g.fill();

      // 高锐度针尖核心
      g.fillStyle = dark ? '#FFFFFF' : `rgba(${r},${gCol},${b},0.92)`;
      g.beginPath(); g.arc(half, half, sp.coreR * 0.65, 0, Math.PI * 2); g.fill();

      if (sp.spike > 0) {
        g.strokeStyle = `rgba(${r},${gCol},${b},${dark ? 0.34 : 0.42})`;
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
