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
    style: {
      _props: new Map(),
      setProperty(k, v) { this._props.set(k, String(v)); },
      getPropertyValue(k) { return this._props.get(k) || ''; },
      removeProperty(k) { this._props.delete(k); },
    },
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

/* ───────────────── 5. DSH 0.3/0.4 渐进桥接、新 Token、保护区、审批态与窄屏 ───────────────── */
console.log('\n[5] DSH 0.3/0.4 渐进桥接、新 Token、保护区、审批态与窄屏校验');
{
  let overrideCalls = 0;
  let lastSource = '';
  let lastTokens = null;
  let overrideDisposed = 0;
  let themeChangeHandler = null;
  let themeUnsubscribed = 0;
  let currentScheme = 'dark';

  const mockThemeRuntime = {
    getTheme: () => ({ active: { id: currentScheme, colorScheme: currentScheme, tokens: {} } }),
    overrideTokens(source, tokens) {
      for (const [k, v] of Object.entries(tokens)) {
        if (!k.startsWith('--')) throw new TypeError('token key must start with --: ' + k);
        if (!v || typeof v !== 'object' || typeof v.light !== 'string' || typeof v.dark !== 'string') {
          throw new TypeError('overrideTokens requires { light, dark } pair for ' + k);
        }
      }
      overrideCalls++;
      lastSource = source;
      lastTokens = tokens;
      return () => { overrideDisposed++; };
    },
  };

  let bridgeCleanup = null;
  let childDispose = null;
  const mockCtx03 = {
    effect(fn) { bridgeCleanup = fn(); },
    inject(deps, cb) {
      if (Array.isArray(deps) && deps.includes('theme')) {
        const subCtx = {
          theme: mockThemeRuntime,
          on(ev, fn) {
            if (ev === 'theme/change') themeChangeHandler = fn;
            return () => { themeUnsubscribed++; };
          },
          effect(fn) { childDispose = fn(); },
        };
        cb(subCtx);
      }
    },
  };

  let t5Err = null;
  try { mod.apply(mockCtx03); } catch (e) { t5Err = e; }
  ok(!t5Err, 'DSH 0.3/0.4 ctx.inject(["theme"]) 桥接不抛异常', t5Err && String(t5Err.stack || t5Err));
  ok(overrideCalls >= 1 && lastSource === 'dsh-voyage-theme', '通过 ctx.theme.overrideTokens 注册 dsh-voyage-theme 叠层', { overrideCalls, lastSource });
  ok(!!lastTokens && '--dsw-alias-label-deep-diving' in lastTokens && '--dsw-alias-trajectory-accent' in lastTokens, 'overrideTokens 包含 0.3/0.4 深度思考流光与轨迹高亮 Token');
  ok(!!lastTokens && !('--dsw-alias-bg-presentation-stage' in lastTokens) && !('--dsw-alias-bg-document-preview' in lastTokens), '绝不覆盖放映舞台与文档预览底色 Token');
  ok(D.state.themeBridgeActive === true, 'themeBridgeActive 标记为 true');

  // 触发 theme/change 从 dark -> light -> dark
  currentScheme = 'light';
  if (themeChangeHandler) themeChangeHandler({ active: { colorScheme: 'light' } });
  ok(D.state.dark === false, 'theme/change 切换到浅色时 state.dark === false');
  currentScheme = 'dark';
  if (themeChangeHandler) themeChangeHandler({ active: { colorScheme: 'dark' } });
  ok(D.state.dark === true, 'theme/change 切回深色时 state.dark === true');

  // Lexical 输入框 & data-composer-card 识别
  const composerCard = makeNode('div');
  composerCard.attrs.set('data-composer-card', '');
  composerCard._closest.add('[data-composer-card]');
  const lexicalInput = makeNode('div');
  lexicalInput.attrs.set('contenteditable', 'true');
  lexicalInput.attrs.set('data-lexical-editor', 'true');
  composerCard.appendChild(lexicalInput);
  registry['[data-composer-card]'] = [composerCard];
  registry['[data-lexical-editor]'] = [lexicalInput];
  ok(typeof D.findInputElement === 'function' && D.findInputElement() === lexicalInput, 'findInputElement 优先命中 Lexical 编辑器');
  ok(D.resolveComposerCard(lexicalInput) === composerCard, 'resolveComposerCard 优先命中 [data-composer-card]');
  delete registry['[data-composer-card]'];
  delete registry['[data-lexical-editor]'];

  // 保护区校验：.xterm / iframe / [data-presentation-stage] / 右侧分栏绝不被抠透明
  const xtermEl = makeNode('div'); xtermEl.className = 'xterm'; xtermEl._matches.add('.xterm');
  const iframeEl = makeNode('iframe');
  const stageEl = makeNode('div'); stageEl.setAttribute('data-presentation-stage', '');
  const rightPane = makeNode('div'); rightPane._rect = { left: 740, top: 0, width: 520, height: 800 };
  ok(typeof D.isProtectedOpaqueEl === 'function'
    && D.isProtectedOpaqueEl(xtermEl, 1280)
    && D.isProtectedOpaqueEl(iframeEl, 1280)
    && D.isProtectedOpaqueEl(stageEl, 1280)
    && D.isProtectedOpaqueEl(rightPane, 1280),
    'isProtectedOpaqueEl 精准保护 .xterm / iframe / 放映舞台 / 右侧栏');

  // 审批等待态校验（Review Focus #4）：历史禁用审批卡不触发，激活未禁用审批卡触发
  const resolvedApproval = makeNode('div');
  resolvedApproval.setAttribute('data-approval-key', 'old-1');
  const disabledBtn = makeNode('button');
  disabledBtn.disabled = true;
  resolvedApproval._sel['button:not(:disabled)'] = [];
  registry['[data-approval-key]:not([inert])'] = [resolvedApproval];
  if (typeof D.syncAwaitingApproval === 'function') D.syncAwaitingApproval();
  ok(!doc.body.hasAttribute('data-voyage-awaiting'), '已处理的禁用审批卡片不会误触发 data-voyage-awaiting');

  const activeApproval = makeNode('div');
  activeApproval.setAttribute('data-approval-key', 'pending-2');
  const allowBtn = makeNode('button');
  allowBtn.disabled = false;
  activeApproval._sel['button:not(:disabled)'] = [allowBtn];
  registry['[data-approval-key]:not([inert])'] = [resolvedApproval, activeApproval];
  if (typeof D.syncAwaitingApproval === 'function') D.syncAwaitingApproval();
  ok(doc.body.hasAttribute('data-voyage-awaiting'), '待决审批卡片触发 body[data-voyage-awaiting] 琥珀提醒');
  registry['[data-approval-key]:not([inert])'] = [];
  if (typeof D.syncAwaitingApproval === 'function') D.syncAwaitingApproval();
  ok(!doc.body.hasAttribute('data-voyage-awaiting'), '审批结束后移除 data-voyage-awaiting');

  // CSS 校验：corner-shape: round / @media (max-width:767px) / data-voyage-awaiting / data-voyage-silent-switch
  const styleNode2 = created.filter(n => n.id === 'voyage-styles').slice(-1)[0];
  const css2 = styleNode2 ? String(styleNode2.textContent || '') : '';
  ok(/corner-shape:\s*round/.test(css2), 'CSS 为圆点与胶囊铭牌显式声明 corner-shape: round');
  ok(/@media\s*\(max-width:\s*767px\)/.test(css2), 'CSS 包含 767px 移动端窄屏响应式规则');
  ok(/data-voyage-awaiting/.test(css2), 'CSS 包含等待审批琥珀光带呼吸样式');
  ok(/data-voyage-silent-switch/.test(css2), 'CSS 包含静默自动切档隐藏菜单规则');

  // 销毁清理校验（Review Focus #5）
  if (typeof bridgeCleanup === 'function') bridgeCleanup();
  if (typeof childDispose === 'function') childDispose();
  ok(overrideDisposed >= 1, 'disable() 后调用 overrideTokens disposer 清理叠层', overrideDisposed);
  ok(themeUnsubscribed >= 1, 'disable() 后解绑 theme/change 订阅', themeUnsubscribed);
  ok(!doc.body.hasAttribute('data-voyage-awaiting'), 'disable() 后无残留 data-voyage-awaiting');
}

