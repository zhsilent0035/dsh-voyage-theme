function triggerVisualTransition(prevVisual, nextVisual, toParams) {
  const prevIdx = ANCHOR_ORDER.indexOf(prevVisual);
  const nextIdx = ANCHOR_ORDER.indexOf(nextVisual);
  const dir = nextIdx >= prevIdx ? 1 : -1;
  if (state.on && prevVisual !== nextVisual && !state.reduced && state.config.fps > 0) {
    state.fromParams = state.params ? Object.assign({}, state.params) : paramsForAnchor(prevVisual);
    state.toParams = toParams || paramsForAnchor(nextVisual);
    state.paramT0 = perfNow();
    if (state.config.warp) {
      state.warpT0 = state.paramT0;
      state.warpDir = dir;
      triggerWarpShip(state.paramT0, dir, nextVisual);
    }
    prewarmBundle(nextVisual);
    horizonFlashes.fill(0);
    resetPerf();
  } else if (!state.reduced) {
    state.fromParams = state.toParams = null;
    state.params = steadyParams();
    state.warpT0 = 0;
    resetWarpShip();
  }
}

function applyVisualConfigToDom(cfg) {
  if (!cfg || !document.body) return;
  if (cfg.glass) document.body.setAttribute('data-voyage-glass', '');
  else document.body.removeAttribute('data-voyage-glass');
  document.body.style.setProperty('--voyage-scrim', String(cfg.scrim));
  document.body.setAttribute('data-voyage-visor', cfg.visorMode || 'cupola');
  if (readoutEl) readoutEl.style.display = cfg.readout ? '' : 'none';
}

function updateConfig(patch) {
  const prevLock = state.config.orbitLock;
  const prevAutopilot = state.config.autopilot;
  const prevVisor = state.config.visorMode;
  const prevContextDot = state.config.contextDot;
  const prevVisual = visualAnchorKey();
  const merged = Object.assign({}, state.config, patch);
  // 开启自动领航时若先前锁在某个固定轨道（如 LEO），自动解除锁轨以免视觉与飞船被冻结
  if (!prevAutopilot && patch && patch.autopilot === true && prevLock && patch.orbitLock === undefined) {
    merged.orbitLock = null;
  }
  const next = loadConfig(merged);
  try {
    if (typeof localStorage !== 'undefined' && localStorage.setItem) {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(next));
    }
  } catch (e) { /* noop */ }
  if (!state.on) return next;
  applyVisualConfigToDom(next);
  if (next.visorMode !== prevVisor) {
    visorApertureKey = '';
    renderVisorAperture(window.innerWidth || 0, window.innerHeight || 0, visualAnchorKey(), 0);
  }
  if (next.contextDot !== prevContextDot) {
    syncContextDot(next.contextDot ? state.contextPct : null);
  }
  if (next.orbitLock !== prevLock) {
    const nextVisual = visualAnchorKey();
    triggerVisualTransition(prevVisual, nextVisual, steadyParams());
    applyGearToDom();
  }
  if (!next.autopilot) resetManualLock();
  syncPanel();
  if (next.fps === 0 || state.reduced) { stopLoop(); renderStatic(); }
  else { startLoop(); }
  return next;
}


function setGearCount(count) {
  if (!count || count === state.gearCount) return;
  state.gearCount = count;
  state.anchorKeys = buildAnchorsFor(count);
  state.readoutPrevGear = -1;
  state.readoutPrevVisual = '';
  state.params = null;
}

function setGear(index, animate) {
  if (!state.gearCount) return;
  const prev = state.gearIndex;
  const next = Math.max(0, Math.min(index, state.gearCount - 1));
  state.gearIndex = next;
  // 若已手动视觉锁轨，只更新真实 gearIndex，绝不打断已锁定的视觉天体与跃迁
  if (state.config.orbitLock) {
    applyGearToDom();
    return;
  }
  if (state.on && animate && prev !== next && !state.reduced && state.config.fps > 0) {
    state.fromParams = state.params ? Object.assign({}, state.params) : paramsAtGear(prev);
    state.toParams = paramsAtGear(next);
    state.paramT0 = perfNow();
    if (state.config.warp) {
      state.warpT0 = state.paramT0;
      state.warpDir = next > prev ? 1 : -1;
      triggerWarpShip(state.paramT0, state.warpDir, state.anchorKeys[next] || 'leo');
    }
    prewarmBundle(state.anchorKeys[next]);
    horizonFlashes.fill(0);
    resetPerf();
  } else if (!state.reduced) {
    state.fromParams = state.toParams = null;
    state.params = steadyParams();
    state.warpT0 = 0;
    resetWarpShip();
  }
  if ((state.reduced || state.config.fps === 0) && state.on) renderStatic();
  applyGearToDom();
}


