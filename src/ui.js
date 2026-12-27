/* ══════════ 五、读数行（5 段轨道刻度 + 两层滚动）══════════ */
/* 去序号、去单位后缀：只剩一句英文轨道名，档位靠左侧 5 颗刻度点表示 */
function formatReadout(i) {
  const k = (typeof i === 'string') ? i : state.anchorKeys[i];
  return ANCHOR_LABELS[k] || (ANCHOR_LABELS[ANCHOR_ORDER[i]] || '');
}

/* ══════════ 五之二、迷你控制台（点读数铭牌展开）══════════ */
function syncAutoHud() {
  if (!autoHudEl) return;
  if (!state.config.autopilot) {
    autoHudEl.style.display = 'none';
    autoHudEl.removeAttribute('data-voyage-hud-warp');
    return;
  }
  autoHudEl.style.display = '';
  const now = perfNow();
  const isWarpFlash = state.autopilotWarpFlashT0 > 0 && (now - state.autopilotWarpFlashT0) < 2600;
  if (isWarpFlash) autoHudEl.setAttribute('data-voyage-hud-warp', '1');
  else autoHudEl.removeAttribute('data-voyage-hud-warp');

  if (!autoHudText) return;
  const reason = state.autopilotReasonKey ? t(state.autopilotReasonKey) : state.autopilotReason;
  const tierLab = state.autopilotTier >= 1 ? t('tier' + state.autopilotTier) : '';
  if (state.autopilotManualLock) {
    autoHudText.textContent = t('hudManual');
  } else if (isWarpFlash && reason && state.autopilotTargetLabel) {
    autoHudText.textContent = '\u26A1 ' + t('hudWarp') + ' \u00B7 ' + reason + ' \u2192 ' + state.autopilotTargetLabel;
  } else if (reason && state.autopilotTargetLabel) {
    autoHudText.textContent = (tierLab ? tierLab + ' \u00B7 ' : '') + reason + ' \u2192 ' + state.autopilotTargetLabel;
  } else {
    autoHudText.textContent = t('hudReady');
  }
}

function syncReadoutFlags() {
  if (!readoutEl) return;
  if (state.config.orbitLock) readoutEl.setAttribute('data-voyage-locked', state.config.orbitLock);
  else readoutEl.removeAttribute('data-voyage-locked');
  if (state.config.autopilot) readoutEl.setAttribute('data-voyage-autopilot', state.autopilotManualLock ? 'manual' : 'on');
  else readoutEl.removeAttribute('data-voyage-autopilot');
  syncAutoHud();
}

function setPanelTab(tabKey) {
  const valid = tabKey === 'pilot' || tabKey === 'ambient' ? tabKey : 'visual';
  state.panelTab = valid;
  if (!panelEl) return;
  const tabBtns = state.panelTabBtns || {};
  for (const k of Object.keys(tabBtns)) {
    tabBtns[k].classList.toggle('vp-on', k === valid);
    tabBtns[k].setAttribute('aria-selected', k === valid ? 'true' : 'false');
  }
  const kids = panelEl.children || [];
  for (let i = 0; i < kids.length; i++) {
    const el = kids[i];
    if (!el || !el.dataset || !el.dataset.vpTab) continue;
    if (el.dataset.vpTab === valid) el.removeAttribute('hidden');
    else el.setAttribute('hidden', '');
  }
}