/* ───────────────── 6. 浅色天文星图重绘与 LEO/月球视觉拉齐 ───────────────── */
console.log('\n[6] 浅色天文星图重绘与 LEO/月球视觉拉齐');
{
  let t6Clean = null;
  doc.body.removeAttribute('data-ds-dark-theme'); // 浅色模式启动
  mod.apply({ effect(fn) { t6Clean = fn(); } });
  ok(D.state.dark === false, '浅色模式初始化 state.dark === false');

  const lightStyle = created.filter(n => n.id === 'voyage-styles').slice(-1)[0];
  const lightCss = lightStyle ? String(lightStyle.textContent || '') : '';
  ok(/rgba\(252,253,255,0\.24\)/.test(lightCss) && !/rgba\(255,255,255,0\.50\)/.test(lightCss),
    '浅色 #voyage-overlay 遮罩已从 0.50 白纱压降至 0.24 柔和衬底');
  ok(!/#ECE5DC|#F4ECE1/.test(src), '已彻底移除浅米色黑洞奇点 (#ECE5DC) 与日食蚀盘 (#F4ECE1)');
  ok(/#121420/.test(src) && /#1B1E32/.test(src) && /'multiply'/.test(src),
    '浅色黑洞/日食采用深曜石核心 (#121420/#1B1E32) 与 multiply 天文星图混合路径');
  ok(/function buildMoonBundle\(/.test(src) && /function drawMoon\(/.test(src),
    '月球轨道升级为紧凑离屏渲染（buildMoonBundle / drawMoon）');
  ok(/function drawLeoAtmosphere\(/.test(src), 'LEO 近地轨道接入极光薄纱与低轨卫星划过（drawLeoAtmosphere）');

  // 浅色下 5 档全覆盖逐帧渲染（含黑洞测地线、脉冲星、日食、月球、LEO 卫星）
  D.setGearCount(5);
  const cvLight = doc.body.children.find(n => n.id === 'voyage-canvas');
  let lightRenderErr = null;
  try {
    for (let g = 0; g < 5; g++) {
      D.setGear(g, false);
      if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 16.67; cb(nowMs); }
    }
  } catch (e) { lightRenderErr = e; }
  ok(!lightRenderErr, '浅色模式 5 档逐帧渲染无异常', lightRenderErr && String(lightRenderErr.stack || lightRenderErr));
  ok(!!cvLight && cvLight._ctx._calls.drawImage >= 5, '浅色模式星图与离屏天体正常走 drawImage 绘制');

  // 验证浅色下黑洞测地线也执行绘制（未再被 if (dark) 跳过）
  const ringBundle = D.buildRingBundle ? D.buildRingBundle(90, 504, 1) : null;
  ok(!!ringBundle && !!ringBundle.layers && !!ringBundle.layers.back && ringBundle.layers.back._ctx._calls.quadraticCurveTo >= 12,
    '浅色黑洞 back 层绘制 12 条铜版蚀刻弯曲时空测地线', ringBundle && ringBundle.layers && ringBundle.layers.back && ringBundle.layers.back._ctx._calls.quadraticCurveTo);
  if (ringBundle) D.disposeBundle(ringBundle);

  // 验证月球离屏 bundle 构建与窄屏渲染不抛错
  const moonBundle = D.buildMoonBundle ? D.buildMoonBundle(120, 320, 1) : null;
  ok(!!moonBundle && !!moonBundle.layers && !!moonBundle.layers.limb, 'buildMoonBundle 成功生成月面离屏层');
  if (moonBundle) D.disposeBundle(moonBundle);

  const origW = win.innerWidth;
  win.innerWidth = 375;
  D.setGear(4, false);
  try {
    if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 16.67; cb(nowMs); }
  } catch (e) { lightRenderErr = e; }
  win.innerWidth = origW;
  ok(!lightRenderErr, '窄屏 (375px) 天体自适应偏移与渲染无异常');

  if (typeof t6Clean === 'function') t6Clean();
  doc.body.setAttribute('data-ds-dark-theme', ''); // 恢复深色默认态供后续测试
}

/* ───────────────── 7. 本地自动领航（Autopilot）、Default 排除、IME 保护与无闪烁切档 ───────────────── */
console.log('\n[7] 本地自动领航（Autopilot）、Default 排除、IME 保护与无闪烁切档');
{
  let t7Clean = null;
  mod.apply({ effect(fn) { t7Clean = fn(); } });

  // 默认配置校验：autopilot 默认关闭，orbitLock 默认 null
  ok(D.state.config.autopilot === false, 'autopilot 默认关闭（不静默改用户档位）');
  ok(D.state.config.orbitLock === null, 'orbitLock 默认 null（自动跟随真实档位）');
  ok(typeof win.__voyageConfig.scoreDraft === 'function', 'window.__voyageConfig.scoreDraft 已暴露');

  // 7a. 纯本地难度评分引擎单测
  const sSimple = win.__voyageConfig.scoreDraft('帮我把这句话翻译成英文：你好世界');
  const sMedium = win.__voyageConfig.scoreDraft('请帮我写一个防抖函数并解释闭包如何保存定时器引用，给出 TypeScript 示例');
  const sHard = win.__voyageConfig.scoreDraft(
    '请帮我全面重构分布式锁的并发架构设计，排查以下偶发死锁根因并给出完整压测方案：\n1. 线程 A 持锁超时续约失败\n2. 出现以下堆栈：\n```js\nError: Deadlock detected at acquireLock (lock.ts:42)\n    at async worker (pool.ts:18)\n```\n3. 给出状态机迁移与回滚边界，确保零数据竞争？',
    { chips: 2, quotes: 1, commands: ['/plan'] }
  );
  ok(sSimple >= 0 && sSimple < 25, '简单翻译短句评分处于低档区 (<25)', sSimple);
  const sLongTrans = win.__voyageConfig.scoreDraft('请帮我把下面这段文字翻译成自然流畅的英文：' + '今天天气很好，公园里非常安静适合散步和阅读。'.repeat(20));
  ok(sLongTrans >= 0 && sLongTrans < 25, '500 字纯翻译长文仍稳锁低档区 (<25)，不被字数误拉高', sLongTrans);
  ok(sMedium >= 28 && sMedium <= 62, '中等开发任务评分处于中档区 (28..62)', sMedium);
  const sShortDebug = win.__voyageConfig.scoreDraft('排查这个 Go 并发死锁的根因');
  ok(sShortDebug >= 62 && sShortDebug <= 84, '单句简短硬核排错直接进入高档区 (62..84)', sShortDebug);
  const sShortHard = win.__voyageConfig.scoreDraft('请帮我重构分布式状态机并发死锁排查架构设计方案并输出全面压测报告');
  ok(sShortHard >= 85 && sShortHard <= 100, '单句多维硬核重构架构不依赖字数也能直达极限档 (>=85)', sShortHard);
  ok(sHard >= 85 && sHard <= 100, '复杂重构+堆栈+芯片+/plan 评分处于极限档 (>=85)', sHard);
  ok(typeof win.__voyageConfig.analyzeDraft === 'function', 'window.__voyageConfig.analyzeDraft 已暴露（可查看档位与判定原因）');
  const transInfo = win.__voyageConfig.analyzeDraft && win.__voyageConfig.analyzeDraft('请把下面 400 字翻译成英文：' + '测试文本。'.repeat(80));
  const hardInfo = win.__voyageConfig.analyzeDraft && win.__voyageConfig.analyzeDraft('请帮我重构分布式状态机并发死锁排查架构设计方案');
  ok(!!transInfo && transInfo.tier === 1 && /翻译|Translat/i.test(transInfo.reason), '长翻译分析结果返回 tier=1 与清晰原因标签', transInfo);
  ok(!!hardInfo && hardInfo.tier === 4 && /架构|重构|Arch|Refactor/i.test(hardInfo.reason), '短硬核重构分析结果返回 tier=4 与清晰原因标签', hardInfo);

  // 7b. Review Focus #2：排除 Default 后映射到真实阶梯（绝不将低分映射到 index 0 的 Default）
  const menusWithDefault = ['default', 'low', 'medium', 'high', 'xhigh', 'max'];
  const effIdx = D.effectiveGearIndices ? D.effectiveGearIndices(menusWithDefault, 6) : [];
  ok(JSON.stringify(effIdx) === JSON.stringify([1, 2, 3, 4, 5]), 'effectiveGearIndices 排除 index 0 的 Default 项', effIdx);
  const pickedLow = D.pickAutopilotGear ? D.pickAutopilotGear(10, effIdx, 3, -1) : -1;
  const pickedHigh = D.pickAutopilotGear ? D.pickAutopilotGear(92, effIdx, 1, -1) : -1;
  ok(pickedLow === 1, '低分 (10) 映射到真实最低档 Low (index=1)，而非 Default (0)', pickedLow);
  ok(pickedHigh === 5, '高分 (92) 映射到真实最高档 Max (index=5)', pickedHigh);

  // 滞回防抖动（±6 分内不反复跳档）
  const stayed = D.pickAutopilotGear ? D.pickAutopilotGear(22, effIdx, 1, 18) : -1;
  ok(stayed === 1, '边界 ±6 分微幅波动保持原档不震荡', stayed);

  // 7c. Review Focus #1：IME 组合输入中严禁触发自动切档
  D.updateConfig({ autopilot: true });
  let switchedCount = 0;
  D.state.composing = true;
  D.state.autopilotManualLock = false;
  D.state.autopilotLastSwitchAt = 0;
  const imeBlocked = D.evaluateAutopilotNow ? D.evaluateAutopilotNow('请帮我做完整并发架构重构与死锁排查', { chips: 2 }) : null;
  ok(imeBlocked === false, 'IME 组合输入态 (composing=true) 拒绝触发自动切档', imeBlocked);
  D.state.composing = false;

  // 7d. Review Focus #3：无闪烁静默切档 + Radix 异步抢焦点防护
  const lexicalEl = makeNode('div');
  lexicalEl.setAttribute('contenteditable', 'true');
  lexicalEl.setAttribute('data-lexical-editor', 'true');
  lexicalEl.focus = () => { doc.activeElement = lexicalEl; };
  const origActive = doc.activeElement;
  doc.activeElement = lexicalEl;

  // 模拟 Radix 触发按钮：pointerdown 时动态挂载菜单，关闭时异步把焦点抢回 trigger
  let silentTriggerPointerDown = 0;
  let silentClickedIdx = -1;
  let radixStealCb = null;
  const origMenuReg = registry['[role=menu]'];
  registry['[role=menu]'] = []; // 初始菜单未打开（验证惰性探测）
  const rMenu = makeNode('div');
  rMenu.setAttribute('role', 'menu');
  rMenu._closest.add('[role=menu]');
  const rLabels = ['Default', 'Low', 'Medium', 'High', 'Xhigh', 'Max'];
  const rItems = rLabels.map((txt, idx) => {
    const it = makeNode('button');
    it.textContent = txt;
    it.setAttribute('role', 'menuitemradio');
    it.setAttribute('aria-checked', idx === 1 ? 'true' : 'false');
    it._closest.add('[role=menuitemradio]');
    it.parentElement = rMenu;
    it.click = () => {
      silentClickedIdx = idx;
      rItems.forEach((x, j) => x.setAttribute('aria-checked', j === idx ? 'true' : 'false'));
      doc.emit('click', { target: it });
      registry['[role=menu]'] = [];
      // 模拟 Radix onCloseAutoFocus 把焦点拉回 trigger
      radixStealCb = () => { doc.activeElement = trigger; };
    };
    return it;
  });
  rMenu._sel['[role=menuitemradio]'] = rItems;
  trigger.dispatchEvent = (ev) => {
    if (ev && ev.type === 'pointerdown') {
      silentTriggerPointerDown++;
      registry['[role=menu]'] = [rMenu];
    }
    return true;
  };
  trigger.click = () => { registry['[role=menu]'] = [rMenu]; };

  D.state.menuTexts = null; // 模拟尚未探明菜单
  let silentDoneIdx = -1;
  if (typeof D.silentSwitchGear === 'function') {
    D.silentSwitchGear(texts => {
      const eff = D.effectiveGearIndices(texts, texts.length);
      return D.pickAutopilotGear(92, eff, 1, -1);
    }, idx => { silentDoneIdx = idx; });
  }
  ok(silentTriggerPointerDown >= 1, 'silentSwitchGear 优先派发 pointerdown 兼容 Radix 菜单');
  ok(silentClickedIdx === 5 && silentDoneIdx === 5, '惰性探明菜单并精准切到 Max (index=5)', { silentClickedIdx, silentDoneIdx });
  ok(!doc.body.hasAttribute('data-voyage-silent-switch'), '切档完毕立刻清除 data-voyage-silent-switch');
  ok(D.state.autopilotManualLock === false, '插件内部静默切档不误触发 autopilotManualLock');
  ok(doc.activeElement === lexicalEl, '静默切档后同步焦点保持在 Lexical 输入框');
  // 模拟 Radix 异步抢走焦点后，驱动一次 post-close 焦点守卫
  if (radixStealCb) radixStealCb();
  if (typeof D.runFocusGuardNow === 'function') D.runFocusGuardNow();
  ok(doc.activeElement === lexicalEl, 'Radix 异步 onCloseAutoFocus 抢焦点被焦点守卫无损归还给输入框');

  // 验证如果用户主动把焦点点到无关元素，守卫不会强抢焦点
  const otherBtn = makeNode('button');
  doc.activeElement = otherBtn;
  if (typeof D.runFocusGuardNow === 'function') D.runFocusGuardNow();
  ok(doc.activeElement === otherBtn, '用户主动切到其他控件时，焦点守卫绝不强抢焦点');

  // 7e. 真实手动点击锁权 + 生成开始自动解锁 + orbitLock 与 autopilot 解耦
  registry['[role=menu]'] = [rMenu];
  doc.emit('click', { target: rItems[2] }); // 真实用户点击 Medium
  ok(D.state.autopilotManualLock === true, '用户真实手动点击菜单项后置 autopilotManualLock = true');
  registry['[data-chat-running]'] = [makeNode('div')];
  D.syncGenerating();
  ok(D.state.autopilotManualLock === false, '消息开始生成后自动解除本轮 autopilotManualLock');
  registry['[data-chat-running]'] = [];
  D.syncGenerating();

  // orbitLock 解耦验证：视觉锁在 horizon，真实档位切到 Low (index=1) 时视觉仍保持 horizon
  D.updateConfig({ orbitLock: 'horizon', autopilot: true });
  D.setGear(1, true);
  ok(D.visualAnchorKey && D.visualAnchorKey() === 'horizon', 'orbitLock=horizon 时 visualAnchorKey 保持 horizon');
  ok(doc.body.getAttribute('data-voyage') === '4', 'orbitLock=horizon 时 DOM data-voyage 保持 4');
  ok(D.state.gearIndex === 1, 'orbitLock 不妨碍真实 gearIndex 独立更新为 1');

  registry['[role=menu]'] = origMenuReg;
  doc.activeElement = origActive;
  win.__voyageConfig.reset();
  if (typeof t7Clean === 'function') t7Clean();
  rafQueue.length = 0;
}

/* ───────────────── 8. 电影光学流曲面玻璃 + 柔焦体积光瀑四周跃迁 + 抵港波纹 ───────────────── */
console.log('\n[8] 电影光学流曲面玻璃 + 柔焦体积光瀑四周跃迁 + 抵港波纹');
{
  let t8Clean = null;
  mod.apply({ effect(fn) { t8Clean = fn(); } });
  D.setGearCount(5);
  D.setGear(0, false);

  const cv8 = doc.body.children.find(n => n.id === 'voyage-canvas');
  const visor8 = doc.body.children.find(n => n.id === 'voyage-visor');
  ok(!!visor8 && visor8.style.pointerEvents === 'none', '光学曲面玻璃暗角层 #voyage-visor 已挂载且 pointer-events:none');
  const styleNode8 = doc.head.children.find(n => n.id === 'voyage-styles');
  const css8 = styleNode8 ? styleNode8.textContent : '';
  ok(!/#voyage-visor::before\{[^}]*border\s*:/.test(css8), '彻底移除 #voyage-visor 的廉价电竞发光圆角边框');
  ok(typeof D.buildWarpOpticalSprites === 'function', '电影级柔焦体积光离屏精灵构建器 buildWarpOpticalSprites 可用');
  const optSample = D.buildWarpOpticalSprites('#38BDF8', '#00F0FF', 1, true);
  ok(!!optSample && !!optSample.nebula && !!optSample.lensingArc && !!optSample.anamorphic, '虫洞柔焦星云喉道 (nebula)、爱因斯坦弯曲透镜弧 (lensingArc) 与变形镜头光晕 (anamorphic) 离屏层齐备');
  ok(!!optSample && !!optSample.needle && !!optSample.needleWarm && !!optSample.visorCaustic, 'HDR 色散光针 (needle / needleWarm) 与曲面头盔内缘焦散 (visorCaustic) 离屏层齐备');

  // 非跃迁空闲态：无跃迁态标记，保持极简深空光学质感
  if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 32; cb(nowMs); }
  ok(D.state.warpShipT0 === 0 && D.state.warpPhase === 'idle' && !doc.body.hasAttribute('data-voyage-warping'), '空闲态光学面罩宁静待命 (phase=idle, 无 data-voyage-warping)', { t0: D.state.warpShipT0, phase: D.state.warpPhase });

  // 正向升档触发电影级柔焦体积光瀑跃迁（1350ms）
  D.setGear(4, true);
  ok(D.state.warpShipT0 > 0 && D.state.warpShipDir === 1, '正向升档触发电影级四周柔焦跃迁 (warpShipT0 > 0, dir=1)', { t0: D.state.warpShipT0, dir: D.state.warpShipDir });
  // 真实 Chromium/Electron 回归：首帧 rAF 时间戳早于点击事件里的 perfNow()（u < 0），绝不可被首帧清零
  if (rafQueue.length) { const { cb } = rafQueue.shift(); cb(nowMs - 8); }
  ok(D.state.warpShipT0 > 0, '首帧 rAF 时间戳早于 perfNow() (u < 0) 时不会误杀四周跃迁动画', D.state.warpShipT0);

  // 阶段 1 光学引力聚光充能（+150ms）
  if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 150; cb(nowMs); }
  ok(D.state.warpPhase === 'charge' && doc.body.getAttribute('data-voyage-warping') === 'charge', '阶段 1 光学引力聚光充能激活 (phase=charge)', { phase: D.state.warpPhase, attr: doc.body.getAttribute('data-voyage-warping') });

  // 阶段 2 四周柔焦体积光瀑 + 变形散景光晕（+360ms → 累计 510ms）：通过预渲染柔焦离屏精灵 drawImage 合成，而非硬画直线
  const drawImgPreWarp = (cv8 && cv8._ctx && cv8._ctx._calls.drawImage) || 0;
  if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 360; cb(nowMs); }
  const drawImgMidWarp = (cv8 && cv8._ctx && cv8._ctx._calls.drawImage) || 0;
  ok(D.state.warpPhase === 'warp' && doc.body.getAttribute('data-voyage-warping') === 'warp', '阶段 2 四周柔焦体积光瀑激活 (phase=warp)', { phase: D.state.warpPhase, attr: doc.body.getAttribute('data-voyage-warping') });
  ok(drawImgMidWarp - drawImgPreWarp >= 25, '跃迁通过预渲染柔焦体积光/散景精灵 drawImage 合成，彻底告别硬直线', { deltaDrawImage: drawImgMidWarp - drawImgPreWarp });

  // 阶段 3 柔焦光学回落出舱（+580ms → 累计 1090ms）
  if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 580; cb(nowMs); }
  ok(D.state.warpPhase === 'snap' && doc.body.getAttribute('data-voyage-warping') === 'snap', '阶段 3 光学柔焦回落出舱激活 (phase=snap)', { phase: D.state.warpPhase, attr: doc.body.getAttribute('data-voyage-warping') });

  // 浅色/反向降档跃迁正常执行
  D.state.dark = false;
  D.setGear(1, true);
  ok(D.state.warpShipT0 > 0 && D.state.warpShipDir === -1, '反向降档触发暖金柔光回航跃迁 (dir=-1)');
  if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 380; cb(nowMs); }

  // Q0 轻量画质不抛错，超时 (>1350ms) 后自动清零并移除 data-voyage-warping
  D.state.quality = 0;
  if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 420; cb(nowMs); }
  if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 680; cb(nowMs); }
  ok(D.state.warpShipT0 === 0 && D.state.warpPhase === 'idle' && !doc.body.hasAttribute('data-voyage-warping'), '跃迁超过 1350ms 后自动清零并清除面罩跃迁标记', { t0: D.state.warpShipT0, phase: D.state.warpPhase });
  D.state.quality = 2;
  D.state.dark = true;

  // reduced-motion 下不触发四周跃迁
  mq.fire(true);
  D.setGear(4, true);
  ok(D.state.warpShipT0 === 0 && !doc.body.hasAttribute('data-voyage-warping'), 'prefers-reduced-motion 开启时不触发四周跃迁');
  mq.fire(false);

  // 长任务抵港波纹：短任务 (<6s) 不触发，长任务 (>=6s 在 horizon 档) 触发并在 700ms 后消散
  D.setGear(4, false);
  registry['[data-chat-running]'] = [makeNode('div')];
  D.syncGenerating();
  nowMs += 2000;
  registry['[data-chat-running]'] = [];
  D.syncGenerating();
  ok(D.state.arrivalRippleT0 === 0, '短任务 (<6s) 结束不触发抵港波纹');

  registry['[data-chat-running]'] = [makeNode('div')];
  D.syncGenerating();
  nowMs += 7500;
  registry['[data-chat-running]'] = [];
  D.syncGenerating();
  ok(D.state.arrivalRippleT0 > 0, '长任务 (>=6s 在 horizon 档) 结束触发抵港波纹');
  if (rafQueue.length) { const { cb } = rafQueue.shift(); cb(nowMs - 6); }
  ok(D.state.arrivalRippleT0 > 0, '首帧 rAF 时间戳早于 perfNow() 时不会误杀抵港波纹', D.state.arrivalRippleT0);
  const arcBefore = (cv8 && cv8._ctx && cv8._ctx._calls.arc) || 0;
  if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 200; cb(nowMs); }
  const arcMid = (cv8 && cv8._ctx && cv8._ctx._calls.arc) || 0;
  ok(arcMid > arcBefore, '抵港波纹在天体中心绘制扩散光环');
  if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 650; cb(nowMs); }
  ok(D.state.arrivalRippleT0 === 0, '抵港波纹超过 700ms 后自动清零', D.state.arrivalRippleT0);

  if (typeof t8Clean === 'function') t8Clean();
  ok(!doc.body.children.some(n => n.id === 'voyage-visor'), 'disable() 后彻底移除 #voyage-visor 面罩层');
}

