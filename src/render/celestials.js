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
  const scale = W < 768 ? 0.78 : 1;
  const ringR = Math.min(W, H) * 0.115 * scale;
  const dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
  const dk = state.dark ? 'd' : 'l';
  if (anchor === 'moon') {
    const r = Math.max(84, Math.round(Math.min(W, H) * 0.28 * scale));
    const size = Math.ceil(r * 2.4);
    return { key: 'moon:' + size + '@' + dpr + '|' + dk, build: () => buildMoonBundle(r, size, dpr) };
  }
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
  if (anchor !== 'moon' && anchor !== 'sun' && anchor !== 'deep' && anchor !== 'horizon') return;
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

/* ───────── 01 近地轨道（leo）极光薄纱与低轨卫星划过 ───────── */
function drawLeoAtmosphere(W, H, now, intensity, parX, parY) {
  const dark = state.dark;
  const q = state.quality;
  if (q <= 0) return;
  const baseA = clamp01(intensity);
  const pulse = state.reduced ? 0.72 : (0.62 + 0.38 * Math.sin(now / 5400));
  const arcTopY = H - H * 0.065;

  // 1. 柔和极光薄纱（贴合地球弧光上方，极低存在感不抢正文）
  ctx2d.save();
  ctx2d.globalCompositeOperation = dark ? 'lighter' : 'multiply';
  const aCol = dark ? '#2DD4BF' : LIGHT_OBS.aurora;
  const aCol2 = dark ? '#38BDF8' : ANCHORS.leo.light;
  const gx = W * 0.34 + parX * 2.5;
  const gy = arcTopY - 26 + parY * 2.5;
  const grd = ctx2d.createRadialGradient(gx, gy, 8, gx, gy, W * 0.28);
  grd.addColorStop(0.00, rgba(aCol, (dark ? 0.14 : 0.10) * pulse));
  grd.addColorStop(0.45, rgba(aCol2, (dark ? 0.08 : 0.06) * pulse));
  grd.addColorStop(1.00, rgba(aCol2, 0));
  ctx2d.globalAlpha = baseA;
  ctx2d.fillStyle = grd;
  ctx2d.beginPath();
  ctx2d.ellipse(gx, gy, W * 0.28, 46, -0.06, 0, Math.PI * 2);
  ctx2d.fill();
  ctx2d.restore();

  // 2. 低轨卫星/空间站反光微点（22s 匀速掠过，reduced/Q0 停绘）
  if (!state.reduced && q >= 1) {
    const u = (now % 22000) / 22000;
    const vis = Math.sin(u * Math.PI);
    const sx = W * (0.14 + u * 0.72) + parX * 4;
    const sy = arcTopY - 34 - Math.sin(u * Math.PI) * 28 + parY * 4;
    ctx2d.save();
    ctx2d.globalAlpha = clamp01(vis * baseA * (dark ? 0.78 : 0.65));
    const tailGrd = ctx2d.createLinearGradient(sx - 12, sy + 2, sx, sy);
    tailGrd.addColorStop(0, rgba(dark ? '#E0F7FF' : LIGHT_OBS.sat, 0));
    tailGrd.addColorStop(1, rgba(dark ? '#E0F7FF' : LIGHT_OBS.sat, 0.85));
    ctx2d.strokeStyle = tailGrd;
    ctx2d.lineWidth = 1.1;
    ctx2d.beginPath(); ctx2d.moveTo(sx - 12, sy + 2); ctx2d.lineTo(sx, sy); ctx2d.stroke();
    ctx2d.fillStyle = dark ? '#FFFFFF' : LIGHT_OBS.sat;
    ctx2d.beginPath(); ctx2d.arc(sx, sy, 1.35, 0, Math.PI * 2); ctx2d.fill();
    ctx2d.restore();
  }
}

