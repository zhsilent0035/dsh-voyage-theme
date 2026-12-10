// voyage-theme 自测：不起浏览器，用最小 DOM 桩直接跑 client.js 的档位映射、渲染层叠、画布保护与生命周期。
// 用法：node tools/selftest-gear.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const srcPath = resolve(here, '..', 'client.js');

const src = readFileSync(srcPath, 'utf8');
let failures = 0;
const ok = (cond, msg, extra) => {
  if (cond) { console.log('  ✓ ' + msg); return; }
  failures++;
  console.log('  ✗ ' + msg + (extra === undefined ? '' : '  → ' + JSON.stringify(extra)));
};

/* ───────────────── 最小 DOM 桩 ───────────────── */
function fakeCtx() {
  const target = { filter: '', globalAlpha: 1, lineWidth: 1, strokeStyle: '', fillStyle: '' };
  const calls = {};
  const ctx = new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      return (..._a) => {
        calls[k] = (calls[k] || 0) + 1;
        if (k === 'createLinearGradient' || k === 'createRadialGradient') return { addColorStop() {} };
        return undefined;
      };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
  ctx._calls = calls;
  return ctx;
}

function makeNode(tag = 'div') {
  const n = {
    tagName: String(tag).toUpperCase(),
    id: '',
    className: '',
    nodeType: 1,
    children: [],
    attrs: new Map(),
    _sel: {},
    _closest: new Set(),
    _matches: new Set(),
    _listeners: {},
    style: { setProperty() {}, removeProperty() {} },
    dataset: {},
    textContent: '',
    isConnected: true,
    offsetWidth: 0,
    parentElement: null,
    get firstChild() { return this.children[0] || null; },
    get nextSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx >= 0 ? (this.parentElement.children[idx + 1] || null) : null;
    },
    classList: {
      _s: new Set(),
      add(...a) { a.forEach(x => this._s.add(x)); },
      remove(...a) { a.forEach(x => this._s.delete(x)); },
      contains(x) { return this._s.has(x); },
      toggle(x, force) {
        const on = force === undefined ? !this._s.has(x) : !!force;
        if (on) this._s.add(x); else this._s.delete(x);
        return on;
      },
    },
    setAttribute(k, v) { this.attrs.set(k, String(v)); },
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
    hasAttribute(k) { return this.attrs.has(k); },
    removeAttribute(k) { this.attrs.delete(k); },
    appendChild(c) {
      if (c.parentElement) c.parentElement.removeChild(c);
      this.children.push(c); c.parentElement = this; c.isConnected = true; return c;
    },
    insertBefore(c, ref) {
      if (c.parentElement) c.parentElement.removeChild(c);
      const idx = ref ? this.children.indexOf(ref) : -1;
      if (idx >= 0) this.children.splice(idx, 0, c);
      else this.children.push(c);
      c.parentElement = this; c.isConnected = true; return c;
    },
    removeChild(c) { this.children = this.children.filter(x => x !== c); c.parentElement = null; c.isConnected = false; },
    remove() { if (this.parentElement) this.parentElement.removeChild(this); },
    addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); },
    removeEventListener(type, fn) { this._listeners[type] = (this._listeners[type] || []).filter(f => f !== fn); },
    querySelector(sel) { return (this._sel[sel] || [])[0] || null; },
    querySelectorAll(sel) { return this._sel[sel] || []; },
    matches(sel) { return this._matches.has(sel); },
    closest(sel) { let e = this; while (e) { if (e._closest && e._closest.has(sel)) return e; e = e.parentElement; } return null; },
    getContext() { this._ctx = this._ctx || fakeCtx(); return this._ctx; },
    getBoundingClientRect() { return this._rect || { width: 0, height: 0, left: 0, top: 0 }; },
  };
  return n;
}

const registry = Object.create(null);
const created = [];
const doc = {
  documentElement: { lang: 'zh-CN' },
  head: makeNode('head'),
  body: makeNode('body'),
  hidden: false,
  _listeners: {},
  createElement: tag => { const n = makeNode(tag); created.push(n); return n; },
  querySelector(sel) { return (registry[sel] || [])[0] || null; },
  querySelectorAll(sel) { return registry[sel] || []; },
  addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); },
  removeEventListener(type, fn) { this._listeners[type] = (this._listeners[type] || []).filter(f => f !== fn); },
  emit(type, ev) { for (const fn of (this._listeners[type] || [])) fn(ev); },
};

// 模拟宿主 #root 及两块 canvas：一块是会话区背景画布，一块是业务图表画布
const appRoot = makeNode('div');
appRoot.id = 'root';
doc.body.appendChild(appRoot);
registry['#root'] = [appRoot];

const hostBgCanvas = makeNode('canvas');
hostBgCanvas.className = 'an3WzG_canvas';
hostBgCanvas._computed = { zIndex: '-1', position: 'absolute', pointerEvents: 'none' };
hostBgCanvas._rect = { width: 1200, height: 760, left: 280, top: 40 };