function syncPanel() {
  syncReadoutFlags();
  if (!panelEl) return;
  const cfg = state.config;
  panelEl.setAttribute('aria-label', t('ariaPanel'));
  if (state.panelTitleText) state.panelTitleText.textContent = t('title');
  if (state.panelStatus) {
    let st = '';
    if (cfg.orbitLock) st = t('statusLocked');
    else if (cfg.autopilot) st = state.autopilotManualLock ? t('statusManual') : t('statusAuto');
    state.panelStatus.textContent = st;
    state.panelStatus.style.display = st ? '' : 'none';
  }

  const tabBtns = state.panelTabBtns || {};
  for (const k of Object.keys(tabBtns)) {
    tabBtns[k].textContent = t(tabBtns[k].dataset.i18n);
  }
  setPanelTab(state.panelTab || 'visual');

  if (state.panelIntensityLab) state.panelIntensityLab.textContent = t('intensity');
  if (state.panelSlider) state.panelSlider.value = String(Math.round(cfg.intensity * 100));
  if (state.panelVal) state.panelVal.textContent = Math.round(cfg.intensity * 100) + '%';

  if (state.panelScrimLab) state.panelScrimLab.textContent = t('scrim');
  if (state.panelScrimSlider) state.panelScrimSlider.value = String(Math.round(cfg.scrim * 100));
  if (state.panelScrimVal) state.panelScrimVal.textContent = Math.round(cfg.scrim * 100) + '%';

  if (state.panelLightLab) state.panelLightLab.textContent = t('lightStrength');
  if (state.panelLightRow) state.panelLightRow.style.display = state.dark ? 'none' : '';
  if (state.panelLightSlider) state.panelLightSlider.value = String(Math.round(cfg.lightStrength * 100));
  if (state.panelLightVal) state.panelLightVal.textContent = Math.round(cfg.lightStrength * 100) + '%';

  const visorBtns = state.panelVisorBtns || {};
  for (const k of Object.keys(visorBtns)) {
    visorBtns[k].textContent = t(visorBtns[k].dataset.i18n);
    visorBtns[k].classList.toggle('vp-on', k === cfg.visorMode);
  }

  const orbitBtns = state.panelOrbitBtns || {};
  const activeOrbit = cfg.orbitLock || 'auto';
  for (const key of Object.keys(orbitBtns)) {
    const b = orbitBtns[key];
    b.textContent = t(b.dataset.i18n);
    b.classList.toggle('vp-on', key === activeOrbit);
  }

  const policyBtns = state.panelPolicyBtns || {};
  for (const k of Object.keys(policyBtns)) {
    policyBtns[k].textContent = t(policyBtns[k].dataset.i18n);
    policyBtns[k].classList.toggle('vp-on', k === cfg.autopilotPolicy);
  }

  const btns = state.panelBtns || {};
  for (const key of Object.keys(btns)) {
    btns[key].textContent = t(key);
    btns[key].classList.toggle('vp-on', Boolean(cfg[key]));
  }
  if (state.panelMemLab) state.panelMemLab.textContent = t('memoryLabel');
  if (state.panelMemVal) state.panelMemVal.textContent = memorySummaryText();
  if (state.panelMemClearBtn) state.panelMemClearBtn.textContent = t('memoryClear');
  if (state.panelSoundTestBtn) state.panelSoundTestBtn.textContent = t('soundTest');

  const fpsBtns = panelEl.querySelectorAll('[data-fps]');
  for (let i = 0; i < fpsBtns.length; i++) {
    const f = Number(fpsBtns[i].dataset.fps);
    fpsBtns[i].textContent = f ? t('fps60') : t('fps0');
    fpsBtns[i].classList.toggle('vp-on', f === Number(cfg.fps));
  }
  if (state.panelResetBtn) state.panelResetBtn.textContent = t('reset');
}

