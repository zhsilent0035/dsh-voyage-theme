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
  if (!glCanvas) {
    glCanvas = document.createElement('canvas');
    glCanvas.id = 'voyage-gl';
    glCanvas.setAttribute('aria-hidden', 'true');
    Object.assign(glCanvas.style, {
      position: 'fixed', inset: '0', width: '100vw', height: '100vh',
      pointerEvents: 'none', zIndex: '0',
    });
    insertAtBodyFront(glCanvas, overlay);
    resizeWebGLWarp(window.innerWidth || 0, window.innerHeight || 0);
    initWebGLWarp(glCanvas);
  }
  if (!visorEl) {
    visorEl = document.createElement('div');
    visorEl.id = 'voyage-visor';
    visorEl.setAttribute('aria-hidden', 'true');
    Object.assign(visorEl.style, {
      position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '15',
    });
    visorCanvas = document.createElement('canvas');
    visorCanvas.id = 'voyage-visor-canvas';
    visorCanvas.setAttribute('aria-hidden', 'true');
    Object.assign(visorCanvas.style, {
      position: 'absolute', inset: '0', width: '100%', height: '100%',
      pointerEvents: 'none', display: 'block',
    });
    visorEl.appendChild(visorCanvas);
    visorCtx = visorCanvas.getContext && visorCanvas.getContext('2d');
    visorApertureKey = '';
    document.body.appendChild(visorEl);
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
    const ctxDotEl = document.createElement('span');
    ctxDotEl.className = 'voyage-ctx-dot';
    ctxDotEl.setAttribute('aria-hidden', 'true');
    readoutEl.appendChild(readoutLayerA);
    readoutEl.appendChild(readoutLayerB);
    readoutEl.appendChild(ctxDotEl);
    /* 点铭牌展开「迷你控制台」（滑块 / 开关 / 帧率 / 重置） */
    readoutEl.addEventListener('click', e => {
      if (e && e.stopPropagation) e.stopPropagation();
      togglePanel();
    });
  }
  if (!autoHudEl) {
    autoHudEl = document.createElement('div');
    autoHudEl.id = 'voyage-auto-hud';
    autoHudEl.setAttribute('role', 'status');
    autoHudEl.setAttribute('aria-live', 'polite');
    autoHudEl.style.display = 'none';

    autoHudText = document.createElement('span');
    autoHudText.className = 'vah-text';
    autoHudText.textContent = t('hudReady');

    autoHudEl.appendChild(autoHudText);
    autoHudEl.addEventListener('click', e => {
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
  disposeWarpOptBundle();
  disposeAllBundles();
  resizeWebGLWarp(W, H);
  visorApertureKey = '';
  // 跨屏/跨 DPR 迁移时必须重建 sprite，否则沿用旧 DPR 的位图会糊
  if (starSprites && starSprites.c) disposeCanvas(starSprites.c);
  starSprites = null; starSpritesKey = '';
  for (const s of state.stars) s.init = false;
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
  const narrow = W < 768;
  const hx = narrow ? 0.72 : HOLE_X;
  const hy = narrow ? 0.22 : HOLE_Y;
  const cx = W * (isHorizon ? hx : 0.56);
  const cy = H * (isHorizon ? hy : 0.42);
  const ringR = Math.min(W, H) * 0.115 * (narrow ? 0.78 : 1);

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

  // 跃迁（Warp）超空间星轨拉丝系数：在弹射与隧道中段 (0.18..0.76) 剧烈拉长全屏星点
  let warpAmt = 0;
  if (state.warpT0 && state.config.warp && !state.reduced) {
    const wu = (now - state.warpT0) / WARP_MS;
    if (wu >= 1) { state.warpT0 = 0; state.warpDir = 0; }
    else if (wu > 0.16 && wu < 0.80) {
      warpAmt = Math.sin(Math.PI * clamp01((wu - 0.16) / 0.64));
    }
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

  // 1. 档位标志天体特征（LEO 极光与卫星 / 太阳变形镜头光晕）
  drawSignatureCue(P, W, H, now, intensity, parX, parY);

  // 2. 地球弧光：离屏条带层 + globalAlpha
  const arcOp = P.arc * (dark ? 1 : 0.86) * intensity;
  if (P.e > 0 && arcOp > 0.001) {
    const layer = ensureArcLayer();
    if (layer) {
      ctx2d.globalAlpha = clamp01(arcOp);
      ctx2d.drawImage(layer, parX * 3.5, H - arcBandH + parY * 3.5, W, arcBandH);
      ctx2d.globalAlpha = 1;
    }
  }

  /* 3. 档位标志天体：Moon 立体弯月 / Medium 轻量日全食 / High 量子脉冲星 / Max 卡冈图雅黑洞。
     全部走双 bundle 缓存（getBundle 刷新 featureSize 与 featureAppearT0），
     之后调用 calcAppearInto 拿最新包络，粒子与天体同步 0→1 淡入。 */
  const artPX = W * hx, artPY = H * hy;
  const artAnchor = P.anchor || '';
  let glHoleOpts = null;
  if (artAnchor === 'moon') {
    const spec = bundleSpecFor('moon');
    const B = spec && getBundle(spec.key, spec.build);
    if (B) {
      calcAppearInto(now, appear);
      drawMoon(B, W, H, intensity, appear.a, appear.sz, parX, parY);
    }
  } else if (artAnchor === 'sun') {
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
      if (dark && glWarpReady()) {
        glHoleOpts = {
          active: appear.a,
          cx: cx + parX * 3.5,
          cy: cy + parY * 3.5,
          ringR: B.r * (appear.sz / Math.max(1, B.size)),
          thrust,
        };
      }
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

    // 换档柔和微星尾（轻克制，把视觉主角完全让给柔焦体积光瀑，不再画生硬长直棍）
    if (warpAmt > 0.04) {
      const fx = W * hx, fy = H * hy;
      let wx = drawX - fx, wy = drawY - fy;
      const wd = Math.hypot(wx, wy) || 1;
      wx /= wd; wy /= wd;
      const wLen = (8 + 16 * s.depth) * warpAmt * state.warpDir;
      ctx2d.strokeStyle = streakColor;
      ctx2d.lineWidth = 0.9;
      ctx2d.globalAlpha = clamp01(op * 0.42 * warpAmt);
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

  // 5. 长任务抵港轻波纹 + 第一人称宇航员面罩全息刻度 + 360° 3D 四周跃迁演出
  drawArrivalRipple(artPX + parX * 3.5, artPY + parY * 3.5, ringR, now, intensity);
  drawVisorHud(W, H, now, intensity, parX, parY, thrust, glHoleOpts);
  if (state.warpShipT0) drawWarpShip(W, H, now, intensity, hx, hy, parX, parY, glHoleOpts);
  else {
    state.warpPhase = 'idle';
    state.shipVisible = false;
    syncWarpingAttr('');
  }
}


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
  resetWarpShip();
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