/* ───────────────── 9. 舰桥控制台 v2.0、手动锁轨与完整中英文 i18n ───────────────── */
console.log('\n[9] 舰桥控制台 v2.0、手动锁轨与完整中英文 i18n');
{
  let t9Clean = null;
  doc.documentElement.lang = 'zh-CN';
  doc.body.setAttribute('data-ds-dark-theme', '');
  mod.apply({ effect(fn) { t9Clean = fn(); } });

  const ro9 = doc.body.children.concat(host.children).find(n => n.id === 'voyage-readout');
  ok(!!ro9, 'v2.0 轨道铭牌已挂载');
  // 点铭牌展开控制台（中文模式）
  (ro9._listeners.click || []).slice().forEach(fn => fn({ target: ro9, stopPropagation() {} }));
  const p9 = created.filter(n => n.id === 'voyage-panel').slice(-1)[0];
  ok(!!p9 && !p9.hasAttribute('hidden'), '舰桥控制台已展开');

  const collectText = node => {
    if (!node) return '';
    return (node.textContent || '') + ' ' + (node.children || []).map(collectText).join(' ');
  };
  const zhText = collectText(p9);
  ok(/舰桥控制台/.test(zhText) && /自动领航/.test(zhText) && /浅色显影/.test(zhText), '中文环境下控制台文案完整显示（含自动领航与浅色显影）');

  // 深色下浅色显影滑块隐藏，浅色下显示
  ok(!!D.state.panelLightRow && D.state.panelLightRow.style.display === 'none', '深色模式下自动收起浅色显影滑块');
  D.state.dark = false;
  if (typeof D.syncPanel === 'function') D.syncPanel();
  ok(D.state.panelLightRow.style.display === '', '浅色模式下自动显示浅色显影滑块');
  D.state.dark = true;
  if (typeof D.syncPanel === 'function') D.syncPanel();

  // 切英文环境，控制台全部切换为英文，但铭牌仍保持纯英文轨道名
  doc.documentElement.lang = 'en-US';
  if (typeof D.syncPanel === 'function') D.syncPanel();
  const enText = collectText(p9);
  ok(/BRIDGE CONSOLE/.test(enText) && /Autopilot/.test(enText) && /Light/.test(enText), 'en-US 环境下控制台自动切换为完整英文文案');
  doc.documentElement.lang = 'zh-CN';
  if (typeof D.syncPanel === 'function') D.syncPanel();

  // 6 颗轨道视觉选择按钮（auto + 5 档）
  const orbitBtns = p9.children.flatMap(c => c.children || []).filter(b => b.dataset && 'orbit' in b.dataset);
  ok(orbitBtns.length === 6, '控制台提供 6 颗轨道视觉选择按钮（自动 + 5 天体）', orbitBtns.length);
  const horizonBtn = orbitBtns.find(b => b.dataset.orbit === 'horizon');
  const autoOrbitBtn = orbitBtns.find(b => b.dataset.orbit === 'auto');
  if (horizonBtn) (horizonBtn._listeners.click || []).forEach(fn => fn({}));
  ok(D.state.config.orbitLock === 'horizon' && doc.body.getAttribute('data-voyage') === '4', '点击 MAX 锁轨按钮生效（orbitLock=horizon, data-voyage=4）');
  ok(ro9.hasAttribute('data-voyage-locked'), '锁轨后铭牌标记 data-voyage-locked');
  if (autoOrbitBtn) (autoOrbitBtn._listeners.click || []).forEach(fn => fn({}));
  ok(D.state.config.orbitLock === null && !ro9.hasAttribute('data-voyage-locked'), '点击自动按钮解除锁轨并恢复跟随真实档位');

  // 自动领航开关按钮 + 实时遥测 HUD (#voyage-auto-hud) + 开启时自动解除锁轨
  const apBtn = p9.children.flatMap(c => c.children || []).find(b => b.dataset && b.dataset.k === 'autopilot');
  ok(!!apBtn, '找到「自动领航」开关按钮');
  // 若先锁轨 LEO 再开自动领航，应自动解除锁轨让自动领航驱动背景与飞船
  const leoBtn = orbitBtns.find(b => b.dataset.orbit === 'leo');
  if (leoBtn) (leoBtn._listeners.click || []).forEach(fn => fn({}));
  ok(D.state.config.orbitLock === 'leo', '前置条件：已锁轨 LEO');
  if (apBtn) (apBtn._listeners.click || []).forEach(fn => fn({}));
  ok(D.state.config.autopilot === true && ro9.hasAttribute('data-voyage-autopilot'), '开启自动领航后 config.autopilot=true 且铭牌标记 data-voyage-autopilot');
  ok(D.state.config.orbitLock === null, '开启自动领航时自动解除旧锁轨（避免视觉与飞船被冻结）', D.state.config.orbitLock);
  const autoHud9 = host.children.concat(doc.body.children).find(n => n.id === 'voyage-auto-hud');
  ok(!!autoHud9 && autoHud9.style.display !== 'none', '开启自动领航后显示实时遥测胶囊 #voyage-auto-hud');
  // 模拟草稿评估后 HUD 显示极简因果标签（无进度条、无神秘数字）
  D.state.autopilotLastSwitchAt = 0;
  D.evaluateAutopilotNow('请帮我重构分布式状态机并发死锁排查架构设计方案并输出全面压测报告');
  const hudTextAfter = collectText(autoHud9);
  ok(/(架构|重构|Arch|Refactor)/i.test(hudTextAfter) && /(MAX|HIGH|HORIZON)/i.test(hudTextAfter), '自动领航评估后遥测胶囊展示清晰的因果标签与目标档位', hudTextAfter);
  ok(!autoHud9.children.some(c => c.className === 'vah-bar'), '遥测胶囊采用极简因果标签设计，不含冗余进度条');
  if (apBtn) (apBtn._listeners.click || []).forEach(fn => fn({}));
  ok(D.state.config.autopilot === false && !ro9.hasAttribute('data-voyage-autopilot'), '关闭自动领航后标记清除');
  ok(!!autoHud9 && autoHud9.style.display === 'none', '关闭自动领航后自动隐藏遥测胶囊');

  // 窄屏 (375px) 展开控制台定位安全夹紧
  const origW9 = win.innerWidth;
  win.innerWidth = 375;
  ro9._rect = { left: 260, right: 370, top: 700, bottom: 720, width: 110, height: 20 };
  (ro9._listeners.click || []).slice().forEach(fn => fn({ target: ro9, stopPropagation() {} })); // close
  (ro9._listeners.click || []).slice().forEach(fn => fn({ target: ro9, stopPropagation() {} })); // reopen at 375px
  const rightPx = parseFloat(p9.style.right);
  ok(Number.isFinite(rightPx) && rightPx >= 10, '窄屏 (375px) 打开控制台 right 安全夹紧 >= 10px', p9.style.right);
  win.innerWidth = origW9;

  win.__voyageConfig.reset();
  if (typeof t9Clean === 'function') t9Clean();
}