function buildPanel() {
  if (panelEl) return panelEl;
  const p = document.createElement('div');
  p.id = 'voyage-panel';
  p.setAttribute('role', 'dialog');
  p.setAttribute('aria-label', t('ariaPanel'));
  p.setAttribute('hidden', '');

  const title = document.createElement('div');
  title.className = 'vp-title';
  const titleText = document.createElement('span');
  titleText.textContent = t('title');
  const statusPill = document.createElement('em');
  statusPill.className = 'vp-status';
  title.appendChild(titleText);
  title.appendChild(statusPill);
  p.appendChild(title);

  // 分段式 3 标签导航栏（视觉 / 领航 / 氛围）
  const tabsBar = document.createElement('div');
  tabsBar.className = 'vp-tabs';
  tabsBar.setAttribute('role', 'tablist');
  const tabBtns = {};
  const TAB_DEFS = [
    ['visual', 'tabVisual'],
    ['pilot', 'tabPilot'],
    ['ambient', 'tabAmbient'],
  ];
  for (const [key, i18nKey] of TAB_DEFS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.dataset.tab = key;
    b.dataset.i18n = i18nKey;
    b.textContent = t(i18nKey);
    b.addEventListener('click', () => {
      setPanelTab(key);
      if (key === 'pilot' && state.panelMemVal) state.panelMemVal.textContent = memorySummaryText();
    });
    tabBtns[key] = b;
    tabsBar.appendChild(b);
  }
  p.appendChild(tabsBar);

  const btns = {};
  const mkToggleBtn = (key, onAfter) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.k = key;
    b.textContent = t(key);
    b.addEventListener('click', () => {
      const nextVal = !state.config[key];
      updateConfig({ [key]: nextVal });
      if (typeof onAfter === 'function') onAfter(nextVal);
      syncPanel();
    });
    btns[key] = b;
    return b;
  };

  /* ── 标签 1：视觉（背景强度 / 阅读护盾 / 浅色显影 / 舷窗三态 / 轨道锁轨 / 视觉开关 / 帧率重置）── */
  const row = document.createElement('label');
  row.className = 'vp-row';
  row.dataset.vpTab = 'visual';
  const lab = document.createElement('span');
  lab.textContent = t('intensity');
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

  // 阅读护盾滑块（0%–100%）
  const sRow = document.createElement('label');
  sRow.className = 'vp-row';
  sRow.dataset.vpTab = 'visual';
  const sLab = document.createElement('span');
  sLab.textContent = t('scrim');
  const sSlider = document.createElement('input');
  sSlider.type = 'range';
  sSlider.min = '0'; sSlider.max = '100'; sSlider.step = '5';
  const sVal = document.createElement('b');
  sSlider.addEventListener('input', () => {
    updateConfig({ scrim: Number(sSlider.value) / 100 });
    syncPanel();
  });
  sRow.appendChild(sLab); sRow.appendChild(sSlider); sRow.appendChild(sVal);
  p.appendChild(sRow);

  // 浅色显影滑块（仅浅色模式显示）
  const lRow = document.createElement('label');
  lRow.className = 'vp-row vp-light-row';
  lRow.dataset.vpTab = 'visual';
  const lLab = document.createElement('span');
  lLab.textContent = t('lightStrength');
  const lSlider = document.createElement('input');
  lSlider.type = 'range';
  lSlider.min = '0'; lSlider.max = '150'; lSlider.step = '5';
  const lVal = document.createElement('b');
  lSlider.addEventListener('input', () => {
    updateConfig({ lightStrength: Number(lSlider.value) / 100 });
    syncPanel();
  });
  lRow.appendChild(lLab); lRow.appendChild(lSlider); lRow.appendChild(lVal);
  p.appendChild(lRow);

  // 舷窗三形态切换（穹顶舷窗 / 隐形微光 / 纯深空）
  const visorRow = document.createElement('div');
  visorRow.className = 'vp-seg';
  visorRow.dataset.vpTab = 'visual';
  const visorBtns = {};
  const VISOR_DEFS = [
    ['cupola', 'visorCupola'],
    ['subtle', 'visorSubtle'],
    ['off', 'visorOff'],
  ];
  for (const [key, i18nKey] of VISOR_DEFS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.visor = key;
    b.dataset.i18n = i18nKey;
    b.textContent = t(i18nKey);
    b.addEventListener('click', () => {
      updateConfig({ visorMode: key });
      syncPanel();
    });
    visorBtns[key] = b;
    visorRow.appendChild(b);
  }
  p.appendChild(visorRow);

  const sep1 = document.createElement('div');
  sep1.className = 'vp-sep';
  sep1.dataset.vpTab = 'visual';
  p.appendChild(sep1);

  // 6 颗轨道视觉锁轨选择条（自动 + 5 档天体）
  const orbits = document.createElement('div');
  orbits.className = 'vp-orbits';
  orbits.dataset.vpTab = 'visual';
  const orbitBtns = {};
  const ORBIT_DEFS = [
    ['auto', 'orbitAuto'],
    ['leo', 'orbitLeo'],
    ['moon', 'orbitMoon'],
    ['sun', 'orbitSun'],
    ['deep', 'orbitDeep'],
    ['horizon', 'orbitHorizon'],
  ];
  for (const [key, i18nKey] of ORBIT_DEFS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.orbit = key;
    b.dataset.i18n = i18nKey;
    b.textContent = t(i18nKey);
    b.addEventListener('click', () => {
      updateConfig({ orbitLock: key === 'auto' ? null : key });
      syncPanel();
    });
    orbitBtns[key] = b;
    orbits.appendChild(b);
  }
  p.appendChild(orbits);

  // 三个视觉开关
  const toggles = document.createElement('div');
  toggles.className = 'vp-toggles';
  toggles.dataset.vpTab = 'visual';
  for (const key of ['glass', 'warp', 'parallax']) {
    toggles.appendChild(mkToggleBtn(key));
  }
  p.appendChild(toggles);

  const sep2 = document.createElement('div');
  sep2.className = 'vp-sep';
  sep2.dataset.vpTab = 'visual';
  p.appendChild(sep2);

  // 帧率（流畅 60 / 静态）+ 重置
  const foot = document.createElement('div');
  foot.className = 'vp-foot';
  foot.dataset.vpTab = 'visual';
  for (const fps of [60, 0]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.fps = String(fps);
    b.textContent = fps ? t('fps60') : t('fps0');
    b.addEventListener('click', () => { updateConfig({ fps }); syncPanel(); });
    foot.appendChild(b);
  }
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.dataset.reset = '1';
  reset.textContent = t('reset');
  reset.addEventListener('click', () => { updateConfig(Object.assign({}, DEFAULT_CONFIG)); syncPanel(); });
  foot.appendChild(reset);
  p.appendChild(foot);

  /* ── 标签 2：领航（自动领航 / 只升不降策略 / 按模型会话记档 / 记忆摘要与清空）── */
  const pilotMain = document.createElement('div');
  pilotMain.className = 'vp-toggles';
  pilotMain.dataset.vpTab = 'pilot';
  pilotMain.appendChild(mkToggleBtn('autopilot'));
  p.appendChild(pilotMain);

  const policyRow = document.createElement('div');
  policyRow.className = 'vp-seg';
  policyRow.dataset.vpTab = 'pilot';
  const policyBtns = {};
  const POLICY_DEFS = [
    ['upgrade-only', 'policyUpgradeOnly'],
    ['auto', 'policyAuto'],
  ];
  for (const [key, i18nKey] of POLICY_DEFS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.policy = key;
    b.dataset.i18n = i18nKey;
    b.textContent = t(i18nKey);
    b.addEventListener('click', () => {
      updateConfig({ autopilotPolicy: key });
      syncPanel();
    });
    policyBtns[key] = b;
    policyRow.appendChild(b);
  }
  p.appendChild(policyRow);

  const sepP = document.createElement('div');
  sepP.className = 'vp-sep';
  sepP.dataset.vpTab = 'pilot';
  p.appendChild(sepP);

  const memToggleRow = document.createElement('div');
  memToggleRow.className = 'vp-toggles';
  memToggleRow.dataset.vpTab = 'pilot';
  memToggleRow.appendChild(mkToggleBtn('effortMemory'));
  p.appendChild(memToggleRow);

  const memInfoRow = document.createElement('div');
  memInfoRow.className = 'vp-mem-row';
  memInfoRow.dataset.vpTab = 'pilot';
  const memLab = document.createElement('span');
  memLab.textContent = t('memoryLabel');
  const memVal = document.createElement('code');
  memVal.className = 'vp-mem-val';
  memVal.textContent = memorySummaryText();
  const memClear = document.createElement('button');
  memClear.type = 'button';
  memClear.className = 'vp-mini-btn';
  memClear.dataset.memClear = '1';
  memClear.textContent = t('memoryClear');
  memClear.addEventListener('click', () => {
    clearEffortMemory();
    syncPanel();
  });
  memInfoRow.appendChild(memLab);
  memInfoRow.appendChild(memVal);
  memInfoRow.appendChild(memClear);
  p.appendChild(memInfoRow);

  /* ── 标签 3：氛围（后台完成通知 / 后台审批通知 / 轻提示音+试听 / 上下文 >80% 微点）── */
  const notifyRow = document.createElement('div');
  notifyRow.className = 'vp-toggles';
  notifyRow.dataset.vpTab = 'ambient';
  notifyRow.appendChild(mkToggleBtn('notifyDone', on => { if (on) requestNotifyPermissionIfNeeded(); }));
  notifyRow.appendChild(mkToggleBtn('notifyApproval', on => { if (on) requestNotifyPermissionIfNeeded(); }));
  p.appendChild(notifyRow);

  const soundRow = document.createElement('div');
  soundRow.className = 'vp-inline';
  soundRow.dataset.vpTab = 'ambient';
  soundRow.appendChild(mkToggleBtn('notifySound'));
  const soundTest = document.createElement('button');
  soundTest.type = 'button';
  soundTest.className = 'vp-mini-btn';
  soundTest.dataset.soundTest = '1';
  soundTest.textContent = t('soundTest');
  soundTest.addEventListener('click', () => { playChime('done'); });
  soundRow.appendChild(soundTest);
  p.appendChild(soundRow);

  const sepA = document.createElement('div');
  sepA.className = 'vp-sep';
  sepA.dataset.vpTab = 'ambient';
  p.appendChild(sepA);

  const ctxRow = document.createElement('div');
  ctxRow.className = 'vp-toggles';
  ctxRow.dataset.vpTab = 'ambient';
  ctxRow.appendChild(mkToggleBtn('contextDot'));
  ctxRow.appendChild(mkToggleBtn('draftSave'));
  p.appendChild(ctxRow);

  state.panelTitleText = titleText;
  state.panelStatus = statusPill;
  state.panelTabBtns = tabBtns;
  state.panelIntensityLab = lab;
  state.panelSlider = slider;
  state.panelVal = val;
  state.panelScrimLab = sLab;
  state.panelScrimSlider = sSlider;
  state.panelScrimVal = sVal;
  state.panelLightRow = lRow;
  state.panelLightLab = lLab;
  state.panelLightSlider = lSlider;
  state.panelLightVal = lVal;
  state.panelVisorBtns = visorBtns;
  state.panelOrbitBtns = orbitBtns;
  state.panelPolicyBtns = policyBtns;
  state.panelBtns = btns;
  state.panelMemLab = memLab;
  state.panelMemVal = memVal;
  state.panelMemClearBtn = memClear;
  state.panelSoundTestBtn = soundTest;
  state.panelResetBtn = reset;
  document.body.appendChild(p);
  panelEl = p;
  syncPanel();
  return p;
}