/* ───────── 02 月球轨道（moon）紧凑离屏立体弯月弧 + 地球反照与月海暗影 ───────── */
function buildMoonBundle(r, size, dpr) {
  const dark = state.dark;
  const limb = makeLayer(size, dpr);
  if (!limb) return null;
  const g = limb.g;
  const cx = size * 0.36;
  const cy = size * 0.76;

  // 1. 柔和地球反照外晕
  const halo = g.createRadialGradient(cx, cy, r * 0.86, cx, cy, r * 1.24);
  halo.addColorStop(0, rgba(dark ? '#A5F3FC' : '#0E7490', dark ? 0.16 : 0.12));
  halo.addColorStop(0.5, rgba(dark ? '#60A5FA' : '#3B82F6', dark ? 0.08 : 0.06));
  halo.addColorStop(1, rgba(dark ? '#60A5FA' : '#3B82F6', 0));
  g.fillStyle = halo;
  g.beginPath(); g.arc(cx, cy, r * 1.24, 0, Math.PI * 2); g.fill();

  // 2. 月球本体阴影面（地球反照立体灰蓝）
  g.save();
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
  const faceGrd = g.createRadialGradient(cx + r * 0.32, cy - r * 0.56, r * 0.12, cx, cy, r * 1.05);
  if (dark) {
    faceGrd.addColorStop(0.00, 'rgba(206,222,244,0.22)');
    faceGrd.addColorStop(0.48, 'rgba(120,145,180,0.12)');
    faceGrd.addColorStop(1.00, 'rgba(8,14,28,0.42)');
  } else {
    faceGrd.addColorStop(0.00, 'rgba(255,255,255,0.46)');
    faceGrd.addColorStop(0.45, 'rgba(71,94,132,0.18)');
    faceGrd.addColorStop(1.00, 'rgba(30,45,74,0.34)');
  }
  g.fillStyle = faceGrd;
  g.fillRect(0, 0, size, size);

  // 3. 4 处克制的月海 / 环形山微影
  const craters = [
    [0.24, -0.58, 0.17, 0.11],
    [-0.08, -0.46, 0.22, 0.14],
    [0.44, -0.34, 0.12, 0.09],
    [0.14, -0.26, 0.15, 0.10],
  ];
  g.fillStyle = dark ? 'rgba(14,22,40,0.28)' : 'rgba(27,42,72,0.14)';
  for (const [dx, dy, rx, ry] of craters) {
    g.beginPath();
    g.ellipse(cx + r * dx, cy + r * dy, r * rx, r * ry, -0.35, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  // 4. 冷银明暗界线亮缘弧
  const rimGrd = g.createLinearGradient(cx - r * 0.7, cy - r, cx + r * 0.85, cy - r * 0.2);
  rimGrd.addColorStop(0.00, rgba(dark ? '#E2F1FF' : '#1E3A5F', 0.10));
  rimGrd.addColorStop(0.42, rgba(dark ? '#E2F8FF' : '#0E7490', dark ? 0.68 : 0.58));
  rimGrd.addColorStop(0.82, rgba(dark ? '#A5F3FC' : '#334E7A', dark ? 0.42 : 0.36));
  rimGrd.addColorStop(1.00, rgba(dark ? '#60A5FA' : '#334E7A', 0));
  g.strokeStyle = rimGrd;
  g.lineWidth = 1.8;
  g.beginPath();
  g.arc(cx, cy, r, -Math.PI * 0.72, -Math.PI * 0.08);
  g.stroke();

  return {
    key: 'moon:' + size + '@' + dpr + '|' + (dark ? 'd' : 'l'),
    size, r,
    layers: { limb: limb.c },
  };
}

function drawMoon(B, W, H, intensity, appearA, sz, parX, parY) {
  const L = B.layers;
  if (!L || !L.limb) return;
  const x = -sz * 0.12 + parX * 3.0;
  const y = H - sz * 0.56 + parY * 3.0;
  ctx2d.save();
  ctx2d.globalAlpha = clamp01(intensity * appearA * (state.dark ? 0.82 : 0.88));
  ctx2d.drawImage(L.limb, x, y, sz, sz);
  ctx2d.restore();
}


/* ───────── Medium（sun）日全食轻量经典版：珍珠白/香槟金静谧日冕 + 6 芒钻石星芒 ─────────
   与 Max 黑洞（-22° 斜宽盘、深绯红移、高速涡旋）形成清晰对比；每帧仅 2 次 drawImage。 */
function paintSunStatic(g, mid, r, cGold, cRose, cHot, dark) {
  // 1. 日冕柔光（深色珍珠金，浅色高饱和琥珀/珊瑚星图晕）
  const corona = g.createRadialGradient(mid, mid, r * 0.85, mid, mid, r * 2.25);
  corona.addColorStop(0.00, rgba(cGold, 0));
  corona.addColorStop(0.14, rgba(dark ? cHot : cGold, dark ? 0.36 : 0.44));
  corona.addColorStop(0.36, rgba(cGold, dark ? 0.24 : 0.28));
  corona.addColorStop(0.68, rgba(cRose, dark ? 0.09 : 0.14));
  corona.addColorStop(1.00, rgba(cRose, 0));
  g.fillStyle = corona;
  g.beginPath(); g.arc(mid, mid, r * 2.25, 0, Math.PI * 2); g.fill();

  // 2. 紧贴日缘的两道克制磁环日珥
  g.save();
  g.filter = 'blur(1.5px)';
  g.strokeStyle = rgba(cRose, dark ? 0.58 : 0.62);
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

  // 3. 暗紫黑 / 浅色深墨靛蚀盘（高反差日全食视觉锚点，真实遮挡后方星尘）
  g.fillStyle = dark ? '#08050D' : LIGHT_OBS.sunCore;
  g.beginPath(); g.arc(mid, mid, r * 0.97, 0, Math.PI * 2); g.fill();

  // 4. 内冕亮边（11 点方向最亮）
  const rim = g.createLinearGradient(mid - r, mid - r, mid + r, mid + r);
  rim.addColorStop(0.00, rgba(cHot, dark ? 0.96 : 0.94));
  rim.addColorStop(0.40, rgba(cGold, dark ? 0.68 : 0.78));
  rim.addColorStop(1.00, rgba(cRose, dark ? 0.18 : 0.32));
  g.strokeStyle = rim;
  g.lineWidth = 1.6;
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
  ctx2d.globalAlpha = clamp01(baseA * (0.85 + 0.15 * pulse) * (state.dark ? 1 : 0.88));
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

  // D5. 4 条偶极磁力线回路（深色 0.12 融入深空，浅色 0.22 呈现精密星图质感）
  g.save();
  g.translate(mid, mid);
  g.strokeStyle = rgba(cViolet, dark ? 0.12 : 0.22);
  g.lineWidth = dark ? 0.9 : 1.0;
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
  const dark = state.dark, add = dark ? 'lighter' : 'multiply';
  const lightMul = dark ? 1 : 0.85;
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
  halo.addColorStop(0.24, rgba(cMid, dark ? 0.28 : 0.24));
  halo.addColorStop(0.55, rgba(cOut, dark ? 0.15 : 0.14));
  halo.addColorStop(1.00, rgba(cOut, 0));
  bg.fillStyle = halo;
  bg.beginPath(); bg.arc(mid, mid, r * 2.60, 0, Math.PI * 2); bg.fill();

  // H0. 弯曲时空引力井测地线网格（深色荧光细线 / 浅色铜版星图蚀刻线，逐帧 0 开销）
  {
    bg.save();
    bg.translate(mid, mid);
    const geoCol1 = dark ? cMid : LIGHT_OBS.geodesic;
    const geoCol2 = dark ? cOut : cOut;
    const geoBaseA = dark ? 0.10 : 0.17;
    // 3 圈逐渐向视界收缩的引力等势细环
    for (let k = 0; k < 3; k++) {
      const gr = r * (1.35 + k * 0.48);
      bg.strokeStyle = rgba(k === 0 ? geoCol1 : geoCol2, geoBaseA - k * 0.025);
      bg.lineWidth = dark ? 0.75 : 0.85;
      bg.beginPath(); bg.ellipse(0, 0, gr, gr * 0.42, 0, 0, Math.PI * 2); bg.stroke();
    }
    // 12 条向心折弯的时空测地线（弯曲坠向视界）
    bg.lineWidth = dark ? 0.7 : 0.8;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const x0 = Math.cos(a) * r * 2.55, y0 = Math.sin(a) * r * 1.45;
      const cx1 = Math.cos(a + 0.32) * r * 1.55, cy1 = Math.sin(a + 0.32) * r * 0.95;
      const x1 = Math.cos(a + 0.55) * r * 1.02, y1 = Math.sin(a + 0.55) * r * 1.02;
      const lGrd = bg.createLinearGradient(x0, y0, x1, y1);
      lGrd.addColorStop(0, rgba(geoCol2, 0));
      lGrd.addColorStop(0.55, rgba(geoCol2, dark ? 0.09 : 0.15));
      lGrd.addColorStop(1, rgba(geoCol1, dark ? 0.14 : 0.22));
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
  drawDiskBand(2.42, 16,  0.34, 7);   // 外层深绯红移等离子柔雾盘
  drawDiskBand(1.96, 6.2, 0.68, 2.2); // 中外层琥珀宽翼丝带
  drawDiskBand(1.62, 3.4, 0.86, 1.0); // 中层炽橙主吸积盘
  drawDiskBand(1.38, 1.5, 0.96, 0);   // 内层极细香槟白热高速流丝
  drawDiskBand(1.18, 0.9, 0.88, 0);   // 贴近 ISCO 的发丝级蓝白亮丝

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
  const dark = state.dark, add = dark ? 'lighter' : 'multiply';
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
    ctx2d.globalAlpha = clamp01(baseA * (dark ? 0.55 : 0.62));
    ctx2d.drawImage(L.swirl, -sz / 2, -sz / 2, sz, sz);
    ctx2d.restore();
  }

  // 3. 绝对漆黑 / 浅色深曜石事件视界奇点（实心遮挡后半盘与背景星尘）
  ctx2d.globalCompositeOperation = 'source-over';
  ctx2d.globalAlpha = clamp01(appearA);
  ctx2d.fillStyle = dark ? '#010104' : LIGHT_OBS.bhCore;
  ctx2d.beginPath();
  ctx2d.arc(0, 0, rr * 0.95, 0, Math.PI * 2);
  ctx2d.fill();

  // 4. 蓝白 ISCO 临界光子环 + 左侧多普勒迎面亮斑微闪烁（紧凑 photonSize 方框）
  const shimmer = 0.82 + 0.18 * Math.sin(now * (0.0048 + 0.0032 * tempo));
  const pSz = B.photonSize * s;
  ctx2d.globalCompositeOperation = dark ? 'lighter' : 'source-over';
  ctx2d.globalAlpha = clamp01(baseA * shimmer * (dark ? 1 : 0.86));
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

function drawSignatureCue(P, W, H, now, intensity, parX, parY) {
  const anchor = P.anchor || state.anchorKeys[state.gearIndex] || 'leo';
  if (anchor === 'leo') {
    drawLeoAtmosphere(W, H, now, intensity, parX || 0, parY || 0);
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
  if (now < state.featureAppearT0) state.featureAppearT0 = now;
  const e = easeOutCubic(clamp01((now - state.featureAppearT0) / FEATURE_APPEAR_MS));
  out.a = e;
  out.sz = featureSize * (0.93 + 0.07 * e);
  return out;
}