const chartCanvas = makeNode('canvas');
chartCanvas.className = 'echarts-plot';
chartCanvas._computed = { zIndex: 'auto', position: 'relative', pointerEvents: 'auto' };
chartCanvas._rect = { width: 640, height: 320, left: 320, top: 120 };

registry['canvas'] = [hostBgCanvas, chartCanvas];

const rafQueue = [];
let rafId = 1;
let nowMs = 1000;
const mq = {
  matches: false, _l: [],
  addEventListener(t, fn) { this._l.push(fn); },
  removeEventListener(t, fn) { this._l = this._l.filter(f => f !== fn); },
  fire(matches) { this.matches = matches; for (const fn of this._l) fn({ matches }); },
};

class MO { constructor(cb) { this.cb = cb; } observe() {} disconnect() {} }

const win = {
  __ModuleLoader__: null,
  __VOYAGE_DEBUG__: true,
  innerWidth: 1280,
  innerHeight: 800,
  devicePixelRatio: 2,
  // 真实浏览器里每个 media query 是独立的 MediaQueryList；
  // 早先这里对所有 query 返回同一个对象，forced-colors 判定会误共享 reduced 的状态。
  matchMedia: (q) => {
    if (!win._mqMap) win._mqMap = new Map();
    if (/prefers-reduced-motion/.test(q)) return mq;
    if (!win._mqMap.has(q)) {
      win._mqMap.set(q, {
        matches: false, _l: [],
        addEventListener(t, fn) { this._l.push(fn); },
        removeEventListener(t, fn) { this._l = this._l.filter(f => f !== fn); },
        fire(v) { this.matches = v; for (const fn of this._l) fn({ matches: v }); },
      });
    }
    return win._mqMap.get(q);
  },
  _listeners: {},
  addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); },
  removeEventListener(type, fn) { this._listeners[type] = (this._listeners[type] || []).filter(f => f !== fn); },
};

const getComputedStyleStub = el => (el && el._computed) || { zIndex: 'auto', position: 'static', pointerEvents: 'auto' };

let mod = null;
win.__ModuleLoader__ = { load({ factory }) { mod = factory(() => ({})); } };

const consoleStub = { warn: (...a) => console.log('    [plugin warn]', ...a), log: () => {}, error: console.error };

const idleQueue = [];
let idleId = 1;
let idleCanceled = 0;
const reqIdle = cb => { const id = idleId++; idleQueue.push({ id, cb }); return id; };
const cancelIdleStub = id => {
  const i = idleQueue.findIndex(e => e.id === id);
  if (i >= 0) { idleQueue.splice(i, 1); idleCanceled++; }
};

const run = new Function(
  'window', 'document', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame',
  'requestIdleCallback', 'cancelIdleCallback',
  'MutationObserver', 'navigator', 'console', 'setTimeout', 'clearTimeout', 'getComputedStyle',
  src,
);
const req = cb => { const id = rafId++; rafQueue.push({ id, cb }); return id; };
const cancel = id => { const i = rafQueue.findIndex(e => e.id === id); if (i >= 0) rafQueue.splice(i, 1); };
run(win, doc, { now: () => nowMs }, req, cancel, reqIdle, cancelIdleStub,
  MO, { language: 'zh-CN' }, consoleStub, () => 0, () => {}, getComputedStyleStub);

/* ───────────────── 1. 纯函数：档位→锚点 ───────────────── */
console.log('\n[1] buildAnchorsFor：档位到锚点，不许出现相邻两档完全相同');
const D = win.__voyageDebug;
ok(D && D.buildAnchorsFor, '调试钩子可用（window.__VOYAGE_DEBUG__ 打开时暴露纯函数）');

const order = D.ANCHOR_ORDER;
for (let n = 1; n <= 12; n++) {
  const keys = D.buildAnchorsFor(n);
  const idx = keys.map(k => order.indexOf(k));
  const monotonic = idx.every((v, i) => i === 0 || v >= idx[i - 1]);
  const noMidRepeat = n > 5 ? true : new Set(keys).size === keys.length;
  const headIsLeo = idx[0] === 0;
  const tailIsHorizon = idx[idx.length - 1] === (n === 1 ? 0 : order.length - 1);
  ok(keys.length === n && monotonic && headIsLeo && tailIsHorizon && noMidRepeat,
    `${String(n).padStart(2)} 档 → [${keys.join(',')}]`,
    { len: keys.length, monotonic, unique: new Set(keys).size });
}

console.log('\n[1b] 固定表必须原样返回（4/5 档世界的设计映射）');
ok(JSON.stringify(D.buildAnchorsFor(4)) === JSON.stringify(['leo', 'moon', 'deep', 'horizon']), '4 档 = leo/moon/deep/horizon');
ok(JSON.stringify(D.buildAnchorsFor(5)) === JSON.stringify(['leo', 'moon', 'sun', 'deep', 'horizon']), '5 档 = leo/moon/sun/deep/horizon');