/* ───────────────── 10. 独立代码审查缺陷回归测试（Critical #1-3 + Important #1-7）───────────────── */
console.log('\n[10] 独立代码审查缺陷回归测试');
{
  // C1: 真实 DOM 中 document.querySelectorAll('[role="dialog"],[aria-modal="true"]') 会命中 #voyage-panel 自身，togglePanel 必须排除自身与 [hidden]
  let t10Clean = null;
  doc.body.setAttribute('data-ds-dark-theme', '');
  mod.apply({ effect(fn) { t10Clean = fn(); } });
  const ro10 = doc.body.children.concat(host.children).find(n => n.id === 'voyage-readout');
  // 模拟真实浏览器：querySelector/querySelectorAll('[role="dialog"],[aria-modal="true"]') 返回 body 下已挂载的 #voyage-panel
  const origQS = doc.querySelector.bind(doc);
  const origQSA = doc.querySelectorAll.bind(doc);
  doc.querySelector = sel => {
    if (sel === '[role="dialog"],[aria-modal="true"]') {
      const pSelf = doc.body.children.find(n => n.id === 'voyage-panel');
      if (pSelf) return pSelf;
    }
    return origQS(sel);
  };
  doc.querySelectorAll = sel => {
    if (sel === '[role="dialog"],[aria-modal="true"]') {
      const pSelf = doc.body.children.find(n => n.id === 'voyage-panel');
      return pSelf ? [pSelf] : [];
    }
    return origQSA(sel);
  };
  (ro10._listeners.click || []).slice().forEach(fn => fn({ target: ro10, stopPropagation() {} }));
  const p10 = doc.body.children.find(n => n.id === 'voyage-panel');
  ok(!!p10 && !p10.hasAttribute('hidden'), 'C1: 真实 DOM 命中 #voyage-panel 自身时控制台仍能正常展开');
  // 若存在外部可见宿主模态对话框，则控制台应让位不开
  const hostModal = makeNode('div'); hostModal.setAttribute('role', 'dialog');
  (ro10._listeners.click || []).slice().forEach(fn => fn({ target: ro10, stopPropagation() {} })); // 收起
  doc.querySelectorAll = sel => sel === '[role="dialog"],[aria-modal="true"]' ? [p10, hostModal] : origQSA(sel);
  (ro10._listeners.click || []).slice().forEach(fn => fn({ target: ro10, stopPropagation() {} }));
  ok(p10.hasAttribute('hidden'), 'C1b: 存在宿主可见模态框时控制台正确让位不叠加');
  doc.querySelector = origQS;
  doc.querySelectorAll = origQSA;

  // C2 + C3: silentSwitchGear 不重复调用 setGear（保留 warpT0 与 fromParams），no-op 时关闭已展开菜单，不触发二次 click
  D.setGearCount(6);
  D.setGear(1, false);
  let pDownCount = 0, trigClickCount = 0, escClosed = 0;
  const origMenuReg10 = registry['[role=menu]'];
  registry['[role=menu]'] = [];
  const m10 = makeNode('div');
  m10.setAttribute('role', 'menu');
  m10._closest.add('[role=menu]');
  const items10 = ['Default', 'Low', 'Medium', 'High', 'Xhigh', 'Max'].map((txt, idx) => {
    const it = makeNode('button');
    it.textContent = txt;
    it.setAttribute('role', 'menuitemradio');
    it._closest.add('[role=menuitemradio]');
    it.parentElement = m10;
    it.click = () => {
      doc.emit('click', { target: it });
      registry['[role=menu]'] = [];
    };
    return it;
  });
  m10._sel['[role=menuitemradio]'] = items10;
  trigger.dispatchEvent = ev => {
    if (ev && ev.type === 'pointerdown') { pDownCount++; registry['[role=menu]'] = [m10]; }
    if (ev && ev.type === 'keydown' && ev.key === 'Escape') { escClosed++; registry['[role=menu]'] = []; }
    return true;
  };
  doc.dispatchEvent = ev => {
    if (ev && ev.type === 'keydown' && ev.key === 'Escape') { escClosed++; registry['[role=menu]'] = []; }
    return true;
  };
  trigger.click = () => { trigClickCount++; registry['[role=menu]'] = [m10]; };

  D.silentSwitchGear(() => 5);
  ok(D.state.warpT0 > 0 && D.state.fromParams !== null, 'C2: silentSwitchGear 后保留 warpT0 与 600ms fromParams 过渡', { warpT0: D.state.warpT0, hasFrom: !!D.state.fromParams });
  ok(pDownCount === 1 && trigClickCount === 0, 'C3a: pointerdown 已展开菜单时不二次触发 trigger.click()', { pDownCount, trigClickCount });

  // C3b: 惰性展开后若目标等于当前档（no-op），自动关闭菜单不滞留可见弹层
  registry['[role=menu]'] = [];
  D.silentSwitchGear(() => 5); // 已在 index 5
  ok(registry['[role=menu]'].length === 0 && escClosed >= 1, 'C3b: 静默切档命中同档 no-op 时主动关闭已展开菜单', { openMenus: registry['[role=menu]'].length, escClosed });

  // I1: 祖先带 [inert] 的审批卡片不触发 data-voyage-awaiting
  const inertTurn = makeNode('div');
  inertTurn.setAttribute('inert', '');
  inertTurn._closest.add('[inert]');
  const nestedApproval = makeNode('div');
  nestedApproval.setAttribute('data-approval-key', 'nested-1');
  nestedApproval.parentElement = inertTurn;
  const enabledBtn10 = makeNode('button');
  nestedApproval._sel['button:not(:disabled)'] = [enabledBtn10];
  registry['[data-approval-key]:not([inert])'] = [nestedApproval];
  D.syncAwaitingApproval();
  ok(!doc.body.hasAttribute('data-voyage-awaiting'), 'I1: 位于 inert 祖先容器内的审批卡不误触发 data-voyage-awaiting');
  registry['[data-approval-key]:not([inert])'] = [];
  ok(/attributeFilter:\s*\[[^\]]*'disabled'[^\]]*'aria-disabled'/.test(src), 'I1b: watchDom attributeFilter 监听 disabled 与 aria-disabled 变更');

  // I2: 跨多档跳变（0→4）不被目标档下边界滞回误拦
  const jumpTarget = D.pickAutopilotGear(82, [1, 2, 3, 4, 5], 1, 15);
  ok(jumpTarget === 5, 'I2: 从低档 (15分) 跨多档跃升至高档 (82分) 不被滞回死区拦截', jumpTarget);

  // I3: 手动点击后铭牌 data-voyage-autopilot 立即同步为 manual
  D.updateConfig({ autopilot: true });
  registry['[role=menu]'] = [m10];
  doc.emit('click', { target: items10[2] });
  ok(ro10.getAttribute('data-voyage-autopilot') === 'manual', 'I3: 手动切档后铭牌立即同步为 data-voyage-autopilot="manual"', ro10.getAttribute('data-voyage-autopilot'));

  // I4: focusout 自动重置卡死的 composing 标记
  D.state.composing = true;
  doc.emit('focusout', { target: host });
  ok(D.state.composing === false, 'I4: 编辑器失焦 focusout 自动复位 state.composing 防止永久锁死');

  // I5: readDraftSignals 使用 innerText 保留 Lexical 段落换行，且芯片移除不误删正文同名单词
  const lexCard = makeNode('div');
  lexCard.setAttribute('data-composer-card', '');
  lexCard._closest.add('[data-composer-card]');
  const lexEd = makeNode('div');
  lexEd.setAttribute('data-lexical-editor', 'true');
  lexEd.innerText = '1. refactor auth middleware\n2. fix deadlock\n3. add tests';
  lexEd.textContent = 'auth 1. refactor auth middleware 2. fix deadlock 3. add tests';
  const authChip = makeNode('span');
  authChip.setAttribute('data-composer-chip', '');
  authChip.textContent = 'auth';
  lexCard._sel['[data-composer-chip]'] = [authChip];
  lexCard._sel['[data-composer-command]'] = [];
  lexCard._sel['[data-composer-quote]'] = [];
  lexCard.appendChild(lexEd);
  registry['[data-lexical-editor]'] = [lexEd];
  registry['[data-composer-card]'] = [lexCard];
  const sig10 = D.readDraftSignals ? D.readDraftSignals() : null;
  ok(!!sig10 && sig10.text.includes('\n') && sig10.text.includes('refactor auth middleware') && sig10.chips === 1,
    'I5: Lexical 草稿保留多行结构且 @auth 芯片不误删正文里的 auth 单词', sig10);
  delete registry['[data-lexical-editor]'];
  delete registry['[data-composer-card]'];

  // I7: isProtectedOpaqueEl 保护 .xterm 内部大容器与 50/50 右侧分栏
  const xtermParent = makeNode('div'); xtermParent._closest.add('.xterm');
  const xtermInner = makeNode('div'); xtermInner.parentElement = xtermParent;
  const splitRight = makeNode('div'); splitRight._rect = { left: 640, top: 0, width: 640, height: 800 };
  ok(D.isProtectedOpaqueEl(xtermInner, 1280) && D.isProtectedOpaqueEl(splitRight, 1280),
    'I7: isProtectedOpaqueEl 保护 .xterm 内部子节点与 50/50 右侧分栏');

  // I6: forced-colors 关闭恢复后，ctx.theme 桥接能自动恢复
  registry['[role=menu]'] = origMenuReg10;
  win.__voyageConfig.reset();
  if (typeof t10Clean === 'function') t10Clean();

  let i6Overrides = 0;
  const i6Ctx = {
    effect(fn) { t10Clean = fn(); },
    inject(deps, cb) {
      if (Array.isArray(deps) && deps.includes('theme')) {
        cb({
          theme: {
            getTheme: () => ({ active: { colorScheme: 'dark' } }),
            overrideTokens: () => { i6Overrides++; return () => {}; },
          },
          on: () => () => {},
        });
      }
    },
  };
  mod.apply(i6Ctx);
  const beforeForced = i6Overrides;
  const forcedMq = win.matchMedia('(forced-colors: active)');
  forcedMq.fire(true);
  ok(D.state.on === false, 'I6a: forced-colors 开启后皮肤停用');
  forcedMq.fire(false);
  ok(D.state.on === true && D.state.themeBridgeActive === true && i6Overrides > beforeForced,
    'I6b: forced-colors 关闭恢复后重新接通 ctx.theme 桥接', { on: D.state.on, bridge: D.state.themeBridgeActive, beforeForced, i6Overrides });
  if (typeof t10Clean === 'function') t10Clean();
}

