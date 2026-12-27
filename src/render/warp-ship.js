/* ══════════ 《星际穿越》DNEG 引力透镜 + 《星际公民》高反差量子跃迁 + 第一人称曲面头盔光学流（1350ms）══════════
   融合 DNEG《星际穿越》虫洞弯光、《星际公民》高动态范围量子跃迁与《地心引力》曲面面罩光学：
   - 深空严格保持纯黑丝绒对比度（彻底告别发灰糊屏雾），所有光效具备白炽核心 + 色散光鞘的 HDR 反差
   - 零硬边框、零假科幻弧线刻度、零 moveTo/lineTo 屏保直棍
   - 全程采用离屏预渲染光学精灵 drawImage 合成（总显存 < 420KB）：
     1. needle / needleWarm ：52 道高反差色散星光光针（1.3px 白炽针芯 + 轨道色鞘 + 曲面玻璃微色差拖尾）
     2. visorCaustic        ：曲面头盔 / 飞船舷窗玻璃内缘折射焦散（静息轻映天体微光，跃迁时沿四周舷窗掠燃）
     3. lensingArc          ：爱因斯坦引力透镜弯曲光弧（高锐度细光丝 + 色散副像，打破平面直线感）
     4. nebula              ：外环深空虫洞涡流暗丝（中央 68% 纯净挖空，绝不发灰污染阅读区）
     5. bokeh               ：36 颗变形电影镜头失焦散景光痕
     6. anamorphic          ：Panavision 65mm IMAX 水平变形镜头锐利光晕（含双侧光环幽灵）
     7. glare               ：曲面头盔非对称光学微光（随鼠标反向视差漂移） */

const NEEDLE_COUNT = 52;
// [angle, ringR, zPhase, speedMul, scaleMul]
const warpNeedles = new Float32Array(NEEDLE_COUNT * 5);
(function initWarpNeedles() {
  const rnd = mulberry32(0x6C41);
  for (let i = 0; i < NEEDLE_COUNT; i++) {
    const b = i * 5;
    warpNeedles[b] = (i / NEEDLE_COUNT) * Math.PI * 2 + (rnd() - 0.5) * 0.11;
    warpNeedles[b + 1] = 0.42 + Math.pow(rnd(), 0.72) * 0.80;
    warpNeedles[b + 2] = rnd();
    warpNeedles[b + 3] = 0.72 + rnd() * 0.78;
    warpNeedles[b + 4] = 0.65 + rnd() * 0.90;
  }
})();

const BOKEH_TRAIL_COUNT = 36;
// [angle, ringR, zPhase, speedMul, sizeScale]
const bokehTrails = new Float32Array(BOKEH_TRAIL_COUNT * 5);
(function initBokehTrails() {
  const rnd = mulberry32(0xA73D);
  for (let i = 0; i < BOKEH_TRAIL_COUNT; i++) {
    const b = i * 5;
    bokehTrails[b] = (i / BOKEH_TRAIL_COUNT) * Math.PI * 2 + (rnd() - 0.5) * 0.14;
    bokehTrails[b + 1] = 0.46 + Math.pow(rnd(), 0.78) * 0.86;
    bokehTrails[b + 2] = rnd();
    bokehTrails[b + 3] = 0.85 + rnd() * 0.80;
    bokehTrails[b + 4] = 0.55 + rnd() * 0.85;
  }
})();

const LENSING_ARC_COUNT = 8;
// [baseAngle, ringRadiusMul, scaleMul, rotSpeed]
const lensingArcs = new Float32Array(LENSING_ARC_COUNT * 4);
(function initLensingArcs() {
  const rnd = mulberry32(0x2D9F);
  for (let i = 0; i < LENSING_ARC_COUNT; i++) {
    const b = i * 4;
    lensingArcs[b] = (i / LENSING_ARC_COUNT) * Math.PI * 2 + (rnd() - 0.5) * 0.22;
    lensingArcs[b + 1] = 0.78 + rnd() * 0.24;
    lensingArcs[b + 2] = 0.84 + rnd() * 0.48;
    lensingArcs[b + 3] = (i & 1 ? 1 : -1) * (0.20 + rnd() * 0.24);
  }
})();

let lastWarpingAttr = '';
function syncWarpingAttr(phase) {
  const val = phase || '';
  if (val === lastWarpingAttr) return;
  lastWarpingAttr = val;
  if (typeof document === 'undefined' || !document.body) return;
  if (val) document.body.setAttribute('data-voyage-warping', val);
  else document.body.removeAttribute('data-voyage-warping');
}

function disposeWarpOptBundle() {
  if (!warpOptBundle) return;
  disposeCanvas(warpOptBundle.beam);
  disposeCanvas(warpOptBundle.beamWarm);
  disposeCanvas(warpOptBundle.needle);
  disposeCanvas(warpOptBundle.needleWarm);
  disposeCanvas(warpOptBundle.visorCaustic);
  disposeCanvas(warpOptBundle.bokeh);
  disposeCanvas(warpOptBundle.glare);
  disposeCanvas(warpOptBundle.nebula);
  disposeCanvas(warpOptBundle.lensingArc);
  disposeCanvas(warpOptBundle.anamorphic);
  warpOptBundle = null;
  warpOptKey = '';
}