/* ───────────────── 2. 纯函数：caption → 档位 ───────────────── */
console.log('\n[2] captionGearIndex & normText：跨 provider 档位阶梯');
for (const [key, want] of [['off', 0], ['low', 1], ['high', 2], ['max', 3]]) {
  ok(D.captionGearIndex(key, 4) === want, `4 档：${key} → ${want}`);
}
for (const count of [5, 6]) {
  const seq = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].map(k => D.captionGearIndex(k, count));
  const increasing = seq.every((v, i) => i === 0 || v >= seq[i - 1]);
  ok(increasing, `${count} 档：阶梯顺序不反 ${JSON.stringify(seq)}`);
  ok(D.captionGearIndex('off', count) === 0 && D.captionGearIndex('max', count) === count - 1,
    `${count} 档：两端精确（off→0, max→${count - 1}）`);
}
ok(D.effortKeyFromCaption('Xhigh') === 'xhigh', 'xhigh 文案能识别');
ok(D.effortKeyFromCaption('Medium') === 'medium', 'medium 文案能识别');
ok(D.effortKeyFromCaption('  Extra   High  ') === 'xhigh', '多余空白经 normText 归一后正确识别');
ok(D.effortKeyFromCaption('High · 更多推理') === 'high', '文案带说明时按前缀识别');

/* ───────────────── 3. 纯英文铭牌文案 ───────────────── */
console.log('\n[3] formatReadout：纯英文、无序号、无单位后缀');
D.state.gearCount = 4;
D.state.anchorKeys = D.buildAnchorsFor(4);
D.state.gearIndex = 3;
const ro4 = D.formatReadout(3);
ok(ro4 === 'EVENT HORIZON', '4 档第 4 档 = ' + ro4);
ok(!/\d/.test(ro4), '铭牌不再出现任何数字序号');
ok(!/·/.test(ro4), '铭牌不再出现分隔点与单位后缀');

// 语言不再影响铭牌（langObs 已删除，文案固定英文）
doc.documentElement.lang = 'en-US';
ok(D.formatReadout(3) === 'EVENT HORIZON', '切英文后铭牌不变 = ' + D.formatReadout(3));
doc.documentElement.lang = 'zh-CN';
ok(D.formatReadout(3) === 'EVENT HORIZON', '切中文后铭牌仍是英文 = ' + D.formatReadout(3));

D.state.gearCount = 6;
D.state.anchorKeys = D.buildAnchorsFor(6);
D.state.gearIndex = 3;
ok(D.formatReadout(3) === 'DEEP SPACE', '6 档第 4 档 = ' + D.formatReadout(3));
ok(D.formatReadout(D.state.anchorKeys.length - 1) === 'EVENT HORIZON', '6 档末档 = ' + D.formatReadout(D.state.anchorKeys.length - 1));
for (let i = 0; i < 5; i++) ok(typeof D.formatReadout(i) === 'string' && D.formatReadout(i).length > 0, '第 ' + (i+1) + ' 档文案非空: ' + D.formatReadout(i));

console.log('\n[3b] 6 档相邻两档的渲染参数必须不同');
const p3 = D.paramsAtGear(3), p4 = D.paramsAtGear(4);
ok(p3.stars !== p4.stars || p3.bright !== p4.bright || p3.arc !== p4.arc,
  'gear4 与 gear5 参数不同', { p3, p4 });

/* ───────────────── 4. 生命周期 + 层叠 + 画布保护 + 跃迁/复位 ───────────────── */
console.log('\n[4] 生命周期：enable → 层叠与画布保护 → 6 档点击/跃迁 → 运动复位 → reduced → 配置 → disable');
const span = makeNode('span'); span.textContent = 'High';
span._closest.add('[class*=triggerEffort]');
const host = makeNode('div');
const trigger = makeNode('button');
trigger.setAttribute('aria-haspopup', 'menu');
trigger._sel['[class*=triggerEffort]'] = [span];
trigger.parentElement = host; host.children.push(trigger);

const labels = ['Default', 'Low', 'Medium', 'High', 'Xhigh', 'Max'];
const items = labels.map((t, i) => {
  const n = makeNode('button');
  n.textContent = t;
  n.setAttribute('role', 'menuitemradio');
  n.setAttribute('aria-checked', i === 4 ? 'true' : 'false');
  n._closest.add('[role=menuitemradio]');
  return n;
});
const menu = makeNode('div');
menu.setAttribute('role', 'menu');
menu._sel['[role=menuitemradio]'] = items;
for (const it of items) { it.parentElement = menu; it._closest.add('[role=menu]'); }

registry['button[aria-haspopup=menu]'] = [trigger];
registry['[role=menu]'] = [menu];
registry['[data-chat-flow-key]'] = [];
registry['[data-chat-running]'] = [];

let cleanup = null;
let threw = null;
try { mod.apply({ effect(fn) { cleanup = fn(); } }); } catch (e) { threw = e; }
ok(!threw, 'apply() 不抛异常', threw && String(threw.stack || threw));
ok(doc.body.hasAttribute('data-voyage-root'), 'body 挂上 data-voyage-root');
ok(doc.body.hasAttribute('data-voyage-glass'), 'body 挂上 data-voyage-glass（舷窗玻璃）');
ok(appRoot.hasAttribute('data-voyage-app'), '#root 标记 data-voyage-app（抬升至 z-index:1）');

