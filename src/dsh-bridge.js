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

function isSelfProtectedOpaqueEl(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.tagName === 'IFRAME' || el.tagName === 'ASIDE') return true;
  const role = (el.getAttribute && (el.getAttribute('role') || '')) || '';
  if (/^(dialog|alertdialog|menu|listbox|tooltip)$/.test(role)) return true;
  if (el.hasAttribute && (
    el.hasAttribute('aria-modal')
    || el.hasAttribute('inert')
    || el.hasAttribute('data-approval-key')
    || el.hasAttribute('data-presentation-stage')
  )) return true;
  const cls = typeof el.className === 'string' ? el.className : '';
  if (/\bxterm\b|presentation|documentPreview|docPreview/i.test(cls)) return true;
  if (el.matches) {
    try {
      if (el.matches('.xterm') || el.matches('aside,iframe,.xterm,[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[role="tooltip"],[data-approval-key],[data-presentation-stage],[inert],[aria-modal]')) {
        return true;
      }
    } catch (e) { /* noop */ }
  }
  return false;
}

function isProtectedOpaqueEl(el, W) {
  if (!el || el.nodeType !== 1) return true;
  let cur = el, depth = 0;
  while (cur && cur !== document.body && depth < 12) {
    if (isSelfProtectedOpaqueEl(cur)) return true;
    cur = cur.parentElement;
    depth++;
  }
  if (el.closest) {
    try {
      if (el.closest('.xterm') || el.closest('[role="dialog"],[aria-modal],[inert],[data-approval-key],[data-presentation-stage]')) {
        return true;
      }
    } catch (e) { /* noop */ }
  }
  const r = rectOf(el);
  if (r && W && r.left >= W * 0.48 && r.width <= W * 0.52 && r.width > 0) return true;
  return false;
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
  const seenHits = new Set();
  const points = [[Math.round(W * 0.42), Math.round(H * 0.28)], [Math.round(W * 0.62), Math.round(H * 0.28)]];
  for (const [px, py] of points) {
    const hits = document.elementsFromPoint(px, py) || [];
    for (const el of hits) {
      if (!el || el === document.body || el === document.documentElement) break;
      if (seenHits.has(el)) continue;
      seenHits.add(el);
      if (el.id && el.id.startsWith('voyage-')) continue;
      const r = el.getBoundingClientRect();
      /* 面积：>=42% 视口即可，全屏舞台（80–100%）本身就是要抠的那个。
         判据只看元素自身的形状与角色——绝不能看内部有没有 pre/img/table，
         否则满是代码块和图片的会话主舞台会被永远跳过。 */
      if (r.width * r.height < W * H * 0.42) continue;
      if (isProtectedOpaqueEl(el, W)) continue;
      if (radiusOf(el) > 10) continue;                      // 大圆角 = 卡片，不抠
      if (el === state.sidebarEl || el === state.readoutHost) continue;
      const bg = getComputedStyle(el).backgroundColor;
      if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
        el.setAttribute('data-voyage-stage-clear', '');
        state.clearedStages.add(el);
      }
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


/* ══════════ DSH 0.3/0.4 官方 ThemeRuntime 渐进桥接 ══════════ */
function buildOfficialTokenOverrides(anchorKey) {
  const a = ANCHORS[anchorKey] || ANCHORS.leo;
  const dBg = DARK_BG[anchorKey] || DARK_BG.leo;
  const lBg = LIGHT_BG[anchorKey] || LIGHT_BG.leo;
  return {
    '--dsw-alias-bg-base': { light: 'transparent', dark: 'transparent' },
    '--dsw-alias-link': { light: a.light, dark: a.dark },
    '--dsw-alias-state-business-primary': { light: a.light, dark: a.dark },
    '--dsw-alias-bg-document-selection': { light: rgba(a.light, 0.16), dark: rgba(a.dark, 0.22) },
    '--dsw-alias-label-deep-diving': { light: a.light, dark: a.dark },
    '--dsw-alias-label-deep-diving-shimmer': { light: a.light2, dark: a.dark2 },
    '--dsw-alias-trajectory-accent': { light: a.light, dark: a.dark },
    '--dsw-alias-border-selected': { light: rgba(a.light, 0.52), dark: rgba(a.dark, 0.56) },
    '--dsw-alias-toast-action': { light: a.light, dark: a.dark },
    '--dsw-alias-card-fill': { light: rgba('#FFFFFF', 0.80), dark: rgba(dBg, 0.78) },
    '--dsw-alias-card-fill-hover': { light: rgba('#FFFFFF', 0.88), dark: rgba(dBg, 0.86) },
    '--dsw-alias-turn-trigger-bg': { light: rgba(lBg, 0.78), dark: rgba(dBg, 0.76) },
    '--dsw-alias-turn-trigger-bg-hover': { light: rgba(lBg, 0.90), dark: rgba(dBg, 0.88) },
    '--dsw-menu-surface-fill': { light: 'rgba(252,253,255,0.95)', dark: rgba(dBg, 0.94) },
  };
}

function clearOfficialTokens() {
  if (typeof state.themeOverrideDispose === 'function') {
    try { state.themeOverrideDispose(); } catch (e) { /* noop */ }
  }
  state.themeOverrideDispose = null;
}

function syncOfficialTokens(anchorKey) {
  const api = state.themeApi;
  if (!api || typeof api.overrideTokens !== 'function') return;
  try {
    state.themeOverrideDispose = api.overrideTokens('dsh-voyage-theme', buildOfficialTokenOverrides(anchorKey));
  } catch (err) {
    warnOnce('ctx.theme.overrideTokens 调用失败，回退至 CSS 配色: ' + ((err && err.message) || err));
    state.themeBridgeActive = false;
    if (state.on) { try { buildStyles(); } catch (e) { /* noop */ } }
  }
}

function detachThemeBridge() {
  clearOfficialTokens();
  if (typeof state.themeChangeUnsub === 'function') {
    try { state.themeChangeUnsub(); } catch (e) { /* noop */ }
  }
  state.themeChangeUnsub = null;
  state.themeApi = null;
  state.themeBridgeActive = false;
}

function attachThemeBridge(ctx, onSchemeChange) {
  if (!ctx || typeof ctx.inject !== 'function' || !state.on) return;
  try {
    ctx.inject(['theme'], subCtx => {
      if (!state.on) return;
      const api = subCtx && subCtx.theme;
      if (!api || typeof api.overrideTokens !== 'function') return;
      state.themeApi = api;
      state.themeBridgeActive = true;
      try {
        if (typeof api.getTheme === 'function') {
          const snap = api.getTheme();
          if (snap && snap.active && typeof snap.active.colorScheme === 'string') {
            onSchemeChange(snap.active.colorScheme === 'dark');
          }
        }
      } catch (e) { /* noop */ }
      if (typeof subCtx.on === 'function') {
        try {
          state.themeChangeUnsub = subCtx.on('theme/change', snap => {
            if (!state.on) return;
            if (snap && snap.active && typeof snap.active.colorScheme === 'string') {
              onSchemeChange(snap.active.colorScheme === 'dark');
            }
          });
        } catch (e) { /* noop */ }
      }
      if (state.on) {
        syncOfficialTokens(visualAnchorKey());
        try { buildStyles(); } catch (e) { /* noop */ }
      }
      if (typeof subCtx.effect === 'function') {
        subCtx.effect(() => () => { detachThemeBridge(); }, 'voyage-theme: theme-bridge');
      }
    });
  } catch (err) {
    warnOnce('可选 theme 桥接初始化跳过: ' + ((err && err.message) || err));
  }
}

function syncAwaitingApproval() {
  let pending = false;
  try {
    const cards = document.querySelectorAll('[data-approval-key]:not([inert])');
    for (const card of cards) {
      if (!card || !card.querySelectorAll) continue;
      if (card.closest && card.closest('[inert]')) continue;
      const btns = card.querySelectorAll('button:not(:disabled)');
      for (const b of btns) {
        if (b && !b.disabled && b.getAttribute && b.getAttribute('aria-disabled') !== 'true') {
          pending = true;
          break;
        }
      }
      if (pending) break;
    }
  } catch (e) { /* noop */ }
  if (pending !== state.awaitingApproval) {
    const wasPending = state.awaitingApproval;
    state.awaitingApproval = pending;
    if (pending) {
      document.body.setAttribute('data-voyage-awaiting', '');
      if (!wasPending) notifyCockpitEvent('approval', {});
    } else {
      document.body.removeAttribute('data-voyage-awaiting');
    }
  }
}

/* ══════════ 无闪烁安全切档驱动（兼容 Radix pointerdown + onCloseAutoFocus 防抢焦点）══════════ */
function captureFocusSnapshot() {
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  let range = null;
  let selStart = null, selEnd = null;
  try {
    if (active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT')) {
      selStart = active.selectionStart;
      selEnd = active.selectionEnd;
    } else if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) range = sel.getRangeAt(0).cloneRange();
    }
  } catch (e) { /* noop */ }
  return { active, range, selStart, selEnd };
}