/* ───────────────── 11. 电影级高反差头盔舷窗 + oklab 感知玻璃 + 光标追踪镜面高光 + 天体首帧对齐 ───────────────── */
console.log('\n[11] 电影级高反差头盔舷窗 + oklab 感知玻璃 + 光标追踪镜面高光 + 天体首帧对齐');
{
  let t11Clean = null;
  doc.body.setAttribute('data-ds-dark-theme', '');
  mod.apply({ effect(fn) { t11Clean = fn(); } });

  const styleNode11 = created.filter(n => n.id === 'voyage-styles').slice(-1)[0];
  const css11 = styleNode11 ? String(styleNode11.textContent || '') : '';
  ok(/color-mix\(in oklab,/.test(css11), '深色玻璃与高亮色混合升级为感知均匀的 color-mix(in oklab, ...)');
  ok(/--voyage-spot-x/.test(css11) && /--voyage-spot-y/.test(css11), '输入舱与控制台接入 Raycast/Linear 风格光标镜面微光 (--voyage-spot-x / --voyage-spot-y)');
  ok(/#voyage-panel::before/.test(css11), '舰桥控制台具备 1px 顶部切面高光光刃 (#voyage-panel::before)');
  ok(/\.vp-sep/.test(css11), '舰桥控制台具备分区极细分隔线 (.vp-sep)');
  ok(/radial-gradient\([^)]*at 0% 0%/.test(css11) && /radial-gradient\([^)]*at 100% 100%/.test(css11), '#voyage-visor 具备四角深空头盔/舷窗光学暗角遮光弧（非荧光硬边框）');
  ok(!/#voyage-visor::before\{[^}]*border\s*:/.test(css11), '#voyage-visor 严格保持零硬边框');
  ok(!/@import|url\(/.test(css11), '升级后样式表依然保持零 @import / url()');

  // 回归：calcAppearInto 首帧 rAF 时间戳早于 featureAppearT0 时自动对齐，不卡在 0
  D.setGearCount(5);
  D.setGear(4, false);
  if (rafQueue.length) { const { cb } = rafQueue.shift(); nowMs += 16.67; cb(nowMs); } // 先预热黑洞 bundle
  D.state.featureAppearT0 = nowMs + 12; // 模拟 Chromium rAF now 早于 featureAppearT0
  if (rafQueue.length) { const { cb } = rafQueue.shift(); cb(nowMs); }
  ok(D.state.featureAppearT0 <= nowMs, '天体首帧 rAF 时间戳早于 featureAppearT0 时自动对齐，避免首帧隐身', { appearT0: D.state.featureAppearT0, nowMs });

  // 验证粒子/星尘防断层微噪点已烘焙进 ensureDustLayer（零每帧开销）
  ok(/anti-banding|filmGrain|grain/i.test(src), '远景深空尘埃层包含防 8-bit 色彩断层微颗粒烘焙');

  if (typeof t11Clean === 'function') t11Clean();
}

/* ───────────────── 12. 原生 WebGL GLSL 3D 虫洞跃迁 + 实体曲面头盔舷窗 + 极简去霓虹深色 UI ───────────────── */
console.log('\n[12] 原生 WebGL GLSL 3D 虫洞跃迁 + 实体曲面头盔舷窗 + 极简去霓虹深色 UI');
{
  let t12Clean = null;
  doc.body.setAttribute('data-ds-dark-theme', '');
  mod.apply({ effect(fn) { t12Clean = fn(); } });

  // 12a. 原生 WebGL 着色器源码与管线就绪（ACES 电影色调映射 + 3D FBM 体积虫洞 + 菲涅尔色散 + 零外部依赖）
  ok(typeof D.GL_WARP_FRAG === 'string' && /acesFilm/.test(D.GL_WARP_FRAG) && /fbm/.test(D.GL_WARP_FRAG),
    '原生 WebGL 片元着色器包含 3D FBM 体积虫洞与 ACES 电影色调映射');
  ok(typeof D.GL_WARP_FRAG === 'string' && /uWarp/.test(D.GL_WARP_FRAG) && /uProgress/.test(D.GL_WARP_FRAG) && /uParallax/.test(D.GL_WARP_FRAG),
    'WebGL 着色器暴露完整跃迁与视差 Uniform (uWarp / uProgress / uParallax)');
  ok(typeof D.initWebGLWarp === 'function' && typeof D.renderWebGLWarp === 'function' && typeof D.disposeWebGLWarp === 'function',
    'WebGL 渲染生命周期 API (initWebGLWarp / renderWebGLWarp / disposeWebGLWarp) 完备');

  // 12b. 无 WebGL 环境（Node DOM 桩）优雅降级不抛异常，画布节点完整清理
  const glCanvas = doc.body.children.find(n => n.id === 'voyage-gl');
  ok(!!glCanvas && glCanvas.style.pointerEvents === 'none' && glCanvas.style.zIndex === '0',
    '#voyage-gl 画布位于 z-index:0 且 pointer-events:none（位于对话毛玻璃之下）');
  const visorCanvas = doc.body.children.find(n => n.id === 'voyage-visor-canvas')
    || (doc.body.children.find(n => n.id === 'voyage-visor')?.children || []).find(n => n.id === 'voyage-visor-canvas');
  ok(!!visorCanvas && typeof D.renderVisorAperture === 'function',
    '第一人称曲面头盔/穹顶舷窗实体遮光开孔画布 #voyage-visor-canvas 与 renderVisorAperture 就绪');
  ok(/traceCupolaPath\([^)]*true\)/.test(src), '头盔开孔 evenodd 挖空路径保留外框 rect，绝不反向遮黑中央视野');

  // 12c. 极简去霓虹深色 UI：控制台切回现代无衬线字体，移除侧栏与 AI 消息块的廉价彩色霓虹发光
  const styleNode12 = created.filter(n => n.id === 'voyage-styles').slice(-1)[0];
  const css12 = styleNode12 ? String(styleNode12.textContent || '') : '';
  ok(/#voyage-panel\{[^}]*-apple-system/.test(css12), '舰桥控制台升级为 Apple/Linear 现代无衬线字体体系（不再全屏用等宽黑客字体）');
  const msgRule = (css12.match(/\[data-chat-flow-key\]:not\(\[data-chat-group-key\]\)[^\n]*::before\{[^}]*\}/) || [''])[0];
  ok(!!msgRule && !/box-shadow\s*:/.test(msgRule), 'AI 消息竖线移除廉价霓虹外发光 (box-shadow)');
  const panelOnRule = (css12.match(/#voyage-panel button\.vp-on\{[^}]*\}/) || [''])[0];
  ok(!!panelOnRule && /rgba\(255,255,255,/.test(panelOnRule) && !/var\(--voyage-accent-dim\)/.test(panelOnRule),
    '舰桥控制台激活态采用 visionOS 中性磨砂白玻璃，彻底告别荧光色块');

  if (typeof t12Clean === 'function') t12Clean();
  ok(!doc.body.children.some(n => n.id === 'voyage-gl'), 'disable() 后彻底移除 #voyage-gl 画布');
}

/* ───────────────── 13. v2.1 驾驶舱增强（异构档位/记忆/只升不降/阅读护盾/舷窗三态/三标签面板/后台通知/上下文微点）───────────────── */
console.log('\n[13] v2.1 驾驶舱增强（异构档位/记忆/只升不降/阅读护盾/舷窗三态/三标签面板/后台通知/上下文微点）');
{
  let t13Clean = null;
  doc.body.setAttribute('data-ds-dark-theme', '');
  mod.apply({ effect(fn) { t13Clean = fn(); } });

  // 13a. 新增配置默认值与安全夹紧
  const cfg13 = win.__voyageConfig.get();
  ok(cfg13.scrim === 0.5, '默认 scrim 阅读护盾浓度为 0.5', cfg13.scrim);
  ok(cfg13.visorMode === 'cupola', '默认 visorMode 为 cupola', cfg13.visorMode);
  ok(cfg13.effortMemory === true, '默认开启 effortMemory 按模型/会话记忆档位', cfg13.effortMemory);
  ok(cfg13.autopilotPolicy === 'upgrade-only', '默认 autopilotPolicy 为 upgrade-only（只升不降）', cfg13.autopilotPolicy);
  ok(cfg13.notifyDone === true, '默认开启后台长任务完成通知 notifyDone', cfg13.notifyDone);
  ok(cfg13.notifyApproval === true, '默认开启后台审批等待通知 notifyApproval', cfg13.notifyApproval);
  ok(cfg13.notifySound === false, '默认关闭轻提示音 notifySound（零打扰）', cfg13.notifySound);
  ok(cfg13.contextDot === true, '默认开启上下文水位 >80% 铭牌微点联动 contextDot', cfg13.contextDot);

  D.updateConfig({ scrim: 'bad', visorMode: 'hacked', autopilotPolicy: 'invalid' });
  ok(D.state.config.scrim === 0.5, '非法 scrim 脏值安全回落为默认 0.5', D.state.config.scrim);
  ok(D.state.config.visorMode === 'cupola', '非法 visorMode 脏值安全回落为 cupola', D.state.config.visorMode);
  ok(D.state.config.autopilotPolicy === 'upgrade-only', '非法 autopilotPolicy 脏值安全回落为 upgrade-only', D.state.config.autopilotPolicy);

  D.updateConfig({ scrim: 0.85, visorMode: 'subtle' });
  ok(doc.body.style.getPropertyValue('--voyage-scrim') === '0.85', '更新 scrim 后同步 --voyage-scrim CSS 变量', doc.body.style.getPropertyValue('--voyage-scrim'));
  ok(doc.body.getAttribute('data-voyage-visor') === 'subtle', '更新 visorMode 后同步 data-voyage-visor 属性', doc.body.getAttribute('data-voyage-visor'));

  const styleNode13 = created.filter(n => n.id === 'voyage-styles').slice(-1)[0];
  const css13 = styleNode13 ? String(styleNode13.textContent || '') : '';
  ok(/--voyage-scrim/.test(css13), '#voyage-overlay 样式绑定 --voyage-scrim 阅读护盾变量');
  ok(/data-voyage-visor="off"/.test(css13) && /data-voyage-visor="subtle"/.test(css13), '样式支持 visorMode 三形态（cupola / subtle / off）');

  // 13b. 异构模型档位全适配 + 只升不降策略
  const m3 = ['low', 'high', 'max'];
  const m6 = ['off', 'low', 'medium', 'high', 'xhigh', 'max'];
  const m2 = ['off', 'high'];
  ok(typeof D.pickAutopilotGear === 'function', 'pickAutopilotGear 可用');
  ok(D.pickAutopilotGear(12, [0, 1, 2], 0, -1, { menuTexts: m3, tier: 1, policy: 'auto' }) === 0, '3 档模型 [low,high,max]: L1 落到 low (0)');
  ok(D.pickAutopilotGear(92, [0, 1, 2], 0, -1, { menuTexts: m3, tier: 4, policy: 'auto' }) === 2, '3 档模型 [low,high,max]: L4 落到 max (2)');
  ok(D.pickAutopilotGear(14, [0, 1, 2, 3, 4, 5], 0, -1, { menuTexts: m6, tier: 1, policy: 'auto' }) === 1, '6 档模型含 off: L1 落到 low (1)，绝不误选 off (0)', D.pickAutopilotGear(14, [0, 1, 2, 3, 4, 5], 0, -1, { menuTexts: m6, tier: 1, policy: 'auto' }));
  ok(D.pickAutopilotGear(45, [0, 1, 2, 3, 4, 5], 1, -1, { menuTexts: m6, tier: 2, policy: 'auto' }) === 2, '6 档模型: L2 落到 medium (2)', D.pickAutopilotGear(45, [0, 1, 2, 3, 4, 5], 1, -1, { menuTexts: m6, tier: 2, policy: 'auto' }));
  ok(D.pickAutopilotGear(76, [0, 1, 2, 3, 4, 5], 1, -1, { menuTexts: m6, tier: 3, policy: 'auto' }) === 3, '6 档模型: L3 落到 high (3)', D.pickAutopilotGear(76, [0, 1, 2, 3, 4, 5], 1, -1, { menuTexts: m6, tier: 3, policy: 'auto' }));
  ok(D.pickAutopilotGear(94, [0, 1, 2, 3, 4, 5], 1, -1, { menuTexts: m6, tier: 4, policy: 'auto' }) === 5, '6 档模型: L4 落到 max (5)', D.pickAutopilotGear(94, [0, 1, 2, 3, 4, 5], 1, -1, { menuTexts: m6, tier: 4, policy: 'auto' }));
  ok(D.pickAutopilotGear(80, [0, 1], 0, -1, { menuTexts: m2, tier: 3, policy: 'auto' }) === 1, '2 档模型 [off,high]: L3 正确升到 high (1)');
  ok(D.pickAutopilotGear(12, [0, 1, 2], 2, -1, { menuTexts: m3, tier: 1, policy: 'upgrade-only' }) === 2, 'upgrade-only 策略: 当前 max 遇到 L1 草稿绝不降档', D.pickAutopilotGear(12, [0, 1, 2], 2, -1, { menuTexts: m3, tier: 1, policy: 'upgrade-only' }));
  ok(D.pickAutopilotGear(92, [0, 1, 2], 0, -1, { menuTexts: m3, tier: 4, policy: 'upgrade-only' }) === 2, 'upgrade-only 策略: 当前 low 遇到 L4 草稿正常升档到 max');

  // 13c. Effort Memory Map（按模型 + 会话记忆与解析）
  ok(typeof D.extractModelKey === 'function' && typeof D.recordEffortMemory === 'function' && typeof D.resolveEffortMemory === 'function' && typeof D.clearEffortMemory === 'function',
    'Effort Memory 核心 API 均已暴露');
  const fakeTrig = makeNode('button');
  fakeTrig.textContent = '梁 4.1 1214 Flash · routing group Max';
  const fakeEff = makeNode('span');
  fakeEff.className = '_triggerEffort_x1';
  fakeEff.textContent = 'Max';
  fakeTrig._sel['[class*=triggerEffort]'] = [fakeEff];
  fakeTrig.appendChild(fakeEff);
  const mk = D.extractModelKey ? D.extractModelKey(fakeTrig) : '';
  ok(mk.includes('4.1') && !/\bmax\b/i.test(mk), 'extractModelKey 从触发按钮剥离档位文案并稳定提取模型标识', mk);

  if (D.clearEffortMemory && D.recordEffortMemory && D.resolveEffortMemory) {
    D.clearEffortMemory();
    D.recordEffortMemory('sess-A', mk, 'high');
    ok(D.resolveEffortMemory('sess-A', mk) === 'high', '同会话同模型优先命中会话级记忆');
    ok(D.resolveEffortMemory('sess-B', mk) === 'high', '新会话同模型回退命中模型级记忆');
    D.recordEffortMemory('sess-B', mk, 'low');
    ok(D.resolveEffortMemory('sess-A', mk) === 'high', '会话 A 仍保留独立记忆 high');
    ok(D.resolveEffortMemory('sess-B', mk) === 'low', '会话 B 返回自身记忆 low');
    D.clearEffortMemory();
    ok(D.resolveEffortMemory('sess-A', mk) === null, 'clearEffortMemory 彻底清空已记忆档位');
  }

  // 13d. 三标签舰桥控制台 + ESC 收起
  const ro13 = created.filter(n => n.id === 'voyage-readout').slice(-1)[0];
  if (ro13) (ro13._listeners.click || []).slice().forEach(fn => fn({ target: ro13, stopPropagation() {} }));
  const p13 = created.filter(n => n.id === 'voyage-panel').slice(-1)[0];
  const allBtns13 = p13 ? p13.children.flatMap(c => c.children || []) : [];
  const tabBtns = allBtns13.filter(b => b.dataset && b.dataset.tab);
  ok(tabBtns.length === 3, '舰桥控制台具备 3 个分区标签页（视觉 / 领航 / 氛围）', tabBtns.map(b => b.dataset.tab));
  const pilotTabBtn = tabBtns.find(b => b.dataset.tab === 'pilot');
  const ambientTabBtn = tabBtns.find(b => b.dataset.tab === 'ambient');
  if (pilotTabBtn) (pilotTabBtn._listeners.click || []).forEach(fn => fn({}));
  const pilotRows = p13 ? p13.children.filter(c => c.dataset && c.dataset.vpTab === 'pilot') : [];
  const visualRows = p13 ? p13.children.filter(c => c.dataset && c.dataset.vpTab === 'visual') : [];
  ok(pilotRows.length > 0 && pilotRows.every(r => !r.hasAttribute('hidden')) && visualRows.every(r => r.hasAttribute('hidden')),
    '点击「领航」标签页仅显示领航区并隐藏视觉区');
  if (ambientTabBtn) (ambientTabBtn._listeners.click || []).forEach(fn => fn({}));
  const ambientRows = p13 ? p13.children.filter(c => c.dataset && c.dataset.vpTab === 'ambient') : [];
  ok(ambientRows.length > 0 && ambientRows.every(r => !r.hasAttribute('hidden')), '点击「氛围」标签页显示后台通知与上下文微点控制');
  doc.emit('keydown', { key: 'Escape' });
  ok(!!p13 && p13.hasAttribute('hidden'), '按下 Escape 键瞬间收起舰桥控制台');

  // 13e. 后台通知门禁（前台绝不打扰，后台触发）
  ok(typeof D.notifyCockpitEvent === 'function' && typeof D.playChime === 'function', '后台通知与星舰轻提示音 API 就绪');
  let notifCalls = 0;
  const origNotif = globalThis.Notification;
  globalThis.Notification = function FakeNotif(title, opts) { notifCalls++; this.title = title; this.opts = opts; };
  globalThis.Notification.permission = 'granted';
  doc.hidden = false;
  if (D.notifyCockpitEvent) D.notifyCockpitEvent('done', { elapsedMs: 15000 });
  ok(notifCalls === 0, '窗口在前台 (document.hidden=false) 时绝不弹系统通知', notifCalls);
  doc.hidden = true;
  if (D.notifyCockpitEvent) D.notifyCockpitEvent('done', { elapsedMs: 15000 });
  ok(notifCalls === 1, '窗口在后台且长任务完成 (>=10s) 时触发系统通知', notifCalls);
  if (D.notifyCockpitEvent) D.notifyCockpitEvent('approval', {});
  ok(notifCalls === 2, '窗口在后台且出现权限审批时触发系统通知', notifCalls);
  D.updateConfig({ notifyDone: false });
  if (D.notifyCockpitEvent) D.notifyCockpitEvent('done', { elapsedMs: 20000 });
  ok(notifCalls === 2, '关闭 notifyDone 后不再触发完成通知', notifCalls);
  doc.hidden = false;
  globalThis.Notification = origNotif;

  // 13f. 上下文水位被动解析（严格排除缓存命中 %，>80% 亮微点）
  ok(typeof D.parseContextPercent === 'function' && typeof D.syncContextDot === 'function', '上下文水位被动解析与微点同步 API 就绪');
  if (D.parseContextPercent) {
    ok(D.parseContextPercent('79 轮 883 步 · 152 tok/s   133M tok · 缓存命中 95%   15%') === 15, '正确跳过 缓存命中 95% 并提取真实上下文占比 15%');
    ok(D.parseContextPercent('133M tok · 缓存命中 95%') === null, '仅含缓存命中百分比时不误判为上下文水位');
    ok(D.parseContextPercent('Cache hit 92% · 84%') === 84, '英文环境下正确跳过 Cache hit 92% 并提取 84%');
  }
  if (D.syncContextDot && ro13) {
    D.updateConfig({ contextDot: true });
    D.syncContextDot(15);
    ok(!ro13.hasAttribute('data-voyage-ctx-level'), '上下文 15% (<80%) 时铭牌微点完全隐形');
    D.syncContextDot(84);
    ok(ro13.getAttribute('data-voyage-ctx-level') === 'warn', '上下文 84% (80%–91%) 时铭牌亮起琥珀微点 warn');
    D.syncContextDot(94);
    ok(ro13.getAttribute('data-voyage-ctx-level') === 'crit', '上下文 94% (>=92%) 时铭牌升级珊瑚红微点 crit');
    D.updateConfig({ contextDot: false });
    ok(!ro13.hasAttribute('data-voyage-ctx-level'), '关闭 contextDot 后立即清除铭牌微点');
  }

  if (typeof t13Clean === 'function') t13Clean();
  ok(!doc.body.hasAttribute('data-voyage-visor'), 'disable() 后清理 data-voyage-visor');
  ok(!doc.body.style.getPropertyValue('--voyage-scrim'), 'disable() 后清理 --voyage-scrim');
}

/* ───────────────── 14. 输入草稿本地防丢（Draft Auto-Save）───────────────── */
console.log('\n[14] 输入草稿本地防丢（Draft Auto-Save）');
{
  let t14Clean = null;
  doc.body.setAttribute('data-ds-dark-theme', '');
  mod.apply({ effect(fn) { t14Clean = fn(); } });

  const cfg14 = win.__voyageConfig.get();
  ok(cfg14.draftSave === true, '默认开启 draftSave 输入草稿本地防丢', cfg14.draftSave);
  ok(
    typeof D.saveDraftForSession === 'function'
      && typeof D.loadDraftForSession === 'function'
      && typeof D.clearDraftForSession === 'function'
      && typeof D.tryRestoreDraft === 'function',
    'Draft Auto-Save 核心 API 均已暴露',
  );

  if (D.saveDraftForSession && D.loadDraftForSession && D.clearDraftForSession) {
    D.clearDraftForSession('sess-d1');
    D.clearDraftForSession('sess-d2');
    D.saveDraftForSession('sess-d1', '实现一个零依赖状态机\n补充边界测试');
    D.saveDraftForSession('sess-d2', '另一段会话草稿');
    ok(D.loadDraftForSession('sess-d1') === '实现一个零依赖状态机\n补充边界测试', '按会话独立持久化草稿并完整保留换行');
    ok(D.loadDraftForSession('sess-d2') === '另一段会话草稿', '不同会话草稿彼此隔离互不覆盖');

    // 空文本保存视作删除该会话草稿
    D.saveDraftForSession('sess-d2', '   ');
    ok(D.loadDraftForSession('sess-d2') === '', '清空草稿后自动从存储移除该会话记录');

    // 长度上限守卫（<= 20000 字符，防误粘贴超大日志撑爆 localStorage）
    D.saveDraftForSession('sess-huge', 'x'.repeat(25000));
    ok(D.loadDraftForSession('sess-huge').length === 20000, '超长草稿安全截断至 20000 字符以内');
    D.clearDraftForSession('sess-huge');

    // 切回空输入框自动恢复草稿（textarea 场景），且非空输入框绝不覆盖用户现有输入
    const ta14 = makeNode('textarea');
    ta14.value = '';
    let taInputFired = 0;
    ta14.dispatchEvent = ev => { if (ev && ev.type === 'input') taInputFired++; };
    registry['textarea'] = [ta14];
    delete registry['[data-lexical-editor]'];
    D.state.lastDraftRestoredKey = '';
    D.saveDraftForSession('default', '重启后恢复的未发送提示词');
    const restored1 = D.tryRestoreDraft();
    ok(restored1 === true && ta14.value === '重启后恢复的未发送提示词' && taInputFired >= 1,
      '空输入框切回时自动恢复草稿并派发 input 事件同步宿主状态', { restored1, val: ta14.value, taInputFired });

    // 非空输入框绝不覆写
    ta14.value = '用户正在打的新字';
    D.state.lastDraftRestoredKey = '';
    const restored2 = D.tryRestoreDraft();
    ok(restored2 === false && ta14.value === '用户正在打的新字', '输入框已有内容时绝不覆写用户当前输入');

    // 发送消息开始生成（generating: false -> true）时自动清空已发送会话草稿
    D.saveDraftForSession('default', '刚发出去的任务');
    registry['[data-chat-running]'] = [makeNode('div')];
    D.syncGenerating();
    ok(D.loadDraftForSession('default') === '', '消息发出开始生成后自动清空本会话草稿，防止重复回填');
    registry['[data-chat-running]'] = [];
    D.syncGenerating();

    // 关闭 draftSave 后停止恢复
    D.saveDraftForSession('default', '关闭开关后不应恢复');
    ta14.value = '';
    D.state.lastDraftRestoredKey = '';
    D.updateConfig({ draftSave: false });
    ok(D.tryRestoreDraft() === false && ta14.value === '', '关闭 draftSave 开关后不再自动恢复草稿');
    D.updateConfig({ draftSave: true });
    D.clearDraftForSession('default');
    D.clearDraftForSession('sess-d1');
    delete registry['textarea'];
  }

  // 控制台「氛围」标签页包含草稿防丢开关按钮
  const ro14 = created.filter(n => n.id === 'voyage-readout').slice(-1)[0];
  if (ro14) (ro14._listeners.click || []).slice().forEach(fn => fn({ target: ro14, stopPropagation() {} }));
  const p14 = created.filter(n => n.id === 'voyage-panel').slice(-1)[0];
  const draftBtn = p14 ? p14.children.flatMap(c => c.children || []).find(b => b.dataset && b.dataset.k === 'draftSave') : null;
  ok(!!draftBtn, '控制台「氛围」标签页提供「草稿防丢」独立开关按钮');

  if (typeof t14Clean === 'function') t14Clean();
}

/* ───────────────── 15. 卡冈图雅黑洞原生 WebGL GLSL 相对论重铸 ───────────────── */
console.log('\n[15] 卡冈图雅黑洞原生 WebGL GLSL 相对论重铸');
{
  // 15a. 着色器包含完整相对论测地线光线步进、多普勒聚束、光子环与包围圆早退优化
  ok(typeof D.GL_WARP_FRAG === 'string' && /sampleGargantua/.test(D.GL_WARP_FRAG),
    'GL_WARP_FRAG 包含原生 GLSL 卡冈图雅黑洞采样函数 sampleGargantua');
  ok(/uniform\s+float\s+uHole\b/.test(D.GL_WARP_FRAG)
    && /uniform\s+vec2\s+uHoleCenter\b/.test(D.GL_WARP_FRAG)
    && /uniform\s+float\s+uHoleRadius\b/.test(D.GL_WARP_FRAG)
    && /uniform\s+float\s+uThrust\b/.test(D.GL_WARP_FRAG),
    'GL_WARP_FRAG 声明 uHole / uHoleCenter / uHoleRadius / uThrust 四个黑洞 Uniform');
  ok(/doppler/i.test(D.GL_WARP_FRAG) && /minR/.test(D.GL_WARP_FRAG),
    'GLSL 黑洞实现相对论多普勒亮暗不对称与近视界最小半径光子环积分');

  // 15b. 模拟 WebGL 上下文验证 Uniform 上传、GL Y 轴翻转、动效不误锁空闲缓存
  const uniforms = {};
  const fakeGl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
    ARRAY_BUFFER: 5, STATIC_DRAW: 6, FLOAT: 7, COLOR_BUFFER_BIT: 8, TRIANGLES: 9,
    draws: 0,
    createShader: () => ({}),
    shaderSource() {},
    compileShader() {},
    getShaderParameter: () => true,
    deleteShader() {},
    createProgram: () => ({}),
    attachShader() {},
    linkProgram() {},
    getProgramParameter: () => true,
    deleteProgram() {},
    createBuffer: () => ({}),
    bindBuffer() {},
    bufferData() {},
    getAttribLocation: () => 0,
    enableVertexAttribArray() {},
    vertexAttribPointer() {},
    getUniformLocation: (_p, name) => name,
    isContextLost: () => false,
    viewport() {},
    clearColor() {},
    clear() {},
    useProgram() {},
    uniform1f(loc, v) { uniforms[loc] = v; },
    uniform2f(loc, a, b) { uniforms[loc] = [a, b]; },
    uniform3f(loc, a, b, c) { uniforms[loc] = [a, b, c]; },
    drawArrays() { this.draws++; },
  };
  const mockGlCanvas = makeNode('canvas');
  mockGlCanvas.width = 1440;
  mockGlCanvas.height = 900;
  mockGlCanvas.getContext = kind => (kind === 'webgl2' || kind === 'webgl' ? fakeGl : null);

  D.disposeWebGLWarp();
  D.state.dark = true;
  const inited = D.initWebGLWarp(mockGlCanvas);
  ok(inited === true, 'mock WebGL 上下文下 initWebGLWarp 初始化成功');

  const ok1 = D.renderWebGLWarp(1440, 900, 1000, 0, 0, 1, '#FF9E3D', '#F43F5E', 1.0, 0, 0, {
    active: 1.0, cx: 1123, cy: 270, ringR: 103.5, thrust: 1.85,
  });
  ok(ok1 === true && uniforms.uHole === 1.0, '事件视界激活时上传 uHole = 1.0', uniforms.uHole);
  ok(Array.isArray(uniforms.uHoleCenter) && Math.abs(uniforms.uHoleCenter[0] - 1123 / 1440) < 0.01 && Math.abs(uniforms.uHoleCenter[1] - (1 - 270 / 900)) < 0.01,
    'uHoleCenter 正确归一化并执行 GL 坐标系 Y 轴翻转 (1 - cy/H)', uniforms.uHoleCenter);
  ok(typeof uniforms.uHoleRadius === 'number' && uniforms.uHoleRadius > 0.05 && uniforms.uHoleRadius < 0.3,
    'uHoleRadius 正确按视口高度归一化', uniforms.uHoleRadius);
  ok(uniforms.uThrust === 1.85, 'uThrust 实时传入生成推力倍率驱动吸积盘加速', uniforms.uThrust);

  // 黑洞激活时下一帧（uTime 推进）必须继续重绘以维持吸积盘连续旋转，不可被静息缓存锁死
  const drawsBefore = fakeGl.draws;
  D.renderWebGLWarp(1440, 900, 1016, 0, 0, 1, '#FF9E3D', '#F43F5E', 1.0, 0, 0, {
    active: 1.0, cx: 1123, cy: 270, ringR: 103.5, thrust: 1.0,
  });
  ok(fakeGl.draws === drawsBefore + 1, '事件视界激活期间逐帧驱动 GPU 吸积盘旋转，不被 glIdleKey 误跳过', { drawsBefore, after: fakeGl.draws });

  // 切回非黑洞档位（uHole = 0）后，静息节能 glIdleKey 仍然生效（第二次同参调用跳过 GPU draw）
  D.renderWebGLWarp(1440, 900, 2000, 0, 0, 1, '#38BDF8', '#00F0FF', 1.0, 0, 0, null);
  const drawsIdle1 = fakeGl.draws;
  D.renderWebGLWarp(1440, 900, 2016, 0, 0, 1, '#38BDF8', '#00F0FF', 1.0, 0, 0, null);
  ok(uniforms.uHole === 0 && fakeGl.draws === drawsIdle1, '非黑洞档位静息时 glIdleKey 照常跳过重绘（0.0ms 空闲 GPU 开销）', { uHole: uniforms.uHole, drawsIdle1, after: fakeGl.draws });

  // 15c. 高分屏 DPR 1.5 与混合微雕协同（保留 2D 精雕矢量黑洞，WebGL 叠加零噪点电影光学层）
  ok(/P\.ring\b/.test(src) && !/P\.ring\s*&&\s*!\(dark\s*&&\s*glWarpReady\(\)\)/.test(src),
    '深色 WebGL 激活时保留 2D 微雕黑洞，并与 WebGL 纯解析电影光学层无痕协同');
  ok(/Math\.min\(window\.devicePixelRatio\s*\|\|\s*1,\s*1\.5\)/.test(src),
    'WebGL 画布 DPR 上限提升至 1.5（匹配高分屏 Retina 锐度）');

  D.disposeWebGLWarp();
}

/* ───────────────── 16. 稳定性与安全性加固审计 ───────────────── */
console.log('\n[16] 稳定性与安全性加固审计');
{
  // 16a. 静态零危操作与零网络外联防线（针对完整打包后的 client.js）
  ok(!/\beval\s*\(/.test(src), 'client.js 不含 eval(');
  ok(!/\bnew\s+Function\b/.test(src), 'client.js 不含 new Function');
  ok(!/\.innerHTML\b|\.outerHTML\b|\.insertAdjacentHTML\b|\bdocument\.write\b/.test(src), 'client.js 零 HTML 注入 API');
  ok(!/\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bsendBeacon\b/.test(src), 'client.js 零网络请求 API');
  ok(!/https?:\/\//i.test(src), 'client.js 零外部 HTTP(S) URL');

  // 16b. localStorage 原型污染与保留键防御（__proto__ / constructor / toString）
  let t16Clean = null;
  doc.body.setAttribute('data-ds-dark-theme', '');
  const lsBacking = new Map();
  const origLsDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: k => (lsBacking.has(k) ? lsBacking.get(k) : null),
      setItem: (k, v) => { lsBacking.set(k, String(v)); },
      removeItem: k => { lsBacking.delete(k); },
    },
  });
  mod.apply({ effect(fn) { t16Clean = fn(); } });

  globalThis.localStorage.setItem(
    'voyage-theme:drafts',
    '{"__proto__":{"text":"polluted","ts":1},"constructor":{"text":"bad","ts":1},"safe-key":{"text":"clean","ts":2}}',
  );
  globalThis.localStorage.setItem(
    'voyage-theme:effort-memory',
    '{"sessions":{"__proto__|m":{"effort":"max","ts":1}},"models":{"__proto__":{"effort":"max","ts":1},"constructor":{"effort":"max","ts":1},"safe-m":{"effort":"high","ts":2}}}',
  );
  // 重新挂载使缓存重建，验证解析时彻底过滤危险键并保留合法键
  if (typeof t16Clean === 'function') t16Clean();
  mod.apply({ effect(fn) { t16Clean = fn(); } });
  ok(D.loadDraftForSession('__proto__') === '', '草稿存储拒绝 __proto__ 键');
  ok(D.loadDraftForSession('constructor') === '', '草稿存储拒绝 constructor 键');
  ok(D.loadDraftForSession('toString') === '', '草稿存储拒绝原型方法名 toString');
  ok(D.loadDraftForSession('safe-key') === 'clean', '合法草稿键正常读取');
  ok(D.resolveEffortMemory('default', '__proto__') === null, '档位记忆拒绝 __proto__ 键');
  ok(D.resolveEffortMemory('default', 'constructor') === null, '档位记忆拒绝 constructor 键');
  ok(D.resolveEffortMemory('default', 'toString') === null, '档位记忆拒绝原型方法名 toString');
  ok(D.resolveEffortMemory('default', 'safe-m') === 'high', '合法档位记忆正常读取');
  D.clearDraftForSession('safe-key');
  D.clearEffortMemory();
  if (origLsDesc) Object.defineProperty(globalThis, 'localStorage', origLsDesc);
  else delete globalThis.localStorage;

  // 16c. 草稿自动恢复绝不抢占其他输入框或模态框焦点，并在焦点释放后正常补恢复
  const ta16 = makeNode('textarea');
  ta16.value = '';
  let ta16Focused = 0;
  ta16.focus = () => { ta16Focused++; };
  const otherInput = makeNode('input');
  registry['textarea'] = [ta16];
  delete registry['[data-lexical-editor]'];
  D.saveDraftForSession('default', '防抢焦点草稿');
  D.state.lastDraftRestoredKey = '';
  doc.activeElement = otherInput;
  const blockedByFocus = D.tryRestoreDraft();
  ok(blockedByFocus === false && ta16Focused === 0 && ta16.value === '',
    '用户正在其他输入框打字时绝不抢焦点恢复草稿', { blockedByFocus, ta16Focused, val: ta16.value });

  // 外部模态框打开时同样暂缓恢复
  doc.activeElement = null;
  const extDialog = makeNode('div');
  extDialog.setAttribute('role', 'dialog');
  registry['[role="dialog"],[aria-modal="true"]'] = [extDialog];
  const blockedByDialog = D.tryRestoreDraft();
  ok(blockedByDialog === false && ta16.value === '',
    '宿主存在打开的模态框时暂缓恢复草稿', { blockedByDialog, val: ta16.value });

  // 关闭模态框且焦点释放后，自动补恢复成功（说明前两次未误锁 lastDraftRestoredKey）
  delete registry['[role="dialog"],[aria-modal="true"]'];
  const restoredAfter = D.tryRestoreDraft();
  ok(restoredAfter === true && ta16.value === '防抢焦点草稿',
    '焦点与模态框释放后自动补恢复草稿成功', { restoredAfter, val: ta16.value });
  D.clearDraftForSession('default');
  delete registry['textarea'];

  // 16d. WebGL 丢上下文期间绝不误发 drawArrays，且 disposeWebGLWarp 主动释放 GPU 槽位
  let lostFlag = false;
  let loseCtxExtCalls = 0;
  const fakeGl16 = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
    ARRAY_BUFFER: 5, STATIC_DRAW: 6, FLOAT: 7, COLOR_BUFFER_BIT: 8, TRIANGLES: 9,
    draws: 0,
    createShader: () => ({}), shaderSource() {}, compileShader() {},
    getShaderParameter: () => true, deleteShader() {},
    createProgram: () => ({}), attachShader() {}, linkProgram() {},
    getProgramParameter: () => true, deleteProgram() {},
    createBuffer: () => ({}), bindBuffer() {}, bufferData() {}, deleteBuffer() {},
    getAttribLocation: () => 0, enableVertexAttribArray() {}, vertexAttribPointer() {},
    getUniformLocation: (_p, name) => name,
    isContextLost: () => lostFlag,
    getExtension: name => (name === 'WEBGL_lose_context' ? { loseContext() { loseCtxExtCalls++; } } : null),
    viewport() {}, clearColor() {}, clear() {}, useProgram() {},
    uniform1f() {}, uniform2f() {}, uniform3f() {},
    drawArrays() { this.draws++; },
  };
  const glC16 = makeNode('canvas');
  glC16.width = 1280; glC16.height = 720;
  glC16.getContext = kind => (kind === 'webgl2' || kind === 'webgl' ? fakeGl16 : null);
  D.disposeWebGLWarp();
  D.state.dark = true;
  ok(D.initWebGLWarp(glC16) === true, 'WebGL 正常上下文初始化成功');
  lostFlag = true;
  const drawWhileLost = D.renderWebGLWarp(1280, 720, 1000, 0.5, 0.5, 1, '#38BDF8', '#00F0FF', 1.0, 0, 0, null);
  ok(drawWhileLost === false && fakeGl16.draws === 0,
    'WebGL 上下文丢失期间跳过渲染且不调用 drawArrays', { drawWhileLost, draws: fakeGl16.draws });
  lostFlag = false;
  D.disposeWebGLWarp();
  ok(loseCtxExtCalls === 1, 'disposeWebGLWarp 主动调用 WEBGL_lose_context 释放 GPU 槽位', loseCtxExtCalls);

  // 16e. AudioContext 并发限制守卫：连续播放提示音立即关闭前一个实例，避免打满浏览器上限
  const origAC = win.AudioContext;
  let acCreated = 0, acClosed = 0;
  win.AudioContext = function FakeAC() {
    acCreated++;
    this.state = 'running';
    this.currentTime = 0;
    this.destination = {};
    this.resume = () => Promise.resolve();
    this.createOscillator = () => ({
      type: 'sine',
      frequency: { setValueAtTime() {} },
      connect() {}, start() {}, stop() {},
    });
    this.createGain = () => ({
      gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect() {},
    });
    this.close = () => { if (!this._closed) { this._closed = true; acClosed++; } return Promise.resolve(); };
  };
  D.playChime('done');
  D.playChime('done');
  D.playChime('approval');
  ok(acCreated === 3 && acClosed >= 2, '连续触发提示音即时回收前序 AudioContext，防止并发超限', { acCreated, acClosed });
  win.AudioContext = origAC;

  // 16f. disable() 彻底清理定时器与宿主 DOM 缓存引用，防止卸载/热重载泄漏
  D.state.sidebarEl = makeNode('aside');
  D.state.scrollEl = makeNode('div');
  if (typeof t16Clean === 'function') t16Clean();
  ok(D.state.sidebarEl === null && D.state.scrollEl === null, 'disable() 清空 sidebarEl / scrollEl 宿主引用');
  ok(D.state.readoutTimer === 0, 'disable() 清空 readoutTimer');
  ok(acClosed === 3, 'disable() 即时关闭尚未结束的 AudioContext', { acCreated, acClosed });
}

console.log('\n' + (failures ? `✗ ${failures} 项失败` : '✓ 全部通过'));
process.exit(failures ? 1 : 0);