// 层叠架构校验：canvas 在 body 最前、z-index:0、无全屏 mix-blend-mode；overlay 紧随其后
const cv = doc.body.children.find(n => n.id === 'voyage-canvas');
const ov = doc.body.children.find(n => n.id === 'voyage-overlay');
ok(!!cv && doc.body.children[0] === cv, '主 canvas 插在 body 最前（位于 #root 之下）');
ok(!!cv && cv.style.zIndex === '0' && !cv.style.mixBlendMode, '主 canvas 使用 z-index:0 且无全屏 mixBlendMode', { z: cv && cv.style.zIndex, mix: cv && cv.style.mixBlendMode });
ok(!!ov && doc.body.children[1] === ov && ov.style.zIndex === '0', '#voyage-overlay 位于 canvas 之后、#root 之前');

// 宿主 canvas 保护校验：只藏背景画布，绝不误伤业务图表 canvas
ok(hostBgCanvas.hasAttribute('data-voyage-bg-hidden'), '宿主底层背景 canvas 被精准隐藏');
ok(!chartCanvas.hasAttribute('data-voyage-bg-hidden'), '业务图表 canvas 未被误伤隐藏');

/* 样式表自检：模板字符串插值一旦写错（${ANCHORS.x.dark2} 拼错、变量不存在）
   CSS 会静默失效，浏览器不报错——这里把输出当文本查一遍。 */
const styleNode = created.find(n => n.id === 'voyage-styles');
const css = styleNode ? String(styleNode.textContent || '') : '';
ok(css.length > 8000, '样式表已注入且非空', css.length);
ok((css.match(/\{/g) || []).length === (css.match(/\}/g) || []).length,
  'CSS 花括号配平', { open: (css.match(/\{/g) || []).length, close: (css.match(/\}/g) || []).length });
ok(!/undefined|NaN|\[object Object\]/.test(css), 'CSS 无 undefined / NaN / [object Object] 插值泄漏');
ok(['--voyage-accent-2', '--voyage-sidebar-glass', '#voyage-panel', '--voyage-atm', '#voyage-overlay']
  .every(t => css.indexOf(t) >= 0), '双色光谱 / 侧栏玻璃 / 控制台 / 大气层 / 护盾样式齐备');