/* 预渲染高反差电影光学精灵组（白炽针芯 + 棱镜色散 + 曲面头盔折射焦散） */
function buildWarpOpticalSprites(c1, c2, dpr, dark) {
  const scale = Math.max(1, Math.min(dpr || 1, DPR_MAX));
  const useDark = dark !== undefined ? !!dark : state.dark;

  // 1. 高反差色散星光光针（256×28：外层棱镜色散尾 + 等离子光鞘 + 1.3px 极锐白炽针芯 + 头部光珠）
  const mkNeedle = (colOuter, colCore, colPrism) => {
    const W = 256, H = 28, cy = H / 2;
    const c = document.createElement('canvas');
    c.width = Math.round(W * scale);
    c.height = Math.round(H * scale);
    const g = c.getContext && c.getContext('2d');
    if (!g) { disposeCanvas(c); return null; }
    g.setTransform(scale, 0, 0, scale, 0, 0);

    // 1a. 曲面玻璃棱镜色散副尾（微偏 ±1.8px 模拟厚石英玻璃色差）
    g.save();
    g.filter = 'blur(3.2px)';
    const grdP = g.createLinearGradient(8, cy, W - 18, cy);
    grdP.addColorStop(0.00, rgba(colPrism, 0));
    grdP.addColorStop(0.38, rgba(colPrism, useDark ? 0.30 : 0.16));
    grdP.addColorStop(0.82, rgba(colOuter, useDark ? 0.44 : 0.24));
    grdP.addColorStop(1.00, rgba(colOuter, 0));
    g.fillStyle = grdP;
    g.beginPath();
    g.ellipse(W * 0.50, cy + 1.6, W * 0.44, 4.2, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // 1b. 等离子光鞘（收紧宽度，保持极高明暗对比度）
    g.save();
    g.filter = 'blur(1.4px)';
    const grdS = g.createLinearGradient(18, cy, W - 10, cy);
    grdS.addColorStop(0.00, rgba(colOuter, 0));
    grdS.addColorStop(0.35, rgba(colOuter, useDark ? 0.52 : 0.28));
    grdS.addColorStop(0.78, rgba(colCore, useDark ? 0.88 : 0.52));
    grdS.addColorStop(0.95, useDark ? 'rgba(255,255,255,0.92)' : rgba(colCore, 0.72));
    grdS.addColorStop(1.00, 'rgba(255,255,255,0)');
    g.fillStyle = grdS;
    g.beginPath();
    g.moveTo(18, cy);
    g.quadraticCurveTo(W * 0.68, cy - 3.6, W - 14, cy - 1.3);
    g.lineTo(W - 8, cy);
    g.lineTo(W - 14, cy + 1.3);
    g.quadraticCurveTo(W * 0.68, cy + 3.6, 18, cy);
    g.closePath();
    g.fill();
    g.restore();

    // 1c. 零模糊 1.2px 白炽高能针芯（打造 OLED HDR 质感）
    const grdC = g.createLinearGradient(56, cy, W - 10, cy);
    grdC.addColorStop(0.00, 'rgba(255,255,255,0)');
    grdC.addColorStop(0.55, useDark ? 'rgba(240,248,255,0.68)' : rgba(colCore, 0.45));
    grdC.addColorStop(0.90, useDark ? 'rgba(255,255,255,0.98)' : rgba(colCore, 0.82));
    grdC.addColorStop(1.00, 'rgba(255,255,255,0)');
    g.strokeStyle = grdC;
    g.lineWidth = 1.25;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(56, cy);
    g.lineTo(W - 12, cy);
    g.stroke();

    // 1d. 头部炽白星核闪点
    const tip = g.createRadialGradient(W - 16, cy, 0, W - 16, cy, 7.5);
    tip.addColorStop(0.00, useDark ? 'rgba(255,255,255,1)' : rgba(colCore, 0.85));
    tip.addColorStop(0.32, rgba(colCore, useDark ? 0.56 : 0.30));
    tip.addColorStop(1.00, rgba(colCore, 0));
    g.fillStyle = tip;
    g.beginPath();
    g.arc(W - 16, cy, 7.5, 0, Math.PI * 2);
    g.fill();
    return c;
  };

  // 2. 变形镜头失焦散景星痕（128×20）
  const mkBokeh = (colA, colB) => {
    const W = 128, H = 20, cy = H / 2;
    const c = document.createElement('canvas');
    c.width = Math.round(W * scale);
    c.height = Math.round(H * scale);
    const g = c.getContext && c.getContext('2d');
    if (!g) { disposeCanvas(c); return null; }
    g.setTransform(scale, 0, 0, scale, 0, 0);

    g.save();
    g.filter = 'blur(1.5px)';
    const grd = g.createLinearGradient(8, cy, W - 8, cy);
    grd.addColorStop(0.00, rgba(colA, 0));
    grd.addColorStop(0.45, rgba(colA, useDark ? 0.36 : 0.20));
    grd.addColorStop(0.84, rgba(colB, useDark ? 0.84 : 0.48));
    grd.addColorStop(0.95, useDark ? 'rgba(255,255,255,0.96)' : rgba(colB, 0.70));
    grd.addColorStop(1.00, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.ellipse(W * 0.56, cy, W * 0.40, 2.1, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();

    const bead = g.createRadialGradient(W - 16, cy, 0, W - 16, cy, 6.2);
    bead.addColorStop(0.00, useDark ? 'rgba(255,255,255,0.96)' : rgba(colB, 0.65));
    bead.addColorStop(0.36, rgba(colB, useDark ? 0.48 : 0.24));
    bead.addColorStop(1.00, rgba(colB, 0));
    g.fillStyle = bead;
    g.beginPath();
    g.arc(W - 16, cy, 6.2, 0, Math.PI * 2);
    g.fill();
    return c;
  };

  // 3. 曲面头盔 / 飞船舷窗玻璃折射焦散（280×72，双层微色差曲弧：零硬框线，纯真实石英玻璃曲率反光）
  const mkVisorCaustic = (colA, colB) => {
    const W = 280, H = 72;
    const c = document.createElement('canvas');
    c.width = Math.round(W * scale);
    c.height = Math.round(H * scale);
    const g = c.getContext && c.getContext('2d');
    if (!g) { disposeCanvas(c); return null; }
    g.setTransform(scale, 0, 0, scale, 0, 0);

    const drawCurve = (dy) => {
      g.beginPath();
      if (typeof g.quadraticCurveTo === 'function') {
        g.moveTo(18, H * 0.72 + dy);
        g.quadraticCurveTo(W * 0.50, H * 0.14 + dy, W - 18, H * 0.68 + dy);
      } else {
        g.moveTo(18, H * 0.5 + dy);
        g.lineTo(W - 18, H * 0.5 + dy);
      }
    };

    // 3a. 宽柔玻璃散射晕
    g.save();
    g.filter = 'blur(8px)';
    const grdWide = g.createLinearGradient(16, 0, W - 16, 0);
    grdWide.addColorStop(0.00, rgba(colA, 0));
    grdWide.addColorStop(0.30, rgba(colA, 0.24));
    grdWide.addColorStop(0.54, rgba(colB, 0.36));
    grdWide.addColorStop(0.80, rgba(colA, 0.16));
    grdWide.addColorStop(1.00, rgba(colA, 0));
    g.strokeStyle = grdWide;
    g.lineWidth = 7.5;
    g.lineCap = 'round';
    drawCurve(0);
    g.stroke();
    g.restore();

    // 3b. 主曲面玻璃细锐高光弧（模拟 6mm 弧形防辐射面罩外表面高光）
    g.save();
    g.filter = 'blur(1.4px)';
    const grdSpec = g.createLinearGradient(34, 0, W - 34, 0);
    grdSpec.addColorStop(0.00, 'rgba(255,255,255,0)');
    grdSpec.addColorStop(0.36, 'rgba(226,244,255,0.42)');
    grdSpec.addColorStop(0.56, 'rgba(255,255,255,0.72)');
    grdSpec.addColorStop(0.76, rgba(colB, 0.32));
    grdSpec.addColorStop(1.00, 'rgba(255,255,255,0)');
    g.strokeStyle = grdSpec;
    g.lineWidth = 1.6;
    g.lineCap = 'round';
    drawCurve(-1.2);
    g.stroke();

    // 3c. 内表面微错位暖/次级折射幽灵线（赋予真实双层玻璃厚度感）
    const grdGhost = g.createLinearGradient(44, 0, W - 44, 0);
    grdGhost.addColorStop(0.00, rgba(colA, 0));
    grdGhost.addColorStop(0.48, rgba(colA, 0.34));
    grdGhost.addColorStop(1.00, rgba(colA, 0));
    g.strokeStyle = grdGhost;
    g.lineWidth = 1.1;
    drawCurve(3.0);
    g.stroke();
    g.restore();
    return c;
  };

  // 4. 外环深空虫洞涡流暗丝（320×320：中央 68% 彻底纯黑挖空，只在最外缘绘制克制的高对比涡丝，绝不发灰糊屏）
  const mkNebula = (colA, colB) => {
    const S = 320, mid = S / 2;
    const c = document.createElement('canvas');
    c.width = Math.round(S * scale);
    c.height = Math.round(S * scale);
    const g = c.getContext && c.getContext('2d');
    if (!g) { disposeCanvas(c); return null; }
    g.setTransform(scale, 0, 0, scale, 0, 0);

    const rnd = mulberry32(0x41D8);
    g.save();
    g.translate(mid, mid);
    g.filter = 'blur(7px)';
    // 14 条窄长的深空旋臂丝带，保留大量黑色负空间形成高对比度
    for (let i = 0; i < 14; i++) {
      const a0 = (i / 14) * Math.PI * 2 + (rnd() - 0.5) * 0.20;
      const span = 0.42 + rnd() * 0.38;
      const rad = 112 + rnd() * 30;
      const col = (i % 3 === 0) ? colB : colA;
      g.strokeStyle = rgba(col, useDark ? (0.16 + rnd() * 0.14) : 0.08);
      g.lineWidth = 4.5 + rnd() * 6.5;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(0, 0, rad, a0, a0 + span);
      g.stroke();
    }
    g.restore();

    // 严格挖空中央 72% 喉道，确保深空底色保持绝对丝绒黑
    g.save();
    g.globalCompositeOperation = 'destination-out';
    const hole = g.createRadialGradient(mid, mid, 0, mid, mid, mid * 0.74);
    hole.addColorStop(0.00, 'rgba(0,0,0,1)');
    hole.addColorStop(0.76, 'rgba(0,0,0,0.98)');
    hole.addColorStop(1.00, 'rgba(0,0,0,0)');
    g.fillStyle = hole;
    g.fillRect(0, 0, S, S);
    g.restore();
    return c;
  };

  // 5. 爱因斯坦引力透镜弯曲光弧（220×80：锐利焦散细光丝 + 柔光外鞘 + 色散副弧）
  const mkLensingArc = (colA, colB) => {
    const W = 220, H = 80;
    const c = document.createElement('canvas');
    c.width = Math.round(W * scale);
    c.height = Math.round(H * scale);
    const g = c.getContext && c.getContext('2d');
    if (!g) { disposeCanvas(c); return null; }
    g.setTransform(scale, 0, 0, scale, 0, 0);

    const drawArcPath = (dy) => {
      g.beginPath();
      if (typeof g.quadraticCurveTo === 'function') {
        g.moveTo(16, H * 0.74 + dy);
        g.quadraticCurveTo(W * 0.50, H * 0.10 + dy, W - 16, H * 0.74 + dy);
      } else {
        g.moveTo(16, H * 0.5 + dy);
        g.lineTo(W - 16, H * 0.5 + dy);
      }
    };

    g.save();
    g.filter = 'blur(4.2px)';
    const grdOut = g.createLinearGradient(16, 0, W - 16, 0);
    grdOut.addColorStop(0.00, rgba(colA, 0));
    grdOut.addColorStop(0.28, rgba(colA, useDark ? 0.36 : 0.18));
    grdOut.addColorStop(0.50, rgba(colB, useDark ? 0.64 : 0.34));
    grdOut.addColorStop(0.72, rgba(colA, useDark ? 0.36 : 0.18));
    grdOut.addColorStop(1.00, rgba(colA, 0));
    g.strokeStyle = grdOut;
    g.lineWidth = 6.0;
    g.lineCap = 'round';
    drawArcPath(0);
    g.stroke();
    g.restore();

    // 极锐白炽爱因斯坦焦散细丝（零模糊，呈现真正的物理光学锐度）
    const grdIn = g.createLinearGradient(32, 0, W - 32, 0);
    grdIn.addColorStop(0.00, 'rgba(255,255,255,0)');
    grdIn.addColorStop(0.38, rgba(colB, useDark ? 0.58 : 0.35));
    grdIn.addColorStop(0.50, useDark ? 'rgba(255,255,255,0.92)' : rgba(colB, 0.55));
    grdIn.addColorStop(0.62, rgba(colB, useDark ? 0.58 : 0.35));
    grdIn.addColorStop(1.00, 'rgba(255,255,255,0)');
    g.strokeStyle = grdIn;
    g.lineWidth = 1.2;
    g.lineCap = 'round';
    drawArcPath(-0.8);
    g.stroke();

    // 色散微偏移副弧
    g.strokeStyle = rgba(colA, useDark ? 0.28 : 0.14);
    g.lineWidth = 0.85;
    drawArcPath(2.4);
    g.stroke();
    return c;
  };

  // 6. Panavision 65mm IMAX 水平变形镜头光晕（420×36：极细白炽光丝 + 双侧柔和椭圆镜片光环）
  const mkAnamorphic = (colA, colB) => {
    const W = 420, H = 36, cy = H / 2;
    const c = document.createElement('canvas');
    c.width = Math.round(W * scale);
    c.height = Math.round(H * scale);
    const g = c.getContext && c.getContext('2d');
    if (!g) { disposeCanvas(c); return null; }
    g.setTransform(scale, 0, 0, scale, 0, 0);

    g.save();
    g.filter = 'blur(3.6px)';
    const grd = g.createLinearGradient(8, cy, W - 8, cy);
    grd.addColorStop(0.00, rgba(colA, 0));
    grd.addColorStop(0.26, rgba(colA, useDark ? 0.28 : 0.14));
    grd.addColorStop(0.50, useDark ? 'rgba(244,250,255,0.88)' : rgba(colB, 0.52));
    grd.addColorStop(0.74, rgba(colB, useDark ? 0.28 : 0.14));
    grd.addColorStop(1.00, rgba(colA, 0));
    g.fillStyle = grd;
    g.beginPath();
    g.ellipse(W / 2, cy, W * 0.46, 3.0, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // 极细 1px 水平锐芯
    const core = g.createLinearGradient(40, cy, W - 40, cy);
    core.addColorStop(0.00, 'rgba(255,255,255,0)');
    core.addColorStop(0.42, rgba(colB, useDark ? 0.55 : 0.30));
    core.addColorStop(0.50, useDark ? 'rgba(255,255,255,0.96)' : rgba(colB, 0.62));
    core.addColorStop(0.58, rgba(colB, useDark ? 0.55 : 0.30));
    core.addColorStop(1.00, 'rgba(255,255,255,0)');
    g.strokeStyle = core;
    g.lineWidth = 1.05;
    g.beginPath();
    g.moveTo(40, cy);
    g.lineTo(W - 40, cy);
    g.stroke();

    // 双侧轻盈变形镜片幽灵环
    g.strokeStyle = rgba(colB, useDark ? 0.24 : 0.12);
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(W * 0.33, cy, 11, 5.5, 0, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.ellipse(W * 0.67, cy, 8.5, 4.2, 0, 0, Math.PI * 2);
    g.stroke();
    return c;
  };

  const needle = mkNeedle(c1, c2, '#818CF8');
  const needleWarm = mkNeedle('#F59E0B', '#FEF3C7', '#F43F5E');
  const bokeh = mkBokeh(c1, c2);
  const visorCaustic = mkVisorCaustic(c1, c2);
  const nebula = mkNebula(c1, c2);
  const lensingArc = mkLensingArc(c1, c2);
  const anamorphic = mkAnamorphic(c1, c2);
  if (!needle || !bokeh) {
    disposeCanvas(needle); disposeCanvas(needleWarm); disposeCanvas(bokeh);
    disposeCanvas(visorCaustic); disposeCanvas(nebula); disposeCanvas(lensingArc); disposeCanvas(anamorphic);
    return null;
  }
  return {
    beam: needle, beamWarm: needleWarm, needle, needleWarm,
    bokeh, glare: visorCaustic, visorCaustic, nebula, lensingArc, anamorphic,
    bw: 256, bh: 28, kw: 128, kh: 20, gw: 280, gh: 72, nw: 320, lw: 220, lh: 80, aw: 420, ah: 36,
  };
}

function ensureWarpOptBundle(c1, c2) {
  const dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
  const key = c1 + '|' + c2 + '@' + dpr + '|' + (state.dark ? 'd' : 'l');
  if (warpOptBundle && warpOptKey === key) return warpOptBundle;
  disposeWarpOptBundle();
  warpOptBundle = buildWarpOpticalSprites(c1, c2, dpr, state.dark);
  warpOptKey = warpOptBundle ? key : '';
  return warpOptBundle;
}

/* ══════════ 第一人称实体曲面宇航员头盔 / 龙飞船穹顶舷窗开孔（离屏级缓存，静息 0ms 开销）══════════
   采用太空工业设计（SpaceX Crew Dragon 穹顶 /《地心引力》EVA 头盔 POV）：
   - 95% 以上视野完全敞开，绝不遮挡侧栏、对话与输入控件
   - 四角与极窄外缘形成近眼失焦的哑光碳钛曲面内檐，沿真实曲率带 1.2px 方向性拉丝钛金倒角微光（零荧光硬框）
   - 倒角内侧 6px 处带极细双层石英玻璃弯月折射微光，跃迁时随虫洞能量自然亮起 */
function traceCupolaPath(g, W, H, inset, browDip, cornerR, leftInset, keepPath) {
  const x0 = typeof leftInset === 'number' ? leftInset : inset;
  const x1 = W - inset;
  const y0 = inset, y1 = H - inset;
  const r = Math.min(cornerR, (x1 - x0) * 0.22, (y1 - y0) * 0.28);
  const cx = W * 0.5;
  const cy = H * 0.5;
  const sideBow = Math.min(6, W * 0.004);

  if (!keepPath) g.beginPath();
  g.moveTo(x0 + r, y0);
  if (typeof g.quadraticCurveTo === 'function') {
    // 顶部头盔眉弓极轻下弧
    g.quadraticCurveTo(cx, y0 + browDip, x1 - r, y0);
    // 右上曲面舷窗圆角
    g.quadraticCurveTo(x1, y0, x1, y0 + r);
    // 右缘微曲
    g.quadraticCurveTo(x1 - sideBow, cy, x1, y1 - r);
    // 右下曲面圆角
    g.quadraticCurveTo(x1, y1, x1 - r, y1);
    // 底部头盔下颌极轻上弧（收轻振幅，绝不压住底部 performanceUsage 状态栏）
    g.quadraticCurveTo(cx, y1 - browDip * 0.45, x0 + r, y1);
    // 左下曲面圆角
    g.quadraticCurveTo(x0, y1, x0, y1 - r);
    // 左缘极轻微曲（避让 DSH 原生最左侧白色大纲刻度条）
    g.quadraticCurveTo(x0 + Math.min(2, sideBow * 0.4), cy, x0, y0 + r);
    // 左上曲面圆角
    g.quadraticCurveTo(x0, y0, x0 + r, y0);
  } else {
    g.rect(x0, y0, x1 - x0, y1 - y0);
  }
  g.closePath();
}

function renderVisorAperture(W, H, anchorKey, warpEnv) {
  if (!visorCanvas || !visorCtx || W < 32 || H < 32) return;
  const dark = state.dark;
  const mode = (state.config && state.config.visorMode) || 'cupola';
  const wBucket = warpEnv > 0.02 ? Math.round(clamp01(warpEnv) * 10) : 0;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const key = W + 'x' + H + '@' + dpr + '|' + (dark ? 'd' : 'l') + '|' + mode + '|' + (anchorKey || 'leo') + '|' + wBucket;
  if (key === visorApertureKey) return;
  visorApertureKey = key;

  const pw = Math.max(1, Math.round(W * dpr));
  const ph = Math.max(1, Math.round(H * dpr));
  if (visorCanvas.width !== pw || visorCanvas.height !== ph) {
    visorCanvas.width = pw;
    visorCanvas.height = ph;
  }
  const g = visorCtx;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  // 隐形微光（subtle）或纯深空（off）或浅色模式下，不绘制实体碳钛外框
  if (!dark || mode !== 'cupola') return;

  const a = ANCHORS[anchorKey] || ANCHORS.leo;
  const c1 = a.dark, c2 = a.dark2;
  const narrow = W < 768;
  const inset = narrow ? 3 : 6;
  const leftSafe = narrow ? 2 : 2.5; // 左侧保留超窄安全余量，绝不压挡原生左侧大纲刻度条
  const browDip = narrow ? 3 : 6;
  const cornerR = Math.max(30, Math.min(62, Math.min(W, H) * 0.072));
  const wLift = wBucket / 10;

  // 1. 近眼失焦的哑光碳纤维/阳极黑钛头盔内檐遮罩（keepPath=true 保证 evenodd 仅填充外圈壳体，中央 100% 透明！）
  g.save();
  g.beginPath();
  g.rect(-20, -20, W + 40, H + 40);
  traceCupolaPath(g, W, H, inset, browDip, cornerR, leftSafe, true);
  const shellGrd = g.createLinearGradient(0, 0, W, H);
  shellGrd.addColorStop(0.0, 'rgba(6,7,11,0.96)');
  shellGrd.addColorStop(0.5, 'rgba(3,4,7,0.98)');
  shellGrd.addColorStop(1.0, 'rgba(7,8,12,0.96)');
  g.fillStyle = shellGrd;
  if (typeof g.fill === 'function') {
    try { g.fill('evenodd'); } catch (e) { g.fill(); }
  }
  g.restore();

  // 2. 紧贴内檐的近眼柔和景深阴影（模拟厚航天器舷窗壁的内凹厚度）
  g.save();
  traceCupolaPath(g, W, H, inset, browDip, cornerR, leftSafe, false);
  g.strokeStyle = 'rgba(0,0,0,0.68)';
  g.lineWidth = narrow ? 6 : 10;
  g.filter = 'blur(5px)';
  g.stroke();
  g.restore();

  // 3. 1.2px 方向性拉丝钛金内倒角高光（仅在朝向当前天体的弧段映出微弱金属切面，绝不发荧光）
  g.save();
  traceCupolaPath(g, W, H, inset + 0.6, browDip, cornerR, leftSafe + 0.5, false);
  const bevelGrd = (anchorKey === 'leo')
    ? g.createLinearGradient(W * 0.5, H, W * 0.5, 0)
    : g.createLinearGradient(W, 0, 0, H);
  bevelGrd.addColorStop(0.00, rgba(c2, 0.16 + 0.18 * wLift));
  bevelGrd.addColorStop(0.28, 'rgba(226,232,240,' + (0.13 + 0.12 * wLift).toFixed(3) + ')');
  bevelGrd.addColorStop(0.58, 'rgba(255,255,255,0.035)');
  bevelGrd.addColorStop(0.84, rgba(c1, 0.08 + 0.12 * wLift));
  bevelGrd.addColorStop(1.00, 'rgba(255,255,255,0.05)');
  g.strokeStyle = bevelGrd;
  g.lineWidth = 1.15;
  g.stroke();
  g.restore();

  // 4. 曲面石英玻璃 6px 内缩弯月折射细丝（赋予真实 12mm 厚玻璃的光学边缘层深）
  g.save();
  traceCupolaPath(g, W, H, inset + 6.5, browDip + 1.5, Math.max(24, cornerR - 5), leftSafe + 5.5, false);
  const glassGrd = g.createLinearGradient(W * 0.85, 0, W * 0.15, H);
  glassGrd.addColorStop(0.00, 'rgba(240,248,255,' + (0.08 + 0.16 * wLift).toFixed(3) + ')');
  glassGrd.addColorStop(0.22, rgba(c2, 0.05 + 0.14 * wLift));
  glassGrd.addColorStop(0.50, 'rgba(255,255,255,0)');
  glassGrd.addColorStop(0.78, rgba(c1, 0.04 + 0.10 * wLift));
  glassGrd.addColorStop(1.00, 'rgba(226,238,252,' + (0.06 + 0.10 * wLift).toFixed(3) + ')');
  g.strokeStyle = glassGrd;
  g.lineWidth = 0.85;
  g.stroke();
  g.restore();
}

/* 第一人称曲面头盔 / 飞船舷窗玻璃光学微光（WebGL 激活时交由 GPU 菲涅尔+卡冈图雅着色彩管线，2D 仅兜底） */
function drawVisorHud(W, H, now, intensity, parX, parY, thrust, holeOpts) {
  if (!state.dark || intensity <= 0.05) {
    renderVisorAperture(W, H, visualAnchorKey(), 0);
    return;
  }
  const ak = visualAnchorKey();
  const a = ANCHORS[ak] || ANCHORS.leo;
  const warpEnv = (state.warpPhase === 'warp') ? 0.85 : (state.warpPhase === 'charge' || state.warpPhase === 'snap' ? 0.42 : 0);
  renderVisorAperture(W, H, ak, warpEnv);

  // 静息态同步驱动 WebGL 曲面玻璃菲涅尔微光与卡冈图雅黑洞（跃迁期间由 drawWarpShip 统一驱动，避免每帧双绘）
  if (!state.warpShipT0 && renderWebGLWarp(W, H, now, 0, 0, 1, a.dark, a.dark2, intensity, parX, parY, holeOpts)) {
    return;
  }
  if (state.quality < 1) return;
  const bundle = ensureWarpOptBundle(a.dark, a.dark2);
  if (!bundle || !bundle.visorCaustic) return;

  const ox = state.reduced ? 0 : -(parX || 0) * 20;
  const oy = state.reduced ? 0 : -(parY || 0) * 14;
  const baseA = clamp01((0.16 + warpEnv * 0.20) * Math.min(1.1, intensity));

  ctx2d.save();
  ctx2d.globalCompositeOperation = 'lighter';
  ctx2d.globalAlpha = baseA;
  const gw = Math.min(W * 0.40, 460);
  const gh = gw * (bundle.gh / bundle.gw);
  ctx2d.translate(W * 0.73 + ox, H * 0.044 + oy);
  ctx2d.rotate(0.09);
  ctx2d.drawImage(bundle.visorCaustic, -gw * 0.5, -gh * 0.5, gw, gh);
  ctx2d.restore();
  ctx2d.globalAlpha = 1;
  ctx2d.globalCompositeOperation = 'source-over';
}

function triggerWarpShip(now, dir, anchorKey) {
  if (!state.on || state.reduced || !state.config.warp || state.config.fps === 0) {
    state.warpShipT0 = 0;
    state.warpShipDir = 0;
    state.warpPhase = 'idle';
    state.shipVisible = false;
    syncWarpingAttr('');
    return;
  }
  state.warpShipT0 = now || perfNow();
  state.warpShipDir = dir >= 0 ? 1 : -1;
  state.warpShipAnchor = anchorKey || visualAnchorKey();
  state.warpPhase = 'charge';
  state.shipVisible = false;
  syncWarpingAttr('charge');
}

function resetWarpShip() {
  state.warpShipT0 = 0;
  state.warpShipDir = 0;
  state.warpPhase = 'idle';
  state.shipVisible = false;
  state.arrivalRippleT0 = 0;
  syncWarpingAttr('');
}

/* 高反差 HDR 量子虫洞四周跃迁（1350ms：纯黑深空底 + 外环涡丝 + 爱因斯坦弯弧 + 52 道色散星光光针 + 变形镜头闪光） */
function drawWarpShip(W, H, now, intensity, hx, hy, parX, parY, holeOpts) {
  if (!state.warpShipT0 || !state.config.warp || state.reduced) {
    state.warpShipT0 = 0;
    state.warpPhase = 'idle';
    state.shipVisible = false;
    syncWarpingAttr('');
    return;
  }
  if (now < state.warpShipT0) state.warpShipT0 = now;
  const u = (now - state.warpShipT0) / WARP_SHIP_MS;
  if (u >= 1) {
    state.warpShipT0 = 0;
    state.warpShipDir = 0;
    state.warpPhase = 'idle';
    state.shipVisible = false;
    syncWarpingAttr('');
    return;
  }

  const dark = state.dark;
  const q = state.quality;
  const isUp = state.warpShipDir >= 0;
  const ak = state.warpShipAnchor || visualAnchorKey();
  const a = ANCHORS[ak] || ANCHORS.leo;
  const c1 = dark ? a.dark : a.light;
  const c2 = dark ? a.dark2 : a.light2;
  const visInt = Math.max(0.88, intensity);

  let phase = 'warp';
  let env = 0;
  if (u < 0.18) {
    phase = 'charge';
    const t1 = u / 0.18;
    env = 0.34 * easeOutCubic(t1);
  } else if (u < 0.76) {
    phase = 'warp';
    const t2 = (u - 0.18) / 0.58;
    const ramp = Math.min(1, t2 / 0.18);
    const tail = t2 > 0.80 ? clamp01(1 - (t2 - 0.80) / 0.20) : 1;
    env = (0.34 + 0.66 * easeOutCubic(ramp)) * (0.42 + 0.58 * tail);
  } else {
    phase = 'snap';
    const t3 = (u - 0.76) / 0.24;
    env = 0.48 * Math.pow(1 - t3, 2.2);
  }

  state.warpPhase = phase;
  state.shipVisible = false;
  syncWarpingAttr(phase);
  renderVisorAperture(W, H, ak, env);

  // 优先走原生 WebGL GPU 3D 体积虫洞 + 卡冈图雅黑洞统一管线；成功时跳过 2D 平面光针
  if (dark && renderWebGLWarp(W, H, now, env, u, state.warpShipDir, c1, c2, visInt, parX, parY, holeOpts)) {
    return;
  }

  const bundle = ensureWarpOptBundle(c1, c2);
  if (!bundle) return;

  const vx = W * 0.52 + (parX || 0) * 26;
  const vy = H * 0.46 + (parY || 0) * 18;
  const rx = W * 0.50;
  const ry = H * 0.50;

  ctx2d.save();
  ctx2d.globalCompositeOperation = dark ? 'lighter' : 'source-over';

  // 1. 极克制的外环虫洞旋臂涡丝（仅贴合极外缘，保持深空绝对纯黑丝绒高反差）
  if (dark && bundle.nebula && env > 0.06) {
    const baseD = Math.hypot(W, H) * 1.02;
    const zoom1 = isUp ? (0.94 + 0.20 * easeOutCubic(u)) : (1.14 - 0.18 * easeOutCubic(u));
    ctx2d.save();
    ctx2d.translate(vx, vy);
    ctx2d.rotate((isUp ? 1 : -1) * (0.14 + u * 0.38));
    ctx2d.globalAlpha = clamp01(env * 0.22 * visInt);
    const d1 = baseD * zoom1;
    ctx2d.drawImage(bundle.nebula, -d1 * 0.5, -d1 * 0.5, d1, d1);
    ctx2d.restore();
  }

  // 2. 爱因斯坦引力透镜弯曲光弧（8 道锐利弯光在视口四周 72%..96% 折射展开，打破平面直线感）
  if (dark && q >= 1 && bundle.lensingArc && env > 0.08) {
    const arcCount = q >= 2 ? LENSING_ARC_COUNT : 5;
    for (let i = 0; i < arcCount; i++) {
      const b = i * 4;
      const a0 = lensingArcs[b] + u * lensingArcs[b + 3];
      const rMul = lensingArcs[b + 1] * (isUp ? (0.92 + 0.22 * easeOutCubic(u)) : (1.14 - 0.20 * easeOutCubic(u)));
      const sMul = lensingArcs[b + 2];
      const ax = vx + Math.cos(a0) * rx * rMul;
      const ay = vy + Math.sin(a0) * ry * rMul;
      const aw = (160 + 135 * env) * sMul;
      const ah = aw * (bundle.lh / bundle.lw);
      ctx2d.save();
      ctx2d.translate(ax, ay);
      ctx2d.rotate(a0 + Math.PI * 0.5);
      ctx2d.globalAlpha = clamp01(env * 0.48 * visInt);
      ctx2d.drawImage(bundle.lensingArc, -aw * 0.5, -ah * 0.5, aw, ah);
      ctx2d.restore();
    }
  }

  // 3. 52 道高反差色散星光光针（指数透视加速：严格在 0.54..1.48 四周环形视场中呼啸掠过，100% 落入可视边缘）
  const needleImg = (isUp || !bundle.needleWarm) ? bundle.needle : bundle.needleWarm;
  const needleCount = q >= 2 ? NEEDLE_COUNT : (q === 1 ? 30 : 16);
  const travel = u * (isUp ? 1.85 : 1.50);

  for (let i = 0; i < needleCount; i++) {
    const b = i * 5;
    const ang = warpNeedles[b];
    const ringR = warpNeedles[b + 1];
    const zPh = warpNeedles[b + 2];
    const spd = warpNeedles[b + 3];
    const sMul = warpNeedles[b + 4];

    let p = (zPh + travel * spd) % 1;
    if (p < 0) p += 1;
    if (!isUp) p = 1 - p;

    const expP = Math.pow(p, 2.05);
    const rNorm = 0.52 + expP * (0.72 + ringR * 0.28);
    const px = vx + Math.cos(ang) * rx * rNorm;
    const py = vy + Math.sin(ang) * ry * rNorm;
    if (px < -240 || px > W + 240 || py < -240 || py > H + 240) continue;

    // 淡入（保护中央 52% 阅读圣域）→ 四周高速高对比爆亮 → 掠出头盔边沿淡出
    const fadeIn = clamp01(p / 0.24);
    const fadeOut = clamp01((1 - p) / 0.16);
    const radialEnv = fadeIn * fadeOut;
    const al = clamp01((0.36 + 0.64 * expP) * radialEnv * env * (dark ? 0.94 : 0.40) * visInt);
    if (al <= 0.02) continue;

    const len = (88 + 245 * expP * (0.40 + 0.60 * env)) * (0.74 + 0.36 * sMul);
    const thick = (7.5 + 14.5 * expP * sMul) * (0.76 + 0.24 * env);

    ctx2d.save();
    ctx2d.translate(px, py);
    ctx2d.rotate(isUp ? ang : ang + Math.PI);
    ctx2d.globalAlpha = al;
    ctx2d.drawImage(needleImg, -len * 0.58, -thick * 0.5, len, thick);
    ctx2d.restore();
  }

  // 4. 36 颗变形镜头失焦散景星痕（补充前中景立体纵深，同样严格贴合四周视场）
  if (q >= 1) {
    const bokehCount = q >= 2 ? BOKEH_TRAIL_COUNT : 20;
    for (let i = 0; i < bokehCount; i++) {
      const b = i * 5;
      const ang = bokehTrails[b];
      const ringR = bokehTrails[b + 1];
      const zPh = bokehTrails[b + 2];
      const spd = bokehTrails[b + 3];
      const sMul = bokehTrails[b + 4];

      let p = (zPh + travel * 1.25 * spd) % 1;
      if (p < 0) p += 1;
      if (!isUp) p = 1 - p;

      const expP = Math.pow(p, 1.95);
      const rNorm = 0.56 + expP * (0.70 + ringR * 0.26);
      const px = vx + Math.cos(ang) * rx * rNorm;
      const py = vy + Math.sin(ang) * ry * rNorm;
      if (px < -160 || px > W + 160 || py < -160 || py > H + 160) continue;

      const fadeIn = clamp01(p / 0.22);
      const fadeOut = clamp01((1 - p) / 0.16);
      const al = clamp01((0.34 + 0.66 * expP) * fadeIn * fadeOut * env * (dark ? 0.82 : 0.34) * visInt);
      if (al <= 0.02) continue;

      const len = (48 + 130 * expP * env) * sMul;
      const thick = (5.5 + 8.5 * expP * sMul);

      ctx2d.save();
      ctx2d.translate(px, py);
      ctx2d.rotate(isUp ? ang : ang + Math.PI);
      ctx2d.globalAlpha = al;
      ctx2d.drawImage(bundle.bokeh, -len * 0.60, -thick * 0.5, len, thick);
      ctx2d.restore();
    }
  }

  // 6. Panavision 65mm IMAX 水平变形镜头闪光（跃迁起跳与出舱瞬间轻掠天体视平线）
  if (dark && q >= 1 && bundle.anamorphic) {
    let fA = 0;
    if (u > 0.15 && u < 0.40) fA = Math.sin(clamp01((u - 0.15) / 0.25) * Math.PI) * 0.46;
    else if (u > 0.72 && u < 0.92) fA = Math.sin(clamp01((u - 0.72) / 0.20) * Math.PI) * 0.38;
    if (fA > 0.01) {
      const fx = W * hx, fy = H * hy;
      const fw = Math.min(W * 0.80, 920) * (0.78 + 0.34 * fA);
      const fh = fw * (bundle.ah / bundle.aw) * 0.88;
      ctx2d.save();
      ctx2d.globalAlpha = clamp01(fA * visInt);
      ctx2d.drawImage(bundle.anamorphic, fx - fw * 0.5, fy - fh * 0.5, fw, fh);
      ctx2d.restore();
    }
  }

  // 7. 阶段三：极细高锐度光学减速激波环（纯细环描边，绝不整屏 fillRect 泛白）
  if (u >= 0.74 && dark && q >= 1) {
    const su = (u - 0.74) / 0.26;
    const ease = easeOutCubic(su);
    const rRing = Math.hypot(W, H) * (0.34 + 0.34 * ease);
    const sA = clamp01((1 - su) * (1 - su) * 0.36 * visInt);
    if (sA > 0.01) {
      ctx2d.save();
      ctx2d.globalAlpha = sA;
      ctx2d.strokeStyle = isUp ? c2 : '#FDE68A';
      ctx2d.lineWidth = 2.0 * (1 - su * 0.5);
      ctx2d.beginPath();
      ctx2d.ellipse(vx, vy, rRing, rRing * (H / Math.max(1, W)) * 1.15, 0, 0, Math.PI * 2);
      ctx2d.stroke();
      ctx2d.globalAlpha = sA * 0.42;
      ctx2d.strokeStyle = c1;
      ctx2d.lineWidth = 6.0 * (1 - su * 0.4);
      ctx2d.beginPath();
      ctx2d.ellipse(vx, vy, rRing * 0.992, rRing * (H / Math.max(1, W)) * 1.14, 0, 0, Math.PI * 2);
      ctx2d.stroke();
      ctx2d.restore();
    }
  }

  ctx2d.restore();
  ctx2d.globalAlpha = 1;
  ctx2d.globalCompositeOperation = 'source-over';
}

/* ══════════ 长任务抵港单圈轻波纹（>=6s 任务完成，700ms，alpha <= 0.28）══════════ */
function drawArrivalRipple(cx, cy, ringR, now, intensity) {
  if (!state.arrivalRippleT0 || state.reduced) {
    state.arrivalRippleT0 = 0;
    return;
  }
  if (now < state.arrivalRippleT0) state.arrivalRippleT0 = now;
  const u = (now - state.arrivalRippleT0) / ARRIVAL_RIPPLE_MS;
  if (u >= 1) {
    state.arrivalRippleT0 = 0;
    return;
  }
  const ak = visualAnchorKey();
  const a = ANCHORS[ak] || ANCHORS.deep;
  const col = state.dark ? a.dark2 : a.light2;
  const r = ringR * (0.85 + 2.35 * easeOutCubic(u));
  const al = 0.28 * (1 - u) * (1 - u) * intensity;

  ctx2d.save();
  ctx2d.globalCompositeOperation = state.dark ? 'lighter' : 'multiply';
  ctx2d.globalAlpha = clamp01(al);
  ctx2d.strokeStyle = col;
  ctx2d.lineWidth = 1.35;
  ctx2d.beginPath();
  ctx2d.arc(cx, cy, r, 0, Math.PI * 2);
  ctx2d.stroke();
  ctx2d.restore();
  ctx2d.globalAlpha = 1;
  ctx2d.globalCompositeOperation = 'source-over';
}