function restoreFocusSnapshot(snap) {
  if (!snap || !snap.active || !snap.active.isConnected) return;
  try {
    if (typeof snap.active.focus === 'function') snap.active.focus({ preventScroll: true });
  } catch (e) {
    try { if (typeof snap.active.focus === 'function') snap.active.focus(); } catch (e2) { /* noop */ }
  }
  try {
    if (snap.selStart !== null && typeof snap.active.setSelectionRange === 'function') {
      snap.active.setSelectionRange(snap.selStart, snap.selEnd ?? snap.selStart);
    } else if (snap.range && typeof window !== 'undefined' && typeof window.getSelection === 'function') {
      const sel = window.getSelection();
      if (sel) { sel.removeAllRanges(); sel.addRange(snap.range); }
    }
  } catch (e) { /* noop */ }
}

function runFocusGuardNow() {
  const g = state.focusGuard;
  if (!g) return;
  const cur = typeof document !== 'undefined' ? document.activeElement : null;
  // 仅当焦点落到触发按钮或 body（Radix onCloseAutoFocus 典型行为）时归还，绝不抢用户主动点击的新目标
  if (cur === g.trigger || cur === document.body || cur === null) {
    restoreFocusSnapshot(g.snap);
  }
}

function findEffortMenuItems() {
  for (const menu of document.querySelectorAll('[role=menu]')) {
    const items = [...menu.querySelectorAll('[role=menuitemradio]')];
    if (items.length >= 1 && items.length <= MAX_GEARS) return items;
  }
  return null;
}