ok(!/@import|url\(/.test(css), '样式表不含外部 @import / url()（零外链请求）');
// 内存与稳定性方案的静态落地校验（v1.4.0）
const readoutCss = (css.match(/#voyage-readout\{[^}]*\}/) || [''])[0];
ok(!/(^|[;{\s])backdrop-filter\s*:/.test(readoutCss), '铭牌不再挂 backdrop-filter（省一个常驻合成层）');
ok(/\bright:\s*54px/.test(readoutCss), '铭牌右移 54px');
ok(/const DPR_MAX = 1\.5/.test(src) && /const CANVAS_DPR_MAX = 1\.25/.test(src), '主画布 DPR 封顶 1.25、离屏 1.5');
ok(/function getBundle\(/.test(src) && /function disposeBundle\(/.test(src) && /pendingBundle/.test(src), '天体离屏升级为双 bundle 缓存 + 空闲预热槽');
ok(/disposeAllBundles\(\)/.test(src), '切主题/缩放/恢复/禁用时统一释放所有 bundle 与 idle 回调');
ok(/function buildSunBundle/.test(src) && /function buildPulsarBundle/.test(src) && /function buildRingBundle/.test(src), 'Medium 轻量日食 / High 脉冲星 / Max 卡冈图雅黑洞渲染器已接入');
ok(/PULSAR_TILT = -32 \* Math\.PI \/ 180/.test(src), '脉冲星喷流倾角 -32°');
ok(/function pruneDetached\(/.test(src), '游离 DOM 定期回收已接入');
ok(/contextlost/.test(src) && /contextrestored/.test(src), '画布 context 丢失/恢复已处理');
ok(/state\.renderErrors >= 5/.test(src), '渲染连续 5 次异常自动停帧');
ok(/W < 16 \|\| H < 16/.test(src), '0×0 最小化窗口守卫');
ok(/readoutTimer = setTimeout/.test(src), '铭牌快速连切有清场兜底');
ok(/sx: Math\.round\(ox \* dpr\)/.test(src), '星点 sprite 合并为单张图集（按设备像素存源矩形）');
// v1.5.0 流畅度与特效结构校验
ok(/const FEATURE_APPEAR_MS = 350/.test(src) && /state\.featureAppearT0 = perfNow\(\)/.test(src), '切档天体 350ms 跃迁浮现已记时');
ok(/const FPS_LADDER = \[60, 30, 20\]/.test(src), '自适应帧率阶梯锁定 [60, 30, 20]（最低不低于 20fps）');
ok(/state\.vsyncMs/.test(src) && /state\.frameDiv = div/.test(src), '帧循环采用 vsync 整数分频（消除 33/50ms 抖动）');
ok(/function ensureDustLayer\(/.test(src) && /function ensureSunFlareLayer\(/.test(src), '远景星尘与太阳镜头拉丝已离屏预渲染');
ok(/checkedCanvases/.test(src) && /mutationsAddCanvas/.test(src), 'canvas 仅检查一次（WeakSet）且仅在新增 canvas 时扫描');
ok(/if \(!state\.generating\) clearOpaqueStage\(\)/.test(src), 'AI 生成中跳过 clearOpaqueStage 避免强制重排');
ok(/g\.filter = 'blur\(3px\)';/.test(src), '磁层内环加 blur(3px) 等离子柔光');
ok(/globalAlpha = 0\.35;/.test(src), '磁层外环透明度降到 0.35，不再像铁丝环');
ok(/const sweep =/.test(src) && /state\.pulsePhase/.test(src) && /ctx2d\.ellipse\(0, 0, rr, rr \* 0\.30/.test(src), 'High 脉冲星具备灯塔扫束、心跳脉冲与激波环');
ok(/L\.wind/.test(src) && /g\.bezierCurveTo\(/.test(src), 'High 脉冲星具备偶极磁力线与脉冲星风云');
ok(/L\.photon/.test(src) && /L\.streakHot/.test(src) && /isArch/.test(src) && /state\.gravPhase/.test(src), 'Max 黑洞具备光子环闪烁、拖尾 sprite、上光拱微粒与生成中引力波涟漪');
ok(/L\.swirl/.test(src) && /L\.knot/.test(src) && /cIsco/.test(src) && /pushHorizonGlint/.test(src), 'Max 黑洞具备 3D 旋转螺旋涡盘、聚束耀斑热斑、蓝白 ISCO 临界环与星辰坠落微闪');
ok(/frontH = Math\.max\(24/.test(src) && /photonSize = Math\.ceil\(r \* 3\.2\)/.test(src), 'Max 黑洞采用窄条带前景盘与紧凑光子环方框显著压降显存');
ok(/\[data-voyage="4"\]::before/.test(css), 'Max 事件视界顶部舰桥光带具备奇点暗核剪影');
ok(/function buildSunBundle/.test(src) && /L\.star/.test(src) && !/coronaA/.test(src), 'Medium 日食精简为轻量 2 层（静态日冕蚀盘 + 6 芒星芒呼吸）');
ok(/focus-within/.test(css) && /voyage-beam/.test(css), '输入舱聚焦呼吸与生成中底部双色流光已加');

// ── 包名三处一致性强校验（防止 package.json / cordis.patch.yml / client.js 错位导致安装后不加载）──
{
  const pkgJson = JSON.parse(readFileSync(resolve(here, '..', 'package.json'), 'utf8'));
  const patchYml = readFileSync(resolve(here, '..', 'cordis.patch.yml'), 'utf8');
  const patchName = (patchYml.match(/name:\s*['"]?([^\s'"]+)['"]?/) || [])[1];
  const clientId = (src.match(/__ModuleLoader__\.load\(\{\s*id:\s*['"]([^'"]+)['"]/) || [])[1];
  ok(!!pkgJson.name && patchName === pkgJson.name && clientId === pkgJson.name,
    'package.json / cordis.patch.yml / client.js 三处包名完全一致',
    { pkg: pkgJson.name, patch: patchName, client: clientId });
}

// ── v1.5.0：毛玻璃精准收窄（普通 _card 与弹层不挂 backdrop-filter）──
{
  const plainCardCss = (css.match(/html body\[data-voyage-root\]\[data-voyage-glass\] \[class\*="_card"\]\{[^}]*\}/) || [''])[0];
  ok(!!plainCardCss && !/backdrop-filter\s*:/.test(plainCardCss), '普通 _card 规则不含 backdrop-filter（消除消息流重模糊）', plainCardCss);
  const composerCss = (css.match(/html body\[data-voyage-root\]\[data-voyage-glass\] :is\(\[class\*="_composerCard"\],\[class\*="_card"\]:has\(textarea\),\[data-voyage-composer\]\)\{[^}]*\}/) || [''])[0];
  ok(!!composerCss && /backdrop-filter:blur\(12px\)/.test(composerCss), '输入舱专属规则保留 blur(12px) 毛玻璃');
  const dialogCss = (css.match(/html body\[data-voyage-root\] :is\(\[role="dialog"[^\n]*\)\{[^}]*\}/) || [''])[0];
  ok(!!dialogCss && !/backdrop-filter\s*:/.test(dialogCss), '弹层/菜单不再挂 backdrop-filter');
  const fw = (css.match(/[^\n]*focus-within[^\n]*/) || [''])[0];
  ok(fw && !/data-voyage-anchor/.test(fw), '聚焦选择器不再含 [data-voyage-anchor]', fw);
  ok(/function calcAppearInto\(/.test(src) && /out\.a = e;/.test(src), '复用对象 calcAppearInto 消除每帧闭包分配，不透明度 0→1');
  ok(/updateLerpParams\(now\)/.test(src) && /state\.lerpParams/.test(src), '参数过渡复用 state.lerpParams 消除每帧对象分配');
}
// ── v1.5.0 配置迁移、p90 自适应与稳定性校验 ──
{
  const D2 = win.__voyageDebug;
  const before = D2.state.config.intensity;
  D2.updateConfig({ intensity: '8abc' });
  ok(D2.state.config.intensity === 1.0, '脏数值回落到默认强度而不是 0', D2.state.config.intensity);
  D2.updateConfig({ intensity: 99 });
  ok(D2.state.config.intensity === 1.5, '超界强度被夹到 1.5', D2.state.config.intensity);
  D2.updateConfig({ fps: 999 });
  ok(D2.state.config.fps === 60, '非法帧率回落到 60', D2.state.config.fps);
  D2.updateConfig({ fps: 30 });
  ok(D2.state.config.fps === 60, '旧版 fps:30 自动迁移为 60', D2.state.config.fps);
  D2.updateConfig({ fps: 15 });
  ok(D2.state.config.fps === 60, '旧版 fps:15 自动迁移为 60', D2.state.config.fps);
  D2.updateConfig({ __proto__: { pollutedFlag: 1 } });
  ok(({}).pollutedFlag === undefined, '配置中的 __proto__ 不会污染 Object.prototype');
  D2.updateConfig({ intensity: before });

  // p90 自适应：先降画质 2→1→0，再降帧率 60→30→20，且永不低于 20
  D2.state.quality = 2; D2.state.fpsCap = 60; D2.resetPerf();
  for (let i = 0; i < 135; i++) D2.trackFrameCost(25, 16.67);
  ok(D2.state.quality === 1 && D2.state.fpsCap === 60, '首次超预算先降画质 Q2→Q1，帧率保持 60', { q: D2.state.quality, cap: D2.state.fpsCap });
  for (let i = 0; i < 135; i++) D2.trackFrameCost(25, 16.67);
  ok(D2.state.quality === 0 && D2.state.fpsCap === 60, '再次超预算降画质 Q1→Q0', { q: D2.state.quality, cap: D2.state.fpsCap });
  for (let i = 0; i < 135; i++) D2.trackFrameCost(25, 16.67);
  ok(D2.state.fpsCap === 30, '画质到底后再降帧率 60→30', D2.state.fpsCap);
  for (let i = 0; i < 135; i++) D2.trackFrameCost(25, 33.33);
  ok(D2.state.fpsCap === 20, '继续超预算降至最低 20fps', D2.state.fpsCap);
  for (let i = 0; i < 135; i++) D2.trackFrameCost(25, 50);
  ok(D2.state.fpsCap === 20, '帧率锁死下限 20fps 不再下探', D2.state.fpsCap);
  // 恢复原状
  D2.state.quality = 2; D2.state.fpsCap = 60; D2.resetPerf();

  // WeakSet 去重：重复调用 hideHostBgCanvases 不再重复测量 chartCanvas 布局
  let rectReads = 0;
  const origRect = chartCanvas.getBoundingClientRect;
  chartCanvas.getBoundingClientRect = () => { rectReads++; return origRect.call(chartCanvas); };
  D2.hideHostBgCanvases();
  D2.hideHostBgCanvases();
  chartCanvas.getBoundingClientRect = origRect;
  ok(rectReads === 0, '已检业务 canvas 记入 WeakSet，重复调用不再触发 getBoundingClientRect', rectReads);

  // 监听器兜底：宿主事件流不能被皮肤的异常打断
  const fakeEl = { _l: [], addEventListener(type, fn) { this._l.push(fn); }, removeEventListener() {} };
  let reached = false;
  D2.on(fakeEl, 'click', () => { throw new Error('boom'); });
  D2.on(fakeEl, 'click', () => { reached = true; });
  let escaped = null;
  try { for (const fn of fakeEl._l.slice()) fn({}); } catch (e) { escaped = e; }
  ok(!escaped && reached, '监听器异常被吞掉，后续处理与宿主逻辑继续执行', escaped && escaped.message);
  ok(D2.state.handlerErrors >= 1, '异常计数已记录', D2.state.handlerErrors);
  ok(/function safeObserve/.test(src), 'MutationObserver 回调有统一兜底');
  ok(/INSTANCE_KEY/.test(src) && /claimInstance/.test(src), '存在单实例保护');
  ok(/verifyStylesApplied/.test(src), '样式注入后有 CSP 生效自检');
  ok(!/performance\.now\(\);\s*\n\s*if \(state\.config\.warp\)/.test(src), 'setGear 改用 perfNow（无 performance 环境不抛错）');
}
// R2/R3/R5 的落地校验：抠透明不再靠 class 盲扫、面板层级降档、高对比度走 JS 而非 CSS
ok(/right:54px/.test(css), '铭牌右移 54px（避开宿主「回到底部」圆钮）');
ok(/z-index:500/.test(css) && !/2147483000/.test(css), '控制台层级 500，仍低于宿主弹窗');
ok(!/forced-colors/.test(css), '样式表里不写 forced-colors 硬覆盖（改由 JS 直接 disable）');
ok(/data-voyage-stage-clear/.test(css), '抠透明仍以 data-voyage-stage-clear 精确打标为准');

// 点击菜单项
try { doc.emit('click', { target: items[4] }); } catch (e) { threw = e; }
ok(!threw, '点击菜单项不抛异常', threw && String(threw.stack || threw));
ok(doc.body.getAttribute('data-voyage') === '3', '6 档选 Xhigh → data-voyage=3（deep 锚点）', doc.body.getAttribute('data-voyage'));

const readout = doc.body.children.concat(host.children).find(n => n.id === 'voyage-readout');
const scale = readout && readout.children.find(c => c.className === 'voyage-scale');
ok(!!scale && scale.children.length === 5, '读数行包含 5 段轨道刻度点');
ok(!!scale && scale.children[3].classList.contains('voyage-dot-active'), 'deep 锚点点亮第 4 颗刻度点');
const readoutText = readout ? readout.children.map(c => c.textContent).filter(Boolean).join(' | ') : '(未挂载)';
ok(/DEEP SPACE/.test(readoutText), '读数行 = ' + readoutText);

console.log('  · 驱动 6 帧 rAF（验 sprite + 条带弧光 + 静态星尘层 + 脉冲星/黑洞/日食实机绘制）');
let frames = 0;
try {
  while (rafQueue.length && frames < 6) { const { cb } = rafQueue.shift(); nowMs += 16.67; cb(nowMs); frames++; }
} catch (e) { threw = e; }
ok(!threw, `${frames} 帧渲染无异常`, threw && String(threw.stack || threw));
ok(!!cv && cv._ctx._calls.drawImage >= 1, '星点 sprite、静态星尘层与天体走离屏预渲染层（drawImage 被调用）', cv && cv._ctx._calls.drawImage);
// v1.2 三阶瑞利散射：离屏层依次用 blur(16px) / blur(4px) 再画 1x 晨线，故按前缀判定
const arcLayer = created.find(n => n !== cv && n._ctx && typeof n._ctx.filter === 'string' && n._ctx.filter.indexOf('blur(') === 0);
ok(!!arcLayer, '弧光在离屏层上做 blur（主画布不再设 filter）', arcLayer && arcLayer._ctx.filter);
ok(!!arcLayer && arcLayer.height < win.innerHeight * win.devicePixelRatio * 0.5,
  '弧光离屏层采用底部条带高度（显著节省显存）', arcLayer && { w: arcLayer.width, h: arcLayer.height });
ok(!!cv && !(typeof cv._ctx.filter === 'string' && cv._ctx.filter.indexOf('blur(') === 0), '主画布 ctx.filter 未被污染', cv && cv._ctx.filter);

console.log('  · 换档跃迁、空闲预热与三档天体渲染（sun / horizon / leo）');
D.setGear(2, true); // Medium (sun, parallax)
if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 16.67; cb(nowMs); }
D.setGear(5, true); // 升到 Max (horizon, converge)
ok(D.state.warpT0 > 0 && D.state.warpDir === 1, '升档触发正向跃迁（warpDir=1）');
ok(idleQueue.length > 0, '切档自动排队 requestIdleCallback 预构建目标天体 bundle');
// 执行一次 idle 回调预热 horizon，并在生成中驱动黑洞渲染（含引力波涟漪）
D.state.generating = true;
if (idleQueue.length) idleQueue.shift().cb();
if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 16.67; cb(nowMs); }
if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 16.67; cb(nowMs); }
D.state.generating = false;
D.setGear(0, true); // 降回 Default (leo, twinkle)
ok(D.state.warpT0 > 0 && D.state.warpDir === -1, '降档触发反向跃迁（warpDir=-1）');
if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 16.67; cb(nowMs); }
ok(D.state.rehomeT0 > 0, '从 converge 切回 twinkle 自动触发星星位置平滑复位（rehomeT0）');

console.log('  · 运行时配置与性能遥测入口（window.__voyageConfig）');
ok(!!win.__voyageConfig && typeof win.__voyageConfig.perf === 'function', 'window.__voyageConfig 及 perf() 可用');
const perfSnap = win.__voyageConfig.perf();
ok(['fps', 'vsyncMs', 'divisor', 'quality', 'p50', 'p90', 'longFrames'].every(k => k in perfSnap),
  'perf() 返回完整性能遥测字段', perfSnap);
win.__voyageConfig.set({ glass: false, readout: false });
ok(!doc.body.hasAttribute('data-voyage-glass'), '关闭 glass 后移除 data-voyage-glass');
ok(readout.style.display === 'none', '关闭 readout 后隐藏读数行');
win.__voyageConfig.reset();
ok(doc.body.hasAttribute('data-voyage-glass') && readout.style.display === '', 'reset() 恢复默认配置');

console.log('  · 迷你控制台（点铭牌展开 → 滑块 / 开关 / 帧率 / 重置 / 收起）');
try { (readout._listeners.click || []).slice().forEach(fn => fn({ target: readout, stopPropagation() {} })); } catch (e) { threw = e; }
ok(!threw, '点读数铭牌不抛异常', threw && String(threw.stack || threw));
const panel = created.find(n => n.id === 'voyage-panel');
ok(!!panel, '控制台浮层已创建');
ok(!!panel && !panel.hasAttribute('hidden'), '控制台展开（移除 hidden）');
ok(!!D.state.panelSlider && D.state.panelSlider.type === 'range', '强度滑块已挂上');
const warpBtn = panel && panel.children.flatMap(c => (c.children || [])).find(c => c.dataset && c.dataset.k === 'warp');
ok(!!warpBtn, '找到「换档跃迁」开关');
let cfgThrew = null;
try { (warpBtn._listeners.click || []).forEach(fn => fn({})); } catch (e) { cfgThrew = e; }
ok(!cfgThrew && D.state.config.warp === false, '关掉换档跃迁后 config.warp === false', cfgThrew && String(cfgThrew.stack || cfgThrew));
try { (warpBtn._listeners.click || []).forEach(fn => fn({})); } catch (e) { cfgThrew = e; }
ok(D.state.config.warp === true, '再点一次恢复 config.warp === true');
const fpsBtns = panel ? panel.children.flatMap(c => (c.children || [])).filter(c => c.dataset && c.dataset.fps) : [];
ok(fpsBtns.length === 2, '帧率按钮精简为 2 档（流畅 60 / 静态）', fpsBtns.length);
if (fpsBtns[1]) try { (fpsBtns[1]._listeners.click || []).forEach(fn => fn({})); } catch (e) { cfgThrew = e; }
ok(D.state.config.fps === 0, '切到静态（0fps）生效', D.state.config.fps);
if (fpsBtns[0]) try { (fpsBtns[0]._listeners.click || []).forEach(fn => fn({})); } catch (e) { cfgThrew = e; }
ok(D.state.config.fps === 60, '切回流畅 60 生效', D.state.config.fps);
try { (readout._listeners.click || []).slice().forEach(fn => fn({ target: readout, stopPropagation() {} })); } catch (e) { threw = e; }
ok(!!panel && panel.hasAttribute('hidden'), '再点铭牌收起控制台');
win.__voyageConfig.reset();

console.log('  · 运行中切换 prefers-reduced-motion');
try { mq.fire(true); } catch (e) { threw = e; }
ok(!threw, 'reduced-motion 打开不抛异常', threw && String(threw.stack || threw));
const beforeFrames = frames;
try { for (let i = 0; i < 3 && rafQueue.length; i++) { const { cb } = rafQueue.shift(); nowMs += 16.67; cb(nowMs); frames++; } } catch (e) { threw = e; }
ok(!threw && frames === beforeFrames, 'reduced 后 rAF 循环停止（不再排队帧）', { beforeFrames, frames });
try { mq.fire(false); } catch (e) { threw = e; }
ok(!threw && rafQueue.length > 0, '关闭 reduced 后循环被重新拉起');

console.log('  · disable 彻底还原');
D.prewarmBundle('deep'); // 故意留一个未触发的 idle 回调验证 disable 会清理
const idleBeforeDisable = idleQueue.length;
try { cleanup(); } catch (e) { threw = e; }
ok(!threw, 'disable() 不抛异常', threw && String(threw.stack || threw));
ok(idleBeforeDisable > 0 && idleQueue.length === 0 && idleCanceled > 0, 'disable() 后空闲预构建回调已取消', { idleBeforeDisable, left: idleQueue.length, idleCanceled });
ok(!doc.body.children.includes(panel), 'disable() 后控制台浮层已从 body 摘除');
ok(rafQueue.length === 0, 'disable() 后没有残留的 rAF 排队', rafQueue.length);
ok(!doc.body.hasAttribute('data-voyage-root'), 'data-voyage-root 已移除');
ok(!doc.body.hasAttribute('data-voyage-glass'), 'data-voyage-glass 已移除');
ok(!doc.body.hasAttribute('data-voyage'), 'data-voyage 已移除');
ok(!appRoot.hasAttribute('data-voyage-app'), 'data-voyage-app 已移除');
ok(!hostBgCanvas.hasAttribute('data-voyage-bg-hidden'), '宿主背景 canvas 隐藏标记已还原');
ok(!doc.body.children.some(n => n.id === 'voyage-canvas'), 'canvas 已移除');
ok(!doc.body.children.some(n => n.id === 'voyage-overlay'), 'overlay 已移除');
ok((doc._listeners.click || []).length === 0, 'document 上的 capture click 监听已解绑', (doc._listeners.click || []).length);
ok((doc._listeners.visibilitychange || []).length === 0, 'visibilitychange 监听已解绑', (doc._listeners.visibilitychange || []).length);

console.log('\n' + (failures ? `✗ ${failures} 项失败` : '✓ 全部通过'));
process.exit(failures ? 1 : 0);
