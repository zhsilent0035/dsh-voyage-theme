/* ══════════ 本地零 Token 四级可解释自动领航引擎（Autopilot）══════════
   不再靠「字数乱堆分」：先按清晰语义意图分 4 档，再结合堆栈/代码块/附件上下文精确归类，
   并输出可读的判定原因标签（低·翻译润色 / 中·常规开发 / 高·排错分析 / 极·架构重构）。
   全程在浏览器内存同步执行，零网络、零存储、零 Token 开销。 */

// 1. 纯轻量意图（翻译、润色、纠错、查词、闲聊）—— 即使粘贴长文待翻译也稳锁低档
const LIGHT_TRANSLATE_RE = /(?:翻译|译成|译为|中译英|英译中|润色|改错别字|改语病|润一下|改写得更|流畅的(?:中文|英文|日语)|translate|polish|proofread|rephrase|fix (?:typos?|grammar))/i;
const LIGHT_QUICK_RE = /(?:起个名|改个名|什么意思|怎么拼|查一下命令|一句话(?:总结|概括|解释)|简短(?:解释|回答)|你好|谢谢|在吗|\b(?:rename|typo|grammar|one-?liner|briefly|tldr|tl;dr|what does .* mean|hello|hi|thanks)\b)/i;

// 2. 中等常规开发与分析意图
const MED_DEV_RE = /(?:实现|编写|封装|写一个|写段|测试用例|单元测试|脚本|正则|防抖|节流|闭包|接口|组件|样式|SQL|\b(?:implement|write a|unit test|script|regex|debounce|throttle|closure|typescript|python|sql|component|hook)\b)/i;
const MED_ANALYSIS_RE = /(?:对比|比较|总结|整理|解析|解释.*原理|区别|优缺点|示例|教程|\b(?:compare|summarize|explain how|difference between|pros and cons|example)\b)/i;

// 3. 高阶深度推理维度（拆分为 4 个独立语义域，命中 >=2 个域即使单句也直达极限档）
const HARD_DEBUG_RE = /(?:根因|排查|定位.*(?:问题|bug|崩溃|卡死)|死锁|竞态|内存泄漏|堆栈|崩了|闪退|\b(?:root cause|deadlock|race condition|memory leak|debug(?:ging)?|stack ?trace|segfault|crash)\b)/i;
const HARD_LOGIC_RE = /(?:并发|状态机|分布式|算法|数学证明|证明|推导|复杂度|性能优化|压测|无锁|一致性|共识|\b(?:concurren(?:t|cy)|state machine|distributed|algorithm|proof|prove|derive|benchmark|lock-?free|consensus|perf(?:ormance)? optimiz)\b)/i;
const HARD_ARCH_RE = /(?:架构|重构|设计方案|技术方案|系统设计|模块化|迁移方案|拆解方案|\b(?:architect(?:ure)?|refactor(?:ing)?|system design|migration plan|redesign)\b)/i;
const HARD_AUDIT_RE = /(?:安全审计|全量审计|全面重构|系统重构|全栈架构|全面评估|压测报告|深度分析|全面排查|\b(?:security audit|full audit|full migration|comprehensive review|system-?wide refactor)\b)/i;