function clearSilentTimers() {
  if (!state.silentTimers) return;
  for (const entry of state.silentTimers) {
    if (entry.type === 'raf' && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(entry.id);
    else clearTimeout(entry.id);
  }
  state.silentTimers = [];
}

function trackSilentTimeout(fn, ms) {
  const entry = { type: 'to', id: 0 };
  entry.id = setTimeout(() => {
    const i = state.silentTimers.indexOf(entry);
    if (i >= 0) state.silentTimers.splice(i, 1);
    fn();
  }, ms);
  state.silentTimers.push(entry);
  return entry.id;
}

function closeOpenMenuSilently(trigger) {
  try {
    const ev = typeof KeyboardEvent === 'function'
      ? new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })
      : { type: 'keydown', key: 'Escape', bubbles: true };
    if (typeof document.dispatchEvent === 'function') document.dispatchEvent(ev);
    if (trigger && typeof trigger.dispatchEvent === 'function') trigger.dispatchEvent(ev);
  } catch (e) { /* noop */ }
}

function silentSwitchGear(targetOrResolver, onDone) {
  const trigger = findTrigger();
  if (!trigger || !state.on || state.internalSwitchInFlight || state.composing) return false;
  const snap = captureFocusSnapshot();
  state.focusGuard = { trigger, snap };
  state.internalSwitchInFlight = true;
  document.body.setAttribute('data-voyage-silent-switch', '');
  let openedByUs = false;
  let finished = false;

  const finish = (switchedIdx) => {
    if (finished) return;
    finished = true;
    state.internalSwitchInFlight = false;
    const stillOpen = !!findEffortMenuItems();
    if (!stillOpen) {
      document.body.removeAttribute('data-voyage-silent-switch');
    } else {
      trackSilentTimeout(() => { document.body.removeAttribute('data-voyage-silent-switch'); }, 120);
    }
    restoreFocusSnapshot(snap);
    if (typeof requestAnimationFrame === 'function') {
      const rafEntry = { type: 'raf', id: 0 };
      rafEntry.id = requestAnimationFrame(() => {
        const i = state.silentTimers.indexOf(rafEntry);
        if (i >= 0) state.silentTimers.splice(i, 1);
        runFocusGuardNow();
      });
      state.silentTimers.push(rafEntry);
    }
    trackSilentTimeout(() => {
      runFocusGuardNow();
      if (state.focusGuard && state.focusGuard.snap === snap) state.focusGuard = null;
    }, 30);
    if (typeof onDone === 'function') onDone(switchedIdx);
  };

  const tryPick = (items) => {
    if (!state.on || state.composing) {
      if (openedByUs) closeOpenMenuSilently(trigger);
      finish(-1);
      return true;
    }
    const texts = items.map(el => normText(el.textContent));
    state.menuTexts = texts;
    state.effortCountSeen = items.length;
    const idx = typeof targetOrResolver === 'function' ? targetOrResolver(texts) : Number(targetOrResolver);
    if (!Number.isInteger(idx) || idx < 0 || idx >= items.length) {
      if (openedByUs) closeOpenMenuSilently(trigger);
      finish(-1);
      return true;
    }
    if (idx === state.gearIndex && items.length === state.gearCount) {
      if (openedByUs) closeOpenMenuSilently(trigger);
      finish(idx);
      return true;
    }
    const targetItem = items[idx];
    try {
      if (typeof targetItem.click === 'function') targetItem.click();
      else if (typeof targetItem.dispatchEvent === 'function') targetItem.dispatchEvent({ type: 'click', bubbles: true });
    } catch (e) { /* noop */ }
    // 若宿主点击事件已通过 onCaptureClick 完成切档，绝不二次调用 setGear（避免冲掉 warpT0 与 600ms 过渡）
    if (state.gearCount !== items.length) setGearCount(items.length);
    if (state.gearIndex !== idx) setGear(idx, true);
    finish(idx);
    return true;
  };

  let items = findEffortMenuItems();
  if (items) return tryPick(items);

  openedByUs = true;
  // 兼容 Radix DropdownMenu：先派发 pointerdown，异步等待挂载再兜底 click，避免双触发关闭菜单
  try {
    if (typeof trigger.dispatchEvent === 'function') {
      const ev = typeof PointerEvent === 'function'
        ? new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse' })
        : { type: 'pointerdown', bubbles: true, button: 0, pointerType: 'mouse' };
      trigger.dispatchEvent(ev);
    }
  } catch (e) { /* noop */ }

  items = findEffortMenuItems();
  if (items) return tryPick(items);

  // 异步挂载兜底（首次等待 pointerdown 生效，第 2 轮仍未挂载才补发 click，最多 150ms）
  let attempts = 0;
  const poll = () => {
    if (finished || !state.on || state.composing) {
      if (openedByUs && findEffortMenuItems()) closeOpenMenuSilently(trigger);
      finish(-1);
      return;
    }
    const found = findEffortMenuItems();
    if (found) { tryPick(found); return; }
    attempts++;
    if (attempts === 1) {
      try { if (typeof trigger.click === 'function') trigger.click(); } catch (e) { /* noop */ }
      const afterClick = findEffortMenuItems();
      if (afterClick) { tryPick(afterClick); return; }
    }
    if (attempts >= 5) { finish(-1); return; }
    trackSilentTimeout(poll, 30);
  };
  trackSilentTimeout(poll, 16);
  return true;
}