function positionPanel(p) {
  if (!p || p.hasAttribute('hidden')) return;
  try {
    const useHud = autoHudEl && autoHudEl.isConnected && autoHudEl.style.display !== 'none';
    const anchor = useHud ? autoHudEl : readoutEl;
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const W = window.innerWidth || 1280;
    const H = window.innerHeight || 800;
    const panelW = Math.min(276, Math.max(200, W - 20));
    const desiredRight = Math.max(10, W - r.right);
    const clampedRight = Math.min(desiredRight, Math.max(10, W - panelW - 10));
    p.style.right = clampedRight + 'px';
    p.style.bottom = Math.max(10, Math.min(H - 120, H - r.top + 8)) + 'px';
  } catch (e) { /* noop */ }
}

function togglePanel(force) {
  if (!panelEl && force === false) return;
  const p = buildPanel();
  const isOpen = !p.hasAttribute('hidden');
  const next = typeof force === 'boolean' ? force : !isOpen;
  if (!next) { p.setAttribute('hidden', ''); return; }
  /* 宿主已弹可见模态对话框时不叠上去：排除 #voyage-panel 自身与 [hidden] 元素 */
  try {
    const dialogs = document.querySelectorAll('[role="dialog"],[aria-modal="true"]');
    for (const d of dialogs) {
      if (!d || d === p || d.id === 'voyage-panel') continue;
      if (d.hasAttribute && d.hasAttribute('hidden')) continue;
      return;
    }
  } catch (e) { /* noop */ }
  syncPanel();
  p.removeAttribute('hidden');
  // 贴在铭牌（或自动领航胶囊）正上方；窄屏下安全夹紧左右边界，避免悬在屏幕外
  positionPanel(p);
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
  const anchorKey = visualAnchorKey();
  const anchorIdx = Math.max(0, ANCHOR_ORDER.indexOf(anchorKey));
  updateReadoutDots(anchorIdx);

  const prevKey = state.readoutPrevVisual || '';
  const newText = formatReadout(anchorKey);
  if (state.readoutHost) state.readoutHost.setAttribute('data-voyage-readout', newText);

  if (prevKey === anchorKey) {
    readoutLayerA.textContent = '';
    readoutLayerB.textContent = newText;
    return;
  }
  const prevIdx = ANCHOR_ORDER.indexOf(prevKey);
  const horizon = prevKey === 'horizon' || anchorKey === 'horizon';
  const oldText = prevKey ? formatReadout(prevKey) : '';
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
  if (state.reduced || prevIdx < 0) {
    readoutLayerA.textContent = '';
    readoutLayerB.textContent = newText;
  } else if (horizon) {
    readoutLayerA.classList.add('voyage-readout-fade-out');
    readoutLayerB.classList.add('voyage-readout-fade-in');
  } else if (anchorIdx > prevIdx) {
    readoutLayerA.classList.add('voyage-readout-up-out');
    readoutLayerB.classList.add('voyage-readout-up-in');
  } else {
    readoutLayerA.classList.add('voyage-readout-down-out');
    readoutLayerB.classList.add('voyage-readout-down-in');
  }
  state.readoutPrevVisual = anchorKey;
  state.readoutPrevGear = state.gearIndex;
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
  const anchorKey = visualAnchorKey();
  state.anchorKey = anchorKey;
  document.body.setAttribute('data-voyage', String(Math.max(0, ANCHOR_ORDER.indexOf(anchorKey))));
  document.body.style.setProperty('--voyage-line', String(gearLineOpacity()));
  syncOfficialTokens(anchorKey);
  syncReadoutFlags();
  updateReadout();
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
  if (state.readoutHost === card && readoutEl.isConnected) {
    if (autoHudEl && !autoHudEl.isConnected) card.appendChild(autoHudEl);
    syncAutoHud();
    return;
  }
  if (state.readoutHost) state.readoutHost.removeAttribute('data-voyage-anchor');
  card.appendChild(readoutEl);
  if (autoHudEl) card.appendChild(autoHudEl);
  card.setAttribute('data-voyage-anchor', '');
  state.readoutHost = card;
  state.readoutPrevGear = -1;
  updateReadout();
  syncAutoHud();
}