const STACKTRACE_RE = /(?:Traceback \(most recent|Exception|Error:|TypeError:|ReferenceError:|SyntaxError:|at\s+\S+\s*\([^)]+:\d+|panic:|segfault|FATAL)/i;

function analyzeDraft(text, meta) {
  const raw = String(text || '').trim();
  const m = meta && typeof meta === 'object' ? meta : {};
  const chips = Math.max(0, Number(m.chips) || 0);
  const quotes = Math.max(0, Number(m.quotes) || 0);
  const commands = Array.isArray(m.commands) ? m.commands.map(c => normText(c)) : [];

  if (!raw && chips === 0 && quotes === 0 && commands.length === 0) {
    return { tier: 0, score: 0, reasonKey: '', reason: '' };
  }

  const cjkCount = (raw.match(/[\u4e00-\u9fff]/g) || []).length;
  const effLen = raw.length + cjkCount * 0.6;
  const lines = raw.split(/\r?\n/).filter(l => l.trim().length > 0);
  const listItems = (raw.match(/(?:^|\n)\s*(?:\d+[.)、]|[-*•])\s+/g) || []).length;
  const fences = Math.floor((raw.match(/```/g) || []).length / 2);
  const hasStack = STACKTRACE_RE.test(raw);

  const hitTrans = LIGHT_TRANSLATE_RE.test(raw);
  const hitQuick = LIGHT_QUICK_RE.test(raw);
  const hitDev = MED_DEV_RE.test(raw);
  const hitAnalysis = MED_ANALYSIS_RE.test(raw);

  const hitDebug = HARD_DEBUG_RE.test(raw) || hasStack;
  const hitLogic = HARD_LOGIC_RE.test(raw);
  const hitArch = HARD_ARCH_RE.test(raw);
  const hitAudit = HARD_AUDIT_RE.test(raw);
  const hardDomainCount = (hitDebug ? 1 : 0) + (hitLogic ? 1 : 0) + (hitArch ? 1 : 0) + (hitAudit ? 1 : 0);

  const hasDeepCmd = commands.some(c => c.startsWith('/plan') || c.startsWith('/goal') || c.startsWith('/boost'));
  const heavyContext = fences >= 2 || chips >= 3 || (listItems >= 3 && effLen >= 140) || (chips >= 2 && quotes >= 1);

  let tier = 1;
  let score = 14;
  let reasonKey = 'reasonQuick';

  // ── 规则 1：显式深度命令（/plan /goal /boost）直接入 L4 极限档 ──
  if (hasDeepCmd) {
    tier = 4;
    score = 94;
    reasonKey = 'reasonCmd';
  }
  // ── 规则 2：纯轻量翻译/润色保护（无硬核域、无堆栈、无代码块、无开发意图 → 哪怕 500 字也稳锁 L1）──
  else if ((hitTrans || hitQuick) && hardDomainCount === 0 && !hitDev && fences === 0 && chips === 0) {
    tier = 1;
    score = hitTrans ? 14 : 10;
    reasonKey = hitTrans ? 'reasonTrans' : 'reasonQuick';
  }
  // ── 规则 3：L4 极限档（系统全量审计重构 / 架构重构叠加排错或并发域 / 3+硬核域 / 硬核意图叠加高载荷上下文）──
  else if (
    hitAudit
    || hardDomainCount >= 3
    || (hitArch && (hitDebug || hitLogic))
    || (hardDomainCount >= 1 && (heavyContext || (hasStack && hitArch)))
  ) {
    tier = 4;
    score = Math.min(98, 88 + hardDomainCount * 2 + (heavyContext ? 4 : 0));
    if (hitAudit && !hitArch) reasonKey = 'reasonAudit';
    else if (hitArch) reasonKey = 'reasonRefactor';
    else if (hitDebug) reasonKey = 'reasonDebug';
    else reasonKey = 'reasonLogic';
  }
  // ── 规则 4：L3 高档（排错分析 / 并发死锁定位 / 算法证明推导 / 模块架构设计 / 多文件多步规范）──
  else if (hardDomainCount >= 1 || heavyContext || (chips >= 2 && effLen >= 45)) {
    tier = 3;
    score = Math.min(82, 70 + (hardDomainCount >= 2 ? 6 : 0) + (hasStack ? 4 : 0) + (fences >= 1 ? 4 : 0) + (chips >= 2 ? 4 : 0));
    if (hitDebug) reasonKey = 'reasonDebug';
    else if (hitArch) reasonKey = 'reasonArch';
    else if (hitLogic) reasonKey = 'reasonLogic';
    else reasonKey = 'reasonMulti';
  }
  // ── 规则 5：L2 中档（常规代码编写 / 单段代码辅助 / 对比分析 / 中等结构化输入）──
  else if (hitDev || hitAnalysis || fences >= 1 || chips >= 1 || quotes >= 1 || lines.length >= 3 || effLen >= 48) {
    tier = 2;
    score = Math.min(58, 38 + (fences >= 1 ? 8 : 0) + (hitDev ? 6 : 0) + (listItems >= 2 ? 6 : 0));
    if (hitDev) reasonKey = 'reasonDev';
    else if (fences >= 1) reasonKey = 'reasonCode';
    else reasonKey = 'reasonAnalysis';
  }
  // ── 规则 6：默认简短问答 → L1 低档 ──
  else {
    tier = 1;
    score = Math.min(20, Math.max(8, Math.round(effLen * 0.35)));
    reasonKey = 'reasonQuick';
  }

  return {
    tier,
    score: Math.max(0, Math.min(100, Math.round(score))),
    reasonKey,
    reason: t(reasonKey),
  };
}

function scoreDraft(text, meta) {
  return analyzeDraft(text, meta).score;
}

/* 排除 Default 后的有效阶梯索引：防止低分误落到语义偏向 high 的 Default 项 */
function effectiveGearIndices(menuTexts, gearCount) {
  if (Array.isArray(menuTexts) && menuTexts.length > 0) {
    const out = [];
    for (let i = 0; i < menuTexts.length; i++) {
      if (effortKeyFromCaption(menuTexts[i]) === 'default') continue;
      out.push(i);
    }
    if (out.length > 0) return out;
    return menuTexts.map((_, i) => i);
  }
  const n = Math.max(1, gearCount || 1);
  const out = [];
  for (let i = 0; i < n; i++) out.push(i);
  return out;
}

/* 异构模型档位语义映射：L1–L4 期望的 EFFORT_LADDER 阶梯目标（避免在存在 low/minimal 时误选 off） */
const TIER_DESIRED_KEYS = {
  1: ['low', 'minimal', 'medium', 'off'],
  2: ['medium', 'high', 'low'],
  3: ['high', 'xhigh', 'medium', 'max'],
  4: ['max', 'xhigh', 'high'],
};

function semanticGearForTier(tier, effectiveIndices, menuTexts) {
  if (!Array.isArray(menuTexts) || menuTexts.length === 0) return -1;
  const keys = effectiveIndices.map(i => effortKeyFromCaption(menuTexts[i]));
  if (keys.every(k => !k)) return -1;
  const nonOff = effectiveIndices.filter((idx, k) => keys[k] && keys[k] !== 'off');
  const pool = (tier >= 1 && nonOff.length > 0 && !(tier === 1 && nonOff.length === 1 && keys.includes('off') && keys[effectiveIndices.indexOf(nonOff[0])] === 'high'))
    ? nonOff : effectiveIndices;
  const desired = TIER_DESIRED_KEYS[tier] || TIER_DESIRED_KEYS[2];
  for (const want of desired) {
    for (const idx of pool) {
      if (effortKeyFromCaption(menuTexts[idx]) === want) return idx;
    }
  }
  return -1;
}

function pickAutopilotGear(score, effectiveIndices, currentGear, prevScore, opts) {
  if (!Array.isArray(effectiveIndices) || effectiveIndices.length === 0) return currentGear;
  const k = effectiveIndices.length;
  if (k === 1) return effectiveIndices[0];
  const o = opts && typeof opts === 'object' ? opts : null;
  const s = Math.max(0, Math.min(100, Number(score) || 0));

  let target = -1;
  if (o && o.menuTexts && o.tier >= 1) {
    target = semanticGearForTier(o.tier, effectiveIndices, o.menuTexts);
  }
  if (target < 0) {
    const rawPos = Math.min(k - 1, Math.floor((s / 100) * k));
    target = effectiveIndices[rawPos];
  }

  const curPos = effectiveIndices.indexOf(currentGear);
  const targetPos = effectiveIndices.indexOf(target);

  // 只升不降策略（贴合 allowDowngrade: false 习惯）：若目标档位低于当前档位，维持当前档位不降级
  if (o && o.policy === 'upgrade-only' && curPos >= 0 && targetPos >= 0 && targetPos < curPos) {
    return currentGear;
  }

  // 滞回死区：仅在相邻档位边界（|targetPos - curPos| === 1）拦截临界微幅抖动，绝不阻断跨多档跃升
  if (curPos >= 0 && targetPos >= 0 && Math.abs(targetPos - curPos) === 1 && typeof prevScore === 'number' && prevScore >= 0) {
    if (Math.abs(s - prevScore) < AUTOPILOT_HYSTERESIS) return currentGear;
    const boundary = ((Math.max(curPos, targetPos)) / k) * 100;
    if (Math.abs(s - boundary) < AUTOPILOT_HYSTERESIS) return currentGear;
  }
  return target;
}

function readDraftSignals() {
  const input = findInputElement();
  if (!input) return { text: '', chips: 0, quotes: 0, commands: [] };
  const card = resolveComposerCard(input) || input.parentElement || document;
  let chips = 0, quotes = 0;
  const commands = [];
  try {
    const chipNodes = card.querySelectorAll ? card.querySelectorAll('[data-composer-chip]') : [];
    chips = chipNodes.length;
  } catch (e) { /* noop */ }
  try {
    const cmdNodes = card.querySelectorAll ? card.querySelectorAll('[data-composer-command]') : [];
    for (const cm of cmdNodes) {
      const txt = (cm.textContent || '').trim();
      if (txt) commands.push(txt);
    }
  } catch (e) { /* noop */ }
  try {
    const qNodes = card.querySelectorAll ? card.querySelectorAll('[data-composer-quote]') : [];
    quotes = qNodes.length;
  } catch (e) { /* noop */ }

  let text = '';
  if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
    text = String(input.value || '');
  } else {
    try {
      if (typeof input.cloneNode === 'function') {
        const clone = input.cloneNode(true);
        if (clone.querySelectorAll) {
          for (const ch of clone.querySelectorAll('[data-composer-chip],[data-composer-command]')) {
            if (ch.remove) ch.remove();
          }
        }
        text = String(typeof clone.innerText === 'string' ? clone.innerText : (clone.textContent || ''));
      } else {
        text = String(typeof input.innerText === 'string' ? input.innerText : (input.textContent || ''));
      }
    } catch (e) {
      text = String(typeof input.innerText === 'string' ? input.innerText : (input.textContent || ''));
    }
  }
  return { text: text.trim(), chips, quotes, commands };
}

function resetManualLock() {
  state.autopilotManualLock = false;
  state.autopilotSawEmpty = false;
  state.autopilotLastScore = -1;
  state.autopilotTier = 0;
  state.autopilotReasonKey = '';
  state.autopilotReason = '';
  state.autopilotTargetLabel = '';
  state.autopilotWarpFlashT0 = 0;
  if (state.autopilotHudTimer) { clearTimeout(state.autopilotHudTimer); state.autopilotHudTimer = 0; }
}

function targetLabelForGear(idx, texts) {
  const raw = (Array.isArray(texts) && texts[idx]) ? texts[idx] : '';
  const ek = effortKeyFromCaption(raw);
  if (ek) return ek.toUpperCase();
  const n = (Array.isArray(texts) && texts.length) ? texts.length : (state.gearCount || 5);
  const ak = buildAnchorsFor(n)[idx] || 'leo';
  const shortMap = { leo: 'LOW', moon: 'LOW', sun: 'MED', deep: 'HIGH', horizon: 'MAX' };
  return shortMap[ak] || 'AUTO';
}

function previewAutopilotHud() {
  if (!state.on || !state.config.autopilot || state.autopilotManualLock) return;
  const sig = readDraftSignals();
  if (!sig.text && !sig.chips && !sig.quotes && (!sig.commands || !sig.commands.length)) {
    state.autopilotLastScore = -1;
    state.autopilotTier = 0;
    state.autopilotReasonKey = '';
    state.autopilotReason = '';
    state.autopilotTargetLabel = '';
    syncAutoHud();
    return;
  }
  const info = analyzeDraft(sig.text, sig);
  const texts = state.menuTexts;
  const eff = effectiveGearIndices(texts, state.gearCount || 5);
  const target = pickAutopilotGear(info.score, eff, state.gearIndex, state.autopilotLastScore, {
    menuTexts: texts,
    tier: info.tier,
    policy: state.config.autopilotPolicy,
  });
  state.autopilotLastScore = info.score;
  state.autopilotTier = info.tier;
  state.autopilotReasonKey = info.reasonKey;
  state.autopilotReason = info.reason;
  state.autopilotTargetLabel = targetLabelForGear(target, texts);
  syncAutoHud();
}

function evaluateAutopilotNow(overrideText, overrideMeta) {
  if (!state.on || !state.config.autopilot) return false;
  if (state.composing || state.generating || state.autopilotManualLock) return false;
  const now = perfNow();
  if (state.autopilotLastSwitchAt && (now - state.autopilotLastSwitchAt) < AUTOPILOT_COOLDOWN_MS) return false;

  const sig = overrideText !== undefined
    ? Object.assign({ text: String(overrideText || ''), chips: 0, quotes: 0, commands: [] }, overrideMeta || {})
    : readDraftSignals();
  if (!sig.text && !sig.chips && !sig.quotes && (!sig.commands || !sig.commands.length)) {
    state.autopilotLastScore = -1;
    state.autopilotTier = 0;
    state.autopilotReasonKey = '';
    state.autopilotReason = '';
    state.autopilotTargetLabel = '';
    syncAutoHud();
    return false;
  }

  const info = analyzeDraft(sig.text, sig);
  const score = info.score;
  const prevScore = state.autopilotLastScore;
  const policy = state.config.autopilotPolicy;
  state.autopilotTier = info.tier;
  state.autopilotReasonKey = info.reasonKey;
  state.autopilotReason = info.reason;

  // 若已探测过菜单项，先判断无需切档则直接刷新 HUD 并跳过（避免无意义开菜单）
  if (state.menuTexts && state.menuTexts.length >= 2) {
    const eff = effectiveGearIndices(state.menuTexts, state.menuTexts.length);
    const target = pickAutopilotGear(score, eff, state.gearIndex, prevScore, {
      menuTexts: state.menuTexts,
      tier: info.tier,
      policy,
    });
    state.autopilotLastScore = score;
    state.autopilotTargetLabel = targetLabelForGear(target, state.menuTexts);
    if (target === state.gearIndex) {
      syncAutoHud();
      return false;
    }
  } else {
    const effFallback = effectiveGearIndices(null, state.gearCount || 5);
    const targetFallback = pickAutopilotGear(score, effFallback, state.gearIndex, prevScore, {
      tier: info.tier,
      policy,
    });
    state.autopilotLastScore = score;
    state.autopilotTargetLabel = targetLabelForGear(targetFallback, null);
  }

  state.autopilotLastSwitchAt = now;
  state.autopilotWarpFlashT0 = now;
  syncAutoHud();
  if (state.autopilotHudTimer) clearTimeout(state.autopilotHudTimer);
  state.autopilotHudTimer = setTimeout(() => {
    state.autopilotHudTimer = 0;
    syncAutoHud();
  }, 2800);

  silentSwitchGear(texts => {
    const eff = effectiveGearIndices(texts, texts.length);
    const chosen = pickAutopilotGear(score, eff, state.gearIndex, prevScore, {
      menuTexts: texts,
      tier: info.tier,
      policy,
    });
    state.autopilotTargetLabel = targetLabelForGear(chosen, texts);
    syncAutoHud();
    return chosen;
  });
  return true;
}

function scheduleAutopilotEval() {
  if (!state.on || !state.config.autopilot || state.composing || state.generating || state.autopilotManualLock) return;
  if (state.autopilotTimer) clearTimeout(state.autopilotTimer);
  state.autopilotTimer = setTimeout(() => {
    state.autopilotTimer = 0;
    try { evaluateAutopilotNow(); }
    catch (err) { warnOnce('自动领航评估异常已忽略: ' + ((err && err.message) || err)); }
  }, AUTOPILOT_DEBOUNCE_MS);
}

function attachAutopilot() {
  const isFromComposer = ev => {
    const t = ev && ev.target;
    if (!t) return false;
    if (t.tagName === 'TEXTAREA') return true;
    if (t.getAttribute && (t.getAttribute('contenteditable') === 'true' || t.hasAttribute('data-lexical-editor'))) return true;
    if (t.closest && t.closest('[data-composer-input],[data-lexical-editor],[data-composer-card]')) return true;
    return false;
  };
  on(document, 'compositionstart', ev => {
    if (isFromComposer(ev)) state.composing = true;
  }, true);
  on(document, 'compositionend', ev => {
    if (isFromComposer(ev)) {
      state.composing = false;
      scheduleAutopilotEval();
      scheduleDraftSave();
    }
  }, true);
  on(document, 'focusout', () => {
    state.composing = false;
  }, true);
  on(document, 'input', ev => {
    if (!isFromComposer(ev)) return;
    if (ev && ev.isComposing) return;
    if (state.autopilotManualLock) {
      const sig = readDraftSignals();
      if (!sig.text && !sig.chips && !sig.quotes) {
        state.autopilotSawEmpty = true;
        scheduleDraftSave();
        return;
      }
      if (state.autopilotSawEmpty) {
        resetManualLock();
        syncReadoutFlags();
        syncPanel();
      }
    }
    previewAutopilotHud();
    scheduleAutopilotEval();
    scheduleDraftSave();
  }, true);
  on(document, 'paste', ev => {
    if (isFromComposer(ev)) {
      scheduleAutopilotEval();
      scheduleDraftSave();
    }
  }, true);
}

function detachAutopilot() {
  if (state.autopilotTimer) { clearTimeout(state.autopilotTimer); state.autopilotTimer = 0; }
  if (state.autopilotHudTimer) { clearTimeout(state.autopilotHudTimer); state.autopilotHudTimer = 0; }
  clearSilentTimers();
  state.composing = false;
  state.autopilotManualLock = false;
  state.autopilotSawEmpty = false;
  state.autopilotLastSwitchAt = 0;
  state.autopilotLastScore = -1;
  state.autopilotTier = 0;
  state.autopilotReasonKey = '';
  state.autopilotReason = '';
  state.autopilotTargetLabel = '';
  state.autopilotWarpFlashT0 = 0;
  state.internalSwitchInFlight = false;
  state.focusGuard = null;
}