function syncGenerating() {
  const running = !!document.querySelector('[data-chat-running]');
  if (running !== state.generating) {
    const wasRunning = state.generating;
    const now = perfNow();
    state.generating = running;
    if (running) {
      state.generatingStartT0 = now;
      if (state.draftTimer) { clearTimeout(state.draftTimer); state.draftTimer = 0; }
      clearDraftForSession(resolveSessionKey());
      resetManualLock();
      syncReadoutFlags();
      syncPanel();
      document.body.setAttribute('data-voyage-generating', '');
    } else {
      document.body.removeAttribute('data-voyage-generating');
    }
    if (wasRunning && !running) {
      const elapsed = state.generatingStartT0 ? (now - state.generatingStartT0) : 0;
      state.generatingStartT0 = 0;
      const ak = visualAnchorKey();
      if (elapsed >= 6000 && (ak === 'sun' || ak === 'deep' || ak === 'horizon') && !state.reduced && state.config.fps > 0) {
        state.arrivalRippleT0 = now;
      }
      notifyCockpitEvent('done', { elapsedMs: elapsed });
      resetPerf();
    }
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
      if (!canvas || !canvas.isConnected || !overlay || !overlay.isConnected || !visorEl || !visorEl.isConnected) {
        ensureDom();
        if (state.reduced || state.config.fps === 0) renderStatic();
      } else if (state.canvasDirty) {
        state.canvasDirty = false;
        hideHostBgCanvases();
      }
      syncGenerating();
      syncAwaitingApproval();
      if (!state.generating) clearOpaqueStage();
      if (!state.generating) tryRestoreEffortMemory();
      if (!state.generating) tryRestoreDraft();
      scanContextPercent();
    } catch (err) {
      state.taskErrors = (state.taskErrors || 0) + 1;
      if (state.taskErrors <= 3) warnOnce('同步任务异常已忽略: ' + ((err && err.message) || err));
    }
  }, state.generating ? 250 : OBSERVE_THROTTLE_MS);
}