function applySchemeChange(dark) {
  if (dark === state.dark) return;
  state.dark = dark;
  disposeCanvas(arcLayer); arcLayer = null; arcKey = '';
  disposeCanvas(dustLayer); dustLayer = null; dustKey = '';
  disposeCanvas(flareLayer); flareLayer = null; flareKey = '';
  disposeWarpOptBundle();
  disposeAllBundles();
  visorApertureKey = '';
  glIdleKey = '';
  if (starSprites && starSprites.c) disposeCanvas(starSprites.c);
  starSprites = null;
  starSpritesKey = '';
  if (state.on) syncPanel();
  if (state.on && (state.reduced || state.config.fps === 0)) renderStatic();
}

function watchDom() {
  // 若能精准挂载到会话流容器，减少无关子树触发；否则回退到 body
  attachFlowObserver();
  const obs = new MutationObserver(safeObserve(mutations => {
    if (!state.flowContainer || !state.flowContainer.isConnected) {
      attachFlowObserver();
      markEnterNodes(mutations);
    }
    if (!state.canvasDirty && mutationsAddCanvas(mutations)) state.canvasDirty = true;
    scheduleObserveWork();
  }));
  obs.observe(document.body, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ['data-chat-running', 'aria-label', 'data-approval-key', 'inert', 'disabled', 'aria-disabled'],
  });
  state.observers.push(obs);

  const themeObs = new MutationObserver(safeObserve(() => {
    if (state.themeBridgeActive) return;
    applySchemeChange(document.body.hasAttribute('data-ds-dark-theme'));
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
    if (!state.internalSwitchInFlight) {
      state.autopilotManualLock = true;
      if (state.config.effortMemory) {
        const trig = findTrigger();
        const mk = extractModelKey(trig);
        const sk = resolveSessionKey();
        if (mk) {
          recordEffortMemory(sk, mk, texts[idx]);
          state.currentModelKey = mk;
          state.currentSessionKey = sk;
          state.lastMemoryRestoredKey = sk + '|' + mk;
        }
      }
    }
    state.effortCountSeen = items.length;
    setGearCount(items.length);
    setGear(idx, true);
    state.justClickedGear = idx + 1;
    syncReadoutFlags();
    syncPanel();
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
  applyVisualConfigToDom(state.config);
  for (const row of document.querySelectorAll('[data-chat-flow-key]')) state.seenRows.add(row);
  syncFromControl();
  if (!state.gearCount) { setGearCount(4); setGear(0, false); }
  applyGearToDom();
  watchDom();
  attachAutopilot();
  on(window, 'resize', onResize);
  if (canvas) {
    on(canvas, 'contextlost', onContextLost);
    on(canvas, 'contextrestored', onContextRestored);
  }
  if (glCanvas) {
    on(glCanvas, 'webglcontextlost', e => {
      if (e && e.preventDefault) e.preventDefault();
      glContextLost = true;
      glIdleKey = '';
    });
    on(glCanvas, 'webglcontextrestored', () => {
      glContextLost = false;
      glCtx = null; glProg = null; glBuf = null; glLoc = null; glFailed = false; glIdleKey = '';
      initWebGLWarp(glCanvas);
    });
  }
  on(window, 'blur', onBlur);
  on(window, 'focus', onFocus);
  /* 舷窗视差 + Raycast/Linear 风格光标镜面微光：合并在同一被动监听中，零额外 DOM 与空闲开销 */
  on(window, 'mousemove', e => {
    const W = window.innerWidth || 1, H = window.innerHeight || 1;
    state.mx = Math.max(-1, Math.min(1, (e.clientX / W) * 2 - 1));
    state.my = Math.max(-1, Math.min(1, (e.clientY / H) * 2 - 1));
    if (!state.dark || state.reduced || !state.config.glass) return;
    const updSpot = el => {
      if (!el || !el.style || typeof el.getBoundingClientRect !== 'function') return;
      const r = el.getBoundingClientRect();
      if (!r || r.width < 16 || r.height < 16) return;
      if (e.clientX < r.left - 120 || e.clientX > r.right + 120 || e.clientY < r.top - 120 || e.clientY > r.bottom + 120) return;
      el.style.setProperty('--voyage-spot-x', Math.round(e.clientX - r.left) + 'px');
      el.style.setProperty('--voyage-spot-y', Math.round(e.clientY - r.top) + 'px');
    };
    if (state.composerEl) updSpot(state.composerEl);
    if (panelEl && !panelEl.hasAttribute('hidden')) updSpot(panelEl);
  }, { passive: true });
  // 点面板外部或按 Escape 键瞬间收起控制台（capture 阶段，且不吞掉事件）
  on(document, 'click', e => {
    if (!panelEl || panelEl.hasAttribute('hidden') || state.internalSwitchInFlight) return;
    const t = e && e.target;
    if (panelEl.contains(t) || (readoutEl && readoutEl.contains(t)) || (autoHudEl && autoHudEl.contains(t))) return;
    togglePanel(false);
  }, true);
  on(document, 'keydown', e => {
    if (!panelEl || panelEl.hasAttribute('hidden')) return;
    if (e && e.key === 'Escape') togglePanel(false);
  }, true);
  on(document, 'visibilitychange', onVisibility);
  on(window, 'beforeunload', () => { flushDraftSave(); });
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
  clearTimeout(state.readoutTimer); state.readoutTimer = 0;
  for (const obs of state.observers) obs.disconnect();
  state.observers = [];
  state.flowObserver = null;
  for (const [el, type, fn, opts] of state.listeners) el.removeEventListener(type, fn, opts);
  state.listeners = [];
  if (canvas) { canvas.remove(); canvas = null; ctx2d = null; }
  if (overlay) { overlay.remove(); overlay = null; }
  disposeWebGLWarp();
  if (visorCanvas) { disposeCanvas(visorCanvas); visorCanvas = null; visorCtx = null; visorApertureKey = ''; }
  if (visorEl) { visorEl.remove(); visorEl = null; }
  if (readoutEl) { readoutEl.remove(); readoutEl = null; readoutScale = null; readoutDots = []; readoutLayerA = readoutLayerB = null; }
  if (autoHudEl) { autoHudEl.remove(); autoHudEl = null; autoHudText = null; }
  if (panelEl) { panelEl.remove(); panelEl = null; }
  state.panelTitleText = state.panelStatus = state.panelTabBtns = null;
  state.panelIntensityLab = state.panelSlider = state.panelVal = null;
  state.panelScrimLab = state.panelScrimSlider = state.panelScrimVal = null;
  state.panelLightRow = state.panelLightLab = state.panelLightSlider = state.panelLightVal = null;
  state.panelVisorBtns = state.panelOrbitBtns = state.panelPolicyBtns = state.panelBtns = null;
  state.panelMemLab = state.panelMemVal = state.panelMemClearBtn = state.panelSoundTestBtn = state.panelResetBtn = null;
  state.sidebarEl = null;
  state.scrollEl = null;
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
  document.body.removeAttribute('data-voyage-visor');
  document.body.removeAttribute('data-voyage');
  document.body.removeAttribute('data-voyage-generating');
  document.body.removeAttribute('data-voyage-awaiting');
  document.body.removeAttribute('data-voyage-silent-switch');
  document.body.removeAttribute('data-voyage-warping');
  document.body.style.removeProperty('--voyage-line');
  document.body.style.removeProperty('--voyage-scrim');
  state.contextPct = null;
  state.lastContextScan = 0;
  state.lastMemoryRestoredKey = '';
  state.panelTab = 'visual';
  detachThemeBridge();
  detachAutopilot();
  detachDraftSave();
  resetWarpShip();
  disposeAllBundles();
  disposeCanvas(arcLayer); arcLayer = null; arcKey = ''; arcBandH = 0;
  disposeCanvas(dustLayer); dustLayer = null; dustKey = '';
  disposeCanvas(flareLayer); flareLayer = null; flareKey = ''; flareW = 0;
  disposeWarpOptBundle();
  if (starSprites && starSprites.c) disposeCanvas(starSprites.c);
  starSprites = null; starSpritesDark = null; starSpritesKey = '';
  warnedOnce = false;
  state.focused = true;
  state.fpsCap = TARGET_FPS;
  state.quality = 2;
  state.readoutPrevGear = -1;
  state.readoutPrevVisual = '';
  state.generating = false;
  state.generatingStartT0 = 0;
  state.arrivalRippleT0 = 0;
  state.awaitingApproval = false;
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
  // 窗口或侧栏尺寸变更时重新贴靠定位，不粗暴关掉用户正在调节的控制台
  if (panelEl && !panelEl.hasAttribute('hidden')) positionPanel(panelEl);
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
   监听挂在插件 apply 生命周期上而非 disable 清理列表中，确保关闭高对比度后能自动恢复皮肤与 ctx.theme 桥接。 */
let mqForced = null;
let pluginCtx = null;
function onForcedColorsChange(e) {
  const on = !!(e && typeof e.matches === 'boolean' ? e.matches : (mqForced && mqForced.matches));
  if (on && state.on) { warnOnce('系统高对比度模式已开启，远航皮肤自动停用'); disable(); }
  else if (!on && !state.on) {
    enable(pluginCtx);
    attachThemeBridge(pluginCtx, applySchemeChange);
  }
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
  disposeWarpOptBundle();
  disposeAllBundles();
  visorApertureKey = '';
  glIdleKey = '';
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
    scoreDraft: (text, meta) => scoreDraft(text, meta),
    analyzeDraft: (text, meta) => analyzeDraft(text, meta),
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
      resolveComposerCard, resolveSidebarEl, resolveScrollEl, findInputElement,
      isProtectedOpaqueEl, syncAwaitingApproval, syncGenerating,
      effectiveGearIndices, pickAutopilotGear, evaluateAutopilotNow, silentSwitchGear, runFocusGuardNow, visualAnchorKey, syncPanel, readDraftSignals,
      extractModelKey, recordEffortMemory, resolveEffortMemory, clearEffortMemory, tryRestoreEffortMemory,
      notifyCockpitEvent, playChime, parseContextPercent, syncContextDot, scanContextPercent,
      saveDraftForSession, loadDraftForSession, clearDraftForSession, tryRestoreDraft, scheduleDraftSave,
      getBundle, disposeBundle, prewarmBundle, resetPerf, trackFrameCost, mutationsAddCanvas,
      buildRingBundle, buildMoonBundle, buildWarpOpticalSprites,
      GL_WARP_FRAG, initWebGLWarp, renderWebGLWarp, disposeWebGLWarp, renderVisorAperture,
      /* 宿主升级后自查：哪些装饰目标还能靠语义/几何找到，哪些已退化成类名或丢失 */
      report() {
        const tier = (ok, name) => (ok ? name : 'missing');
        const sidebar = state.sidebarEl || resolveSidebarEl();
        const card = resolveComposerCard(findTrigger()) || resolveComposerCard(null);
        const scroll = state.scrollEl || resolveScrollEl();
        const trigger = findTrigger();
        return {
          version: '2.2.0',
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
    pluginCtx = ctx;
    ctx.effect(() => {
      /* 皮肤是纯装饰：任何初始化异常都不该把整个 client entry 打成 failed
         （历史事故：inject:[] 下读 ctx.config 直接让插件整块消失）。 */
      if (!mqForced && typeof window !== 'undefined' && window.matchMedia) {
        mqForced = window.matchMedia('(forced-colors: active)');
      }
      if (mqForced && typeof mqForced.addEventListener === 'function') {
        mqForced.addEventListener('change', onForcedColorsChange);
      }
      try {
        enable(ctx);
      } catch (err) {
        if (typeof console !== 'undefined') console.warn('[voyage-theme] 初始化失败，已放弃挂载：', err);
      }
      return () => {
        if (mqForced && typeof mqForced.removeEventListener === 'function') {
          mqForced.removeEventListener('change', onForcedColorsChange);
        }
        pluginCtx = null;
        disable();
      };
    }, 'voyage-theme: lifecycle');
    attachThemeBridge(ctx, applySchemeChange);
  },
};
