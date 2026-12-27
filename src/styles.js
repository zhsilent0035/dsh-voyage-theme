/* ══════════ 四、样式（极致克制 Apple visionOS / Linear 阳极曜石深空玻璃 + 实体曲面头盔光学流）══════════
   设计克制原则：
   - 95% 中性曜石黑与磨砂白玻璃层次（零荧光霓虹边、零外发光晕、零彩色边框污染）
   - 轨道色温属于窗外宇宙，仅以极微单点状态指示（刻度点、聚焦微边、待审批提醒）融入 UI
   - 控制台采用现代系统无衬线字体，仅在数字百分比与英文轨道铭牌保留等宽 tabular-nums */
function verifyStylesApplied() {
  if (typeof getComputedStyle !== 'function') return;
  try {
    const probe = getComputedStyle(document.body).getPropertyValue('--voyage-bg');
    if (!probe || !probe.trim()) {
      warnOnce('样式表未生效（可能被 CSP style-src 拦截），皮肤可能只有画布没有配色');
    }
  } catch (e) { /* noop */ }
}

const UI_SANS_FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", system-ui, sans-serif';

function buildStyles() {
  if (styleEl) styleEl.remove();
  styleEl = document.createElement('style');
  styleEl.id = 'voyage-styles';
  styleEl.dataset.plugin = 'dsh-voyage-theme';
  styleEl.dataset.pluginCss = 'dsh-voyage-theme/styles';
  const T = `${state.reduced ? REDUCED_COLOR_MS : 360}ms ease-out`;
  const BG_MS = state.reduced ? REDUCED_COLOR_MS : 600;
  const ENTRY = state.reduced ? REDUCED_ENTRY_MS : ENTRY_MS;
  const dswFallback = state.themeBridgeActive ? '' : `
  --dsw-alias-bg-base:transparent;
  --dsw-alias-link:var(--voyage-accent);
  --dsw-alias-state-business-primary:var(--voyage-accent);
  --dsw-alias-bg-document-selection:var(--voyage-accent-faint);
  --dsw-alias-label-deep-diving:var(--voyage-accent);
  --dsw-alias-label-deep-diving-shimmer:var(--voyage-accent-2);
  --dsw-alias-trajectory-accent:var(--voyage-accent);
  --dsw-alias-border-selected:var(--voyage-accent-dim);
  --dsw-alias-toast-action:var(--voyage-accent);`;

  styleEl.textContent = `
/* ═══ 远航：变量与五档色温大气层（感知均匀 oklab 混色 + 中性曜石深空基底）═══ */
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
  --voyage-glass:color-mix(in oklab,var(--voyage-bg) 50%,rgba(12,14,19,0.72));
  /* 侧栏：纯粹中性阳极曜石磨砂玻璃（绝不把侧栏染成彩色块） */
  --voyage-sidebar-glass:linear-gradient(180deg,rgba(11,13,18,0.62) 0%,rgba(8,10,14,0.50) 56%,rgba(10,12,17,0.60) 100%);
  --voyage-glass-card:linear-gradient(180deg,rgba(18,20,27,0.74) 0%,rgba(11,13,18,0.84) 100%);
  --voyage-glass-strong:rgba(13,15,20,0.94);
  --voyage-hairline:rgba(255,255,255,0.08);
  --voyage-hairline-hi:rgba(255,255,255,0.16);
}
html body[data-voyage-root]:not([data-ds-dark-theme]){
  --voyage-accent:var(--voyage-accent-light);
  --voyage-accent-2:var(--voyage-accent2-light);
  --voyage-grad:linear-gradient(135deg,var(--voyage-accent),var(--voyage-accent-2));
  --voyage-sidebar-glass:linear-gradient(180deg,rgba(248,252,255,0.62) 0%,rgba(242,248,255,0.48) 100%);
  --voyage-glass:rgba(248,250,254,0.72);
  --voyage-glass-card:rgba(255,255,255,0.80);
  --voyage-glass-strong:rgba(252,253,255,0.95);
  --voyage-hairline:rgba(15,23,42,0.10);
  --voyage-hairline-hi:rgba(15,23,42,0.18);
}
html body[data-voyage-root]{
  --voyage-accent-dim:color-mix(in oklab,var(--voyage-accent) 36%,transparent);
  --voyage-accent-faint:color-mix(in oklab,var(--voyage-accent) 10%,transparent);
  --voyage-accent-soft:color-mix(in oklab,var(--voyage-accent) 18%,transparent);
}

/* 深色五档专属底色 + 极克制远景大气微光（保持纯黑丝绒宇宙动态范围） */
html body[data-voyage-root][data-ds-dark-theme][data-voyage="0"]{
  --voyage-bg:${DARK_BG.leo};
  --voyage-atm:
radial-gradient(ellipse 104% 40% at 50% 108%,rgba(0,229,255,0.26) 0%,rgba(56,189,248,0.12) 38%,transparent 72%),
radial-gradient(ellipse 40% 28% at 12% 12%,rgba(56,189,248,0.08) 0%,transparent 66%);
}
html body[data-voyage-root][data-ds-dark-theme][data-voyage="1"]{
  --voyage-bg:${DARK_BG.moon};
  --voyage-atm:
radial-gradient(ellipse 68% 44% at 14% 102%,rgba(165,243,252,0.16) 0%,rgba(96,165,250,0.07) 44%,transparent 74%),
radial-gradient(ellipse 44% 34% at 88% 14%,rgba(96,165,250,0.08) 0%,transparent 68%);
}
html body[data-voyage-root][data-ds-dark-theme][data-voyage="2"]{
  --voyage-bg:${DARK_BG.sun};
  --voyage-atm:
radial-gradient(ellipse 60% 48% at 86% 10%,rgba(251,191,36,0.18) 0%,rgba(251,113,133,0.06) 38%,transparent 70%),
radial-gradient(ellipse 44% 34% at 8% 92%,rgba(251,113,133,0.07) 0%,transparent 68%);
}
html body[data-voyage-root][data-ds-dark-theme][data-voyage="3"]{
  --voyage-bg:${DARK_BG.deep};
  --voyage-atm:
radial-gradient(ellipse 48% 44% at 12% 24%,rgba(34,211,238,0.11) 0%,rgba(124,58,237,0.06) 44%,transparent 72%),
radial-gradient(ellipse 56% 48% at 86% 84%,rgba(167,139,250,0.15) 0%,rgba(76,29,149,0.08) 44%,transparent 72%);
}
html body[data-voyage-root][data-ds-dark-theme][data-voyage="4"]{
  --voyage-bg:${DARK_BG.horizon};
  --voyage-atm:
radial-gradient(circle at 78% 30%,rgba(255,158,61,0.15) 0%,rgba(244,63,94,0.05) 26%,transparent 52%),
radial-gradient(ellipse 36% 40% at 6% 80%,rgba(244,63,94,0.06) 0%,transparent 66%);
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
html:has(body[data-voyage-root][data-ds-dark-theme]){background-color:#03060E!important}
html body[data-voyage-root]{
  background-color:var(--voyage-bg)!important;
  background-image:var(--voyage-atm)!important;
  background-attachment:fixed!important;
  transition:background-color ${BG_MS}ms ease-out;
  caret-color:#F4F4F6;${dswFallback}
  --dsw-focus-ring-color:rgba(255,255,255,0.28);
  --dsh-scrollbar-thumb:rgba(255,255,255,0.16);
  --dsh-scrollbar-thumb-hover:rgba(255,255,255,0.30);
}
html body[data-voyage-root] > :is(#root,#app,[data-voyage-app]){position:relative;z-index:1}

/* 会话舞台穿透：只把大面积背景框架抠透 */
html body[data-voyage-root] :is(
  [class*="_frame"],[class*="_centerCol"],[class*="_mainPanel"],
  [class*="_scrollBody"],[data-phase],[data-voyage-stage-clear]
){background-color:transparent!important;background-image:none!important}

/* 仅隐藏运行时识别出的宿主底层背景画布，绝不误伤业务图表/PDF/绘图 canvas */
html body[data-voyage-root] canvas[data-voyage-bg-hidden]{display:none!important}

/* ═══ 阅读区文字保护遮罩（位于画布之上、内容之下，由 --voyage-scrim 独立控制浓度）═══ */
html body[data-voyage-root][data-ds-dark-theme] #voyage-overlay{
  background:radial-gradient(ellipse 52% 62% at 54% 46%,color-mix(in oklab,var(--voyage-bg) calc(var(--voyage-scrim,0.5) * 100%),transparent) 0%,transparent 74%);
}
html body[data-voyage-root]:not([data-ds-dark-theme]) #voyage-overlay{
  background:radial-gradient(ellipse 54% 62% at 56% 46%,rgba(252,253,255,0.24) 0%,transparent 76%);
  opacity:calc(var(--voyage-scrim,0.5) * 2);
}

/* ═══ 第一人称宇航员头盔 / 龙飞船穹顶光学面罩（支持 cupola / subtle / off 三形态）═══ */
html body[data-voyage-root] #voyage-visor{
  position:fixed;inset:0;pointer-events:none;z-index:15;overflow:hidden;
}
html body[data-voyage-root][data-voyage-visor="off"] #voyage-visor{
  display:none!important;
}
html body[data-voyage-root][data-ds-dark-theme] #voyage-visor{
  background:
    radial-gradient(ellipse 24% 22% at 0% 0%,rgba(2,3,6,0.58) 0%,rgba(2,3,6,0.16) 56%,transparent 100%),
    radial-gradient(ellipse 24% 22% at 100% 0%,rgba(2,3,6,0.58) 0%,rgba(2,3,6,0.16) 56%,transparent 100%),
    radial-gradient(ellipse 24% 22% at 0% 100%,rgba(2,3,6,0.62) 0%,rgba(2,3,6,0.18) 56%,transparent 100%),
    radial-gradient(ellipse 24% 22% at 100% 100%,rgba(2,3,6,0.62) 0%,rgba(2,3,6,0.18) 56%,transparent 100%),
    radial-gradient(ellipse 94% 92% at 50% 48%,transparent 66%,rgba(1,2,5,0.16) 86%,rgba(0,1,3,0.44) 100%);
}
html body[data-voyage-root][data-ds-dark-theme][data-voyage-visor="subtle"] #voyage-visor{
  background:radial-gradient(ellipse 94% 92% at 50% 48%,transparent 72%,rgba(1,2,5,0.12) 89%,rgba(0,1,3,0.28) 100%);
}
html body[data-voyage-root]:not([data-ds-dark-theme]) #voyage-visor{
  background:radial-gradient(ellipse 90% 88% at 50% 48%,transparent 72%,rgba(15,23,42,0.06) 100%);
}
/* 极微弱曲面玻璃自然漫反射（严格零 border、零荧光框） */
html body[data-voyage-root][data-ds-dark-theme] #voyage-visor::before{
  content:"";position:absolute;inset:0;pointer-events:none;
  background:
    radial-gradient(ellipse 46% 9% at 68% 0%,rgba(232,240,255,0.055) 0%,transparent 70%),
    radial-gradient(ellipse 32% 10% at 18% 100%,rgba(220,232,250,0.035) 0%,transparent 70%);
  opacity:0.9;
  transition:opacity 360ms ease;
}
/* 跃迁期间极外缘曲面玻璃微弱掠射（由 WebGL 主导视觉，CSS 仅做极轻补充） */
html body[data-voyage-root][data-ds-dark-theme] #voyage-visor::after{
  content:"";position:absolute;inset:0;pointer-events:none;opacity:0;
  background:radial-gradient(ellipse 88% 86% at 50% 48%,
    transparent 78%,
    color-mix(in oklab,var(--voyage-accent) 8%,transparent) 92%,
    color-mix(in oklab,var(--voyage-accent-2) 16%,rgba(240,246,255,0.06)) 100%);
  transition:opacity 240ms ease-out;
}
html body[data-voyage-root][data-ds-dark-theme][data-voyage-warping="charge"] #voyage-visor::after{opacity:0.42}
html body[data-voyage-root][data-ds-dark-theme][data-voyage-warping="warp"] #voyage-visor::after{opacity:0.85}
html body[data-voyage-root][data-ds-dark-theme][data-voyage-warping="snap"] #voyage-visor::after{opacity:0.28;transition:opacity 360ms ease-out}

/* ═══ 舷窗玻璃：极致克制的中性曜石与磨砂玻璃（Apple visionOS / Linear 级材质，告别霓虹花哨）═══ */
html body[data-voyage-root][data-voyage-glass] :is([class*="_sidebarCol"],aside){
  position:relative;
  background:var(--voyage-sidebar-glass)!important;
  backdrop-filter:blur(10px);
  -webkit-backdrop-filter:blur(10px);
  border-right:1px solid var(--voyage-hairline)!important;
  box-shadow:none;
  transition:border-color ${T},background ${T};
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
/* 侧栏右缘：极克制建筑感中性 1px 细白折射线（零霓虹发光） */
html body[data-voyage-root][data-voyage-glass] [class*="_sidebarCol"]::after{
  content:"";position:absolute;top:12%;bottom:12%;right:-1px;width:1px;pointer-events:none;z-index:5;
  background:linear-gradient(180deg,transparent 0%,rgba(255,255,255,0.10) 50%,transparent 100%);
  opacity:0.85;
}
/* 「+ 新会话」：Linear 建筑感中性按键 */
html body[data-voyage-root] [class*="_sidebarCol"] :is(button[class*="_new"],button[class*="_create"],button[aria-label*="新会话"],button[aria-label*="New"]){
  background:rgba(255,255,255,0.045)!important;
  border:1px solid var(--voyage-hairline)!important;
  border-top-color:var(--voyage-hairline-hi)!important;
  box-shadow:inset 0 1px 0 0 rgba(255,255,255,0.08);
  transition:background 180ms ease,border-color 180ms ease;
}
html body[data-voyage-root] [class*="_sidebarCol"] :is(button[class*="_new"],button[class*="_create"],button[aria-label*="新会话"],button[aria-label*="New"]):hover{
  background:rgba(255,255,255,0.085)!important;
  border-color:rgba(255,255,255,0.18)!important;
  box-shadow:inset 0 1px 0 0 rgba(255,255,255,0.14);
}
html body[data-voyage-root] [class*="_sidebarCol"] :is([role="treeitem"],[class*="_sessionRow"],[class*="_navItem"]):hover{
  background:rgba(255,255,255,0.045)!important;
}
/* 普通卡片：中性暗玻璃，无 backdrop-filter、无发光边 */
html body[data-voyage-root][data-voyage-glass] [class*="_card"]{
  background:var(--voyage-glass-card)!important;
  border-color:var(--voyage-hairline)!important;
  box-shadow:inset 0 1px 0 0 rgba(255,255,255,0.06),0 12px 32px -16px rgba(0,0,0,0.72);
  transition:border-color ${T},box-shadow ${T},background ${T};
}
/* 输入舱：Apple visionOS 纯净中性磨砂玻璃 + 极轻纯白光标镜面聚光（保留 blur(12px) 满足显存预算） */
html body[data-voyage-root][data-voyage-glass] :is([class*="_composerCard"],[class*="_card"]:has(textarea),[data-voyage-composer]){
  position:relative;
  background:
    radial-gradient(360px circle at var(--voyage-spot-x,50%) var(--voyage-spot-y,0%),rgba(255,255,255,0.055) 0%,transparent 62%),
    var(--voyage-glass-card)!important;
  backdrop-filter:blur(12px) saturate(165%);
  -webkit-backdrop-filter:blur(12px) saturate(165%);
  border:1px solid rgba(255,255,255,0.095)!important;
  border-top-color:rgba(255,255,255,0.18)!important;
  box-shadow:
    inset 0 1px 0 0 rgba(255,255,255,0.14),
    inset 0 -1px 2px 0 rgba(0,0,0,0.45),
    0 24px 54px -20px rgba(0,0,0,0.84);
  transition:border-color 220ms ease,box-shadow 220ms ease;
}
html body[data-voyage-root]:not([data-ds-dark-theme])[data-voyage-glass] :is([class*="_composerCard"],[class*="_card"]:has(textarea),[data-voyage-composer]){
  background:var(--voyage-glass-card)!important;
}
/* 输入舱聚焦：克制的中性白微提亮，拒绝廉价荧光光环 */
html body[data-voyage-root][data-voyage-glass] :is([class*="_composerCard"],[class*="_card"]:has(textarea),[data-voyage-composer]):focus-within{
  border-color:rgba(255,255,255,0.20)!important;
  border-top-color:rgba(255,255,255,0.30)!important;
  box-shadow:
    inset 0 1px 0 0 rgba(255,255,255,0.22),
    inset 0 -1px 2px 0 rgba(0,0,0,0.48),
    0 28px 60px -18px rgba(0,0,0,0.88);
}
/* 生成中输入舱底边 1px 极细银白→轨道色微光流动（克制不刺眼） */
html body[data-voyage-root][data-voyage-generating] :is([class*="_composerCard"],[class*="_card"]:has(textarea),[data-voyage-composer])::after{
  content:"";position:absolute;left:18px;right:18px;bottom:0;height:1px;border-radius:1px;pointer-events:none;
  background:linear-gradient(90deg,transparent 0%,rgba(255,255,255,0.35) 35%,color-mix(in oklab,var(--voyage-accent) 70%,#FFFFFF) 50%,rgba(255,255,255,0.35) 65%,transparent 100%);
  background-size:200% 100%;
  animation:voyage-beam 2.0s linear infinite;
  opacity:0.82;
}
@keyframes voyage-beam{
  0%{background-position:150% 0}
  100%{background-position:-50% 0}
}
/* 弹层 / 菜单 / 对话框高不透明度兜底（无 backdrop-filter） */
html body[data-voyage-root] :is([role="dialog"]:not(#voyage-panel),[role="alertdialog"],[role="menu"],[role="listbox"],[data-radix-popper-content-wrapper] > *){
  background:var(--voyage-glass-strong)!important;
  border-color:var(--voyage-hairline);
}

/* ═══ 克制行动点（纯白钛银高对比发送键，零廉价霓虹外发光）═══ */
html body[data-voyage-root][data-ds-dark-theme] :is(button[type="submit"],[class*="_sendBtn"],[class*="_sendButton"],button[aria-label*="发送"],button[aria-label*="Send"]):not(:disabled){
  background-color:#F1F5F9!important;
  border-color:rgba(255,255,255,0.35)!important;
  color:#090B10!important;
  box-shadow:0 2px 10px -4px rgba(0,0,0,0.55);
  transition:background-color 180ms ease,box-shadow 180ms ease,transform 140ms ease;
}
html body[data-voyage-root][data-ds-dark-theme] :is(button[type="submit"],[class*="_sendBtn"],[class*="_sendButton"],button[aria-label*="发送"],button[aria-label*="Send"]):not(:disabled):hover{
  background-color:#FFFFFF!important;
  box-shadow:0 4px 16px -4px rgba(255,255,255,0.22);
}
html body[data-voyage-root]:not([data-ds-dark-theme]) :is(button[type="submit"],[class*="_sendBtn"],[class*="_sendButton"],button[aria-label*="发送"],button[aria-label*="Send"]):not(:disabled){
  background-color:var(--voyage-accent)!important;
  border-color:var(--voyage-accent)!important;
}
html body[data-voyage-root][data-voyage-generating] :is(button[type="submit"],[class*="_sendBtn"],[class*="_sendButton"]){
  animation:voyage-thruster 2.6s ease-in-out infinite;
}
@keyframes voyage-thruster{
  0%,100%{opacity:0.88}
  50%{opacity:1}
}
/* 选中会话：纯净中性磨砂选中态 + 左侧 2px 极细指示条 */
html body[data-voyage-root] :is([class*="_sessionRow"][class*="_selected"],[role="treeitem"][aria-selected="true"]){
  background:rgba(255,255,255,0.075)!important;
  box-shadow:inset 2px 0 0 0 rgba(255,255,255,0.72);
  transition:background ${T},box-shadow ${T};
}
html body[data-voyage-root] [role="tab"][aria-selected="true"]{
  color:#FFFFFF!important;
  border-bottom-color:rgba(255,255,255,0.85)!important;
}
html body[data-voyage-root] :is(pre,blockquote){
  border-left:1.5px solid rgba(255,255,255,0.16);
}

/* ═══ 用户气泡（纯净中性暗玻璃，绝不染橙/染蓝）═══ */
html body[data-voyage-root][data-ds-dark-theme] [data-message-bubble]{
  background:rgba(255,255,255,0.065)!important;
  border:1px solid rgba(255,255,255,0.10)!important;
  box-shadow:inset 0 1px 0 0 rgba(255,255,255,0.10),0 10px 24px -16px rgba(0,0,0,0.65);
  transition:background ${T},border-color ${T};
}
html body[data-voyage-root]:not([data-ds-dark-theme]) [data-message-bubble]{
  background:var(--voyage-accent-faint)!important;
  border:1px solid var(--voyage-accent-dim)!important;
  transition:background ${T},border-color ${T};
}

/* ═══ AI 消息块：极简建筑感 1px 中性细线（彻底移除彩色霓虹发光）═══ */
html body[data-voyage-root] [data-chat-flow-key]:not([data-chat-group-key]):not([data-chat-flow-kind="user"]):not([data-chat-flow-kind="steering"]):not([data-chat-flow-kind="turn-trigger"]){
  position:relative;padding-left:14px;
}
html body[data-voyage-root] [data-chat-flow-key]:not([data-chat-group-key]):not([data-chat-flow-kind="user"]):not([data-chat-flow-kind="steering"]):not([data-chat-flow-kind="turn-trigger"])::before{
  content:"";position:absolute;left:0;top:3px;bottom:3px;width:1px;border-radius:1px;
  background:linear-gradient(180deg,rgba(255,255,255,0.22) 0%,rgba(255,255,255,0.07) 55%,transparent 100%);
  opacity:var(--voyage-line,0.55);
  transition:opacity 360ms ease-out;
}
html body[data-voyage-root][data-voyage-generating] [data-chat-flow-key]:not([data-chat-group-key]):not([data-chat-flow-kind="user"]):not([data-chat-flow-kind="steering"]):not([data-chat-flow-kind="turn-trigger"])::before{
  background:linear-gradient(180deg,transparent 0%,rgba(255,255,255,0.25) 42%,#FFFFFF 50%,rgba(255,255,255,0.25) 58%,transparent 100%);
  background-size:100% 240%;
  animation:voyage-signal 2.4s ease-in-out infinite;
}
@keyframes voyage-signal{
  0%{background-position:0% 100%;opacity:0.45}
  50%{opacity:0.95}
  100%{background-position:0% -100%;opacity:0.45}
}
html body[data-voyage-root]:not([data-voyage-generating]) [data-chat-flow-key]::before{transition:opacity 300ms ease-out}

/* ═══ 正文精致微件（纯净中性代码片与代码块，拒绝彩色装饰边）═══ */
html body[data-voyage-root][data-ds-dark-theme] :not(pre) > code{
  background:rgba(255,255,255,0.06)!important;
  border:1px solid rgba(255,255,255,0.09)!important;
  border-radius:5px;
  padding:1px 5px;
}
html body[data-voyage-root]:not([data-ds-dark-theme]) :not(pre) > code{
  background:color-mix(in oklab,var(--voyage-accent) 10%,rgba(255,255,255,0.82))!important;
  border:1px solid color-mix(in oklab,var(--voyage-accent) 24%,transparent)!important;
  border-radius:5px;
  padding:1px 5px;
}
html body[data-voyage-root] table :is(tr,th,td){
  border-color:rgba(255,255,255,0.08)!important;
}
html body[data-voyage-root][data-ds-dark-theme] pre{
  background:rgba(9,11,16,0.86)!important;
  border:1px solid rgba(255,255,255,0.08);
  border-left:1.5px solid rgba(255,255,255,0.18)!important;
  box-shadow:inset 0 1px 0 0 rgba(255,255,255,0.05),0 12px 28px -16px rgba(0,0,0,0.75);
}
html body[data-voyage-root]:not([data-ds-dark-theme]) pre{
  background:color-mix(in oklab,var(--voyage-bg) 62%,rgba(255,255,255,0.86))!important;
  border-color:color-mix(in oklab,var(--voyage-accent) 26%,transparent);
}
/* 顶部极克制 1px 气密微光丝（仅 0.24 极低存在感，告别彩虹灯带） */
html body[data-voyage-root]::before{
  content:"";position:fixed;top:0;left:0;right:0;height:1px;pointer-events:none;z-index:20;
  background:linear-gradient(90deg,transparent 0%,rgba(255,255,255,0.22) 50%,transparent 100%);
  opacity:0.24;
  transition:opacity 400ms ease;
}
html body[data-voyage-root][data-ds-dark-theme][data-voyage="4"]::before{
  background:linear-gradient(90deg,transparent 0%,rgba(255,255,255,0.16) 44%,#FFF6DE 48.8%,#010104 49.4%,#010104 50.6%,#FFF6DE 51.2%,rgba(255,255,255,0.16) 56%,transparent 100%);
  opacity:0.36;
}

/* ═══ 新消息入场（只对新增节点）═══ */
html body[data-voyage-root] .voyage-enter{animation:voyage-enter ${ENTRY}ms cubic-bezier(0.22,1,0.36,1)}
@keyframes voyage-enter{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}

/* ═══ 读数行（极简精密航天仪表铭牌：中性哑光钛黑 + 仅激活刻度点带一丝微光）═══ */
#voyage-readout{
  /* 右下角有宿主的「回到底部」浮圆按钮，铭牌右移 54px 让位 */
  position:absolute;right:54px;bottom:calc(100% + 8px);
  display:inline-flex;align-items:center;gap:7px;
  white-space:nowrap;width:max-content;
  padding:2px 11px;border-radius:999px;corner-shape:round;
  /* 铭牌常驻小件：不挂 backdrop-filter（省去常驻 GPU 合成层） */
  background:rgba(13,15,21,0.88);
  border:1px solid rgba(255,255,255,0.10);
  border-top-color:rgba(255,255,255,0.16);
  box-shadow:inset 0 1px 0 0 rgba(255,255,255,0.09),0 6px 18px -10px rgba(0,0,0,0.82);
  font-family:${MONO_FONT};font-size:9.5px;line-height:16px;font-variant-numeric:tabular-nums;
  letter-spacing:0.12em;color:rgba(226,232,240,0.84);opacity:0.95;
  pointer-events:auto;cursor:pointer;height:18px;z-index:2;
  transition:border-color 180ms ease,color 180ms ease,background 180ms ease;
}
html body[data-voyage-root]:not([data-ds-dark-theme]) #voyage-readout{
  background:rgba(252,253,255,0.92);
  color:var(--voyage-accent);
  border-color:var(--voyage-accent-dim);
  box-shadow:0 4px 12px -6px rgba(15,23,42,0.18);
}
#voyage-readout:hover{
  background:rgba(22,25,34,0.94);
  border-color:rgba(255,255,255,0.22);
  color:#FFFFFF;
}
/* 舰桥控制台：Apple visionOS / Linear 中性磨砂深空浮层 + 独立 px 标尺（不受宿主 fontSize:20 撑大） */
#voyage-panel{
  position:fixed;z-index:500;width:276px;box-sizing:border-box;
  padding:13px 14px 12px;border-radius:16px;overflow:hidden;
  background:
    radial-gradient(240px circle at var(--voyage-spot-x,50%) var(--voyage-spot-y,0%),rgba(255,255,255,0.06) 0%,transparent 65%),
    linear-gradient(180deg,rgba(20,23,30,0.88) 0%,rgba(12,14,19,0.94) 100%);
  backdrop-filter:blur(28px) saturate(180%);
  -webkit-backdrop-filter:blur(28px) saturate(180%);
  border:1px solid rgba(255,255,255,0.11);
  border-top-color:rgba(255,255,255,0.20);
  box-shadow:
    0 32px 72px -18px rgba(0,0,0,0.88),
    0 0 0 1px rgba(0,0,0,0.50),
    inset 0 1px 0 0 rgba(255,255,255,0.14);
  font-family:${UI_SANS_FONT};font-size:12px;line-height:1.35;color:rgba(241,245,249,0.92);letter-spacing:0.01em;
}
/* 1px 顶部切面高光光刃 */
#voyage-panel::before{
  content:"";position:absolute;top:0;left:24px;right:24px;height:1px;pointer-events:none;
  background:linear-gradient(90deg,transparent 0%,rgba(255,255,255,0.32) 50%,transparent 100%);
}
html body[data-voyage-root]:not([data-ds-dark-theme]) #voyage-panel{
  background:rgba(252,253,255,0.94);
  color:#0F172A;
  border-color:rgba(15,23,42,0.12);
}
#voyage-panel[hidden],#voyage-panel [hidden]{display:none!important}
#voyage-panel .vp-title{
  display:flex;align-items:center;gap:7px;
  font-size:11.5px;font-weight:500;letter-spacing:0.02em;
  color:rgba(241,245,249,0.90);margin-bottom:9px;
}
#voyage-panel .vp-tabs{
  display:grid;grid-template-columns:repeat(3,1fr);gap:3px;
  padding:3px;border-radius:10px;margin-bottom:10px;
  background:rgba(255,255,255,0.04);
  border:1px solid rgba(255,255,255,0.06);
}
#voyage-panel .vp-tabs button{
  padding:4.5px 4px;border-radius:7px;font-size:11px;border-color:transparent;background:transparent;
}
#voyage-panel .vp-seg{
  display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;margin:7px 0 2px;
}
#voyage-panel .vp-seg button{padding:5px 4px;font-size:10.5px}
#voyage-panel .vp-inline{
  display:flex;align-items:center;gap:5px;margin-top:6px;
}
#voyage-panel .vp-mem-row{
  display:flex;align-items:center;gap:6px;margin-top:7px;
  padding:5px 8px;border-radius:8px;
  background:rgba(255,255,255,0.03);
  border:1px solid rgba(255,255,255,0.06);
}
#voyage-panel .vp-mem-row span{flex:0 0 auto;font-size:10.5px;color:rgba(203,213,225,0.64)}
#voyage-panel .vp-mem-val{
  flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  font-family:${MONO_FONT};font-size:10px;color:rgba(241,245,249,0.88);
  background:transparent!important;border:none!important;padding:0!important;
}
#voyage-panel .vp-mini-btn{
  flex:0 0 auto!important;padding:4px 8px!important;font-size:10px!important;
}
/* 铭牌尾端上下文 >80% 极简微点（<80% 完全隐形，零新增进度条） */
#voyage-readout .voyage-ctx-dot{
  display:none;width:4.5px;height:4.5px;border-radius:50%;corner-shape:round;flex-shrink:0;
}
#voyage-readout[data-voyage-ctx-level="warn"] .voyage-ctx-dot{
  display:inline-block;background:#F59E0B;
}
#voyage-readout[data-voyage-ctx-level="crit"] .voyage-ctx-dot{
  display:inline-block;background:#F43F5E;
}
#voyage-panel .vp-title::before{
  content:"";width:5px;height:5px;border-radius:50%;corner-shape:round;
  background:var(--voyage-accent);
}
#voyage-panel .vp-status{
  margin-left:auto;font-style:normal;font-size:10px;font-weight:500;letter-spacing:0.02em;
  padding:1.5px 8px;border-radius:999px;corner-shape:round;
  background:rgba(255,255,255,0.08);
  border:1px solid rgba(255,255,255,0.12);
  color:rgba(241,245,249,0.88);
}
#voyage-panel .vp-sep{
  height:1px;margin:10px 0;
  background:rgba(255,255,255,0.07);
}
#voyage-panel .vp-orbits{
  display:grid;grid-template-columns:repeat(6,1fr);gap:4px;margin-bottom:8px;
}
#voyage-panel .vp-orbits button{padding:5px 2px;font-size:10px;font-family:${MONO_FONT};letter-spacing:0.02em}
#voyage-readout[data-voyage-autopilot]::before{
  content:"";width:4.5px;height:4.5px;border-radius:50%;corner-shape:round;flex-shrink:0;
  background:var(--voyage-accent-2);
}
#voyage-readout[data-voyage-locked]::after{
  content:"\u25C8";font-size:8.5px;line-height:1;opacity:0.72;margin-left:1px;
}
/* ═══ 自动领航实时因果胶囊（极克制哑光钛黑胶囊）═══ */
#voyage-auto-hud{
  position:absolute;right:54px;bottom:calc(100% + 33px);
  display:inline-flex;align-items:center;gap:6px;
  white-space:nowrap;width:max-content;
  padding:2px 10px;border-radius:999px;corner-shape:round;
  background:rgba(13,15,21,0.90);
  border:1px solid rgba(255,255,255,0.10);
  border-top-color:rgba(255,255,255,0.16);
  box-shadow:inset 0 1px 0 0 rgba(255,255,255,0.08),0 6px 16px -10px rgba(0,0,0,0.78);
  font-family:${UI_SANS_FONT};font-size:10.5px;line-height:15px;font-variant-numeric:tabular-nums;
  letter-spacing:0.01em;color:rgba(226,232,240,0.84);opacity:0.95;
  pointer-events:auto;cursor:pointer;height:18px;z-index:2;
  transition:border-color 220ms ease,color 220ms ease;
}
#voyage-auto-hud[data-voyage-hud-warp]{
  border-color:rgba(255,255,255,0.28);
  color:#FFFFFF;
}
html body[data-voyage-root]:not([data-ds-dark-theme]) #voyage-auto-hud[data-voyage-hud-warp]{
  color:var(--voyage-accent);
}
#voyage-panel .vp-row{display:flex;align-items:center;gap:9px;margin-bottom:4px}
#voyage-panel .vp-row span{flex:0 0 auto;font-size:11.5px;color:rgba(203,213,225,0.74)}
#voyage-panel .vp-row b{flex:0 0 38px;text-align:right;font-family:${MONO_FONT};font-size:11px;font-variant-numeric:tabular-nums;font-weight:500;color:rgba(248,250,252,0.92)}
#voyage-panel input[type=range]{
  flex:1 1 auto;min-width:0;height:14px;appearance:none;background:transparent;cursor:pointer;
}
#voyage-panel input[type=range]::-webkit-slider-runnable-track{
  height:3px;border-radius:999px;
  background:rgba(255,255,255,0.16);
}
#voyage-panel input[type=range]::-webkit-slider-thumb{
  appearance:none;width:12px;height:12px;margin-top:-4.5px;border-radius:50%;corner-shape:round;
  background:#FFFFFF;border:1px solid rgba(0,0,0,0.18);
  box-shadow:0 1px 4px rgba(0,0,0,0.55);
}
#voyage-panel .vp-toggles,#voyage-panel .vp-foot{display:flex;gap:5px;flex-wrap:wrap}
#voyage-panel .vp-toggles{margin-bottom:0}
#voyage-panel button{
  flex:1 1 auto;padding:6px 8px;border-radius:8px;cursor:pointer;
  font-family:inherit;font-size:11px;font-weight:450;letter-spacing:0.01em;
  color:rgba(203,213,225,0.72);
  background:rgba(255,255,255,0.03);
  border:1px solid rgba(255,255,255,0.07);
  transition:background 160ms ease,border-color 160ms ease,color 160ms ease;
}
#voyage-panel button:hover{
  background:rgba(255,255,255,0.075);
  border-color:rgba(255,255,255,0.14);
  color:#FFFFFF;
}
/* 激活态：Apple visionOS 纯净中性磨砂白玻璃（高级克制，彻底告别廉价荧光色块） */
#voyage-panel button.vp-on{
  color:#FFFFFF;
  font-weight:500;
  background:rgba(255,255,255,0.14);
  border-color:rgba(255,255,255,0.24);
  box-shadow:inset 0 1px 0 0 rgba(255,255,255,0.22);
}
html body[data-voyage-root]:not([data-ds-dark-theme]) #voyage-panel button.vp-on{
  color:#FFFFFF;
  background:#0F172A;
  border-color:transparent;
}
.voyage-scale{display:inline-flex;align-items:center;gap:3.5px;flex-shrink:0}
.voyage-dot{
  width:3.5px;height:3.5px;border-radius:50%;corner-shape:round;
  background:rgba(255,255,255,0.20);opacity:0.65;
  transition:transform 200ms ease,background-color 200ms ease,opacity 200ms ease;
}
.voyage-dot:nth-child(1){transition-delay:0ms}
.voyage-dot:nth-child(2){transition-delay:60ms}
.voyage-dot:nth-child(3){transition-delay:120ms}
.voyage-dot:nth-child(4){transition-delay:180ms}
.voyage-dot:nth-child(5){transition-delay:240ms}
.voyage-dot-passed{
  background:rgba(255,255,255,0.48);opacity:0.85;
}
.voyage-dot-active{
  background:var(--voyage-accent);opacity:1;transform:scale(1.32);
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
html body[data-voyage-root] [data-voyage-anchor]:focus-visible{outline:1px solid rgba(255,255,255,0.35);outline-offset:2px}
html body[data-voyage-root] [role=menuitemradio]{transition:color 300ms ease-out}
html body[data-voyage-root] [role=menuitemradio][aria-checked=true]{color:#FFFFFF}
html body[data-voyage-root] [class*=triggerEffort]{color:rgba(241,245,249,0.92)}

html body[data-voyage-root] :is(button[type="submit"],[class*="_sendBtn"],[class*="_sendButton"],button[aria-label*="发送"],button[aria-label*="Send"]):is(:disabled,[aria-disabled="true"]){
  background-color:rgba(255,255,255,0.10)!important;
  border-color:rgba(255,255,255,0.08)!important;
  color:rgba(255,255,255,0.35)!important;
}

/* ═══ Agent 等待审批琥珀光带呼吸（唯一醒目语义色提醒）═══ */
html body[data-voyage-root][data-voyage-awaiting]::before{
  background:linear-gradient(90deg,transparent 0%,#F59E0B 26%,#FDE68A 50%,#F59E0B 74%,transparent 100%)!important;
  animation:voyage-awaiting-pulse 2.2s ease-in-out infinite;
}
html body[data-voyage-root][data-voyage-awaiting] .voyage-dot-active{
  background:#F59E0B!important;
}
@keyframes voyage-awaiting-pulse{
  0%,100%{opacity:0.48}
  50%{opacity:1}
}

/* ═══ 自动领航静默切档（瞬时隐藏 Radix 菜单防闪烁）═══ */
html body[data-voyage-root][data-voyage-silent-switch] :is([role="menu"],[data-radix-popper-content-wrapper]){
  opacity:0!important;pointer-events:none!important;transition:none!important;animation:none!important;
}

/* ═══ 移动端 / 窄屏响应式适配（<= 767px）═══ */
@media (max-width:767px){
  #voyage-readout{right:12px;font-size:9px;padding:2px 8px;gap:5px}
  #voyage-auto-hud{right:12px;bottom:calc(100% + 30px);font-size:9.5px;padding:2px 7px}
  #voyage-panel{width:min(256px,calc(100vw - 20px))}
  #voyage-panel button{min-height:28px;padding:5px 7px}
}

/* ═══ reduced-transparency 无障碍降级 ═══ */
@media (prefers-reduced-transparency:reduce){
  html body[data-voyage-root][data-voyage-glass] :is([class*="_sidebarCol"],aside,[class*="_composerCard"],[class*="_card"]:has(textarea),[data-voyage-composer]),
  #voyage-panel{
    backdrop-filter:none!important;-webkit-backdrop-filter:none!important;
    background:var(--voyage-glass-strong)!important;
  }
}

/* ═══ reduced-motion 降级 ═══ */
@media (prefers-reduced-motion:reduce){
  html body[data-voyage-root],
  html body[data-voyage-root] [data-message-bubble],
  html body[data-voyage-root] [role=menuitemradio],
  html body[data-voyage-root] [class*="_card"]{transition:none!important}
  html body[data-voyage-root] [data-chat-flow-key]::before{animation:none!important;transition:none!important}
  html body[data-voyage-root][data-voyage-awaiting]::before{animation:none!important}
  html body[data-voyage-root][data-voyage-generating] :is(button[type="submit"],[class*="_sendBtn"],[class*="_sendButton"]){animation:none!important}
  html body[data-voyage-root][data-voyage-generating] :is([class*="_composerCard"],[class*="_card"]:has(textarea),[data-voyage-composer])::after{animation:none!important}
  html body[data-voyage-root] .voyage-enter{animation:voyage-enter-rm ${REDUCED_ENTRY_MS}ms linear}
  @keyframes voyage-enter-rm{from{opacity:0}to{opacity:1}}
  #voyage-readout,#voyage-readout .voyage-readout-layer,.voyage-dot,#voyage-visor::before,#voyage-visor::after{animation:none!important;transition:none!important}
}
`;
  document.head.appendChild(styleEl);
  verifyStylesApplied();
}