function attachFlowObserver() {
  const flow = document.querySelector('[data-slot="conversation.chat.flow"]');
  if (!flow || flow === state.flowContainer) return;
  if (state.flowObserver) {
    try { state.flowObserver.disconnect(); } catch (e) { /* noop */ }
    const idx = state.observers.indexOf(state.flowObserver);
    if (idx >= 0) state.observers.splice(idx, 1);
    state.flowObserver = null;
  }
  state.flowContainer = flow;
  const flowObs = new MutationObserver(safeObserve(mutations => { markEnterNodes(mutations); }));
  flowObs.observe(flow, { childList: true, subtree: true });
  state.flowObserver = flowObs;
  state.observers.push(flowObs);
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

/* 输入框定位：优先 DSH 0.3/0.4 Lexical 富文本编辑器，回退 0.2.x textarea */
function findInputElement() {
  const selectors = [
    '[data-composer-input] [contenteditable="true"]',
    '[data-lexical-editor]',
    '[contenteditable="true"][role="textbox"]',
    'textarea',
  ];
  for (const sel of selectors) {
    try {
      const el = document.querySelector(sel);
      if (el) return el;
    } catch (e) { /* noop */ }
  }
  return null;
}

/* 输入舱卡片：优先命中官方 [data-composer-card]，再从触发按钮 / 输入元素按几何外框回退。
   注意不能拿 [data-chat-flow-key] 当锚——那是消息流，不是输入卡。 */
function resolveComposerCard(start) {
  const W = window.innerWidth || 1280;
  const node = start || findInputElement();
  if (node && node.closest) {
    const direct = node.closest('[data-composer-card]');
    if (direct) return direct;
  }
  try {
    const globalCard = document.querySelector('[data-composer-card]');
    if (globalCard) return globalCard;
  } catch (e) { /* noop */ }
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

