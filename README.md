# 远航 Voyage — DeepSeek Harness 太空驾驶舱主题插件（v2.2）

> **推理强度 = 离地距离**。档位越低越近地（蓝青瑞利散射地平线 + 极光与低轨卫星），越高越驶向深空与引力奇点（立体弯月 → 6 芒日全食 → 量子脉冲星灯塔扫束 → 视网膜级混合渲染卡冈图雅黑洞）；搭配 **Apple visionOS / Linear 极简暗色磨砂玻璃驾驶舱**、**穹顶舷窗三形态**、**WebGL 3D 体积虫洞跃迁** 与 **零重叠驾驶舱增强套件**。

## 效果预览

![DEEP SPACE — 量子脉冲星与双极喷流](./assets/deep-space.png)

![EVENT HORIZON — 视网膜级混合渲染卡冈图雅黑洞与三标签舰桥控制台](./assets/event-horizon.png)

## 核心特性（v2.2.0）

- **视网膜级混合渲染 Event Horizon & WebGL 3D 体积虫洞**：
  - 保留 `1.5×` DPR 精雕 2D 矢量黑洞（弯曲时空测地线、3D 螺旋吸积涡盘、蓝白 ISCO 临界环、热斑、28 道吸积微流与引力波涟漪），叠合原生 `1.5×` DPR 零噪点纯解析 WebGL 65mm IMAX 电影光学增强层（流动多普勒微光、8 点钟星光珠与克制变形镜头细光丝、生成推力呼吸辉光）。
  - 换档瞬间在 GPU 端触发原生 **WebGL 3D 体积虫洞跃迁** + RGB 曲面玻璃色散 + 爱因斯坦引力透镜冲击波；静息零重绘、无 WebGL 环境自动静默回退 2D 管线，`webglcontextlost` 期间自动暂停绘制并在卸载时主动释放 GPU 槽位。
- **第一人称穹顶舷窗三形态 + Apple visionOS / Linear 中性暗色玻璃 UI**：
  - 95% 中性阳极曜石与磨砂白玻璃材质（零廉价荧光边框与彩色光晕），轨道色温回归窗外宇宙，仅以极克制的刻度点与聚焦微边融入 UI；
  - 舷窗支持 **穹顶舷窗（`cupola`）/ 隐形微光（`subtle`）/ 纯深空（`off`）** 三态一键切换，左侧预留安全边距绝不遮挡原生大纲刻度条；
  - 新增 **阅读护盾滑块（`scrim` 0%–100%）** 独立调节中央阅读区底色浓度；
  - 紧凑 `276px` **三标签舰桥控制台（视觉 / 领航 / 氛围）**，采用独立 `px` 标尺（不受宿主大字号撑大），支持 `Escape` 与点击外部瞬间收起、窗口缩放时自动重新贴靠。
- **本地零 Token 四级可解释自动领航（Autopilot）+ 按模型/会话记档（Effort Memory）**：
  - 自动领航默认关闭；开启后纯本地同步识别 4 级语义意图（翻译润色 / 常规开发 / 排错分析 / 架构重构与深度指令），支持**跨异构模型档位映射**（兼容 `low/high/max`、`off..xhigh..max`、`minimal..max`、`off/high` 等不同模型阶梯，存在 `low/minimal` 时不误选 `off`）；
  - 默认 **只升不降（`upgrade-only`）** 策略，可随时切换为自由升降（`auto`）；IME 组合输入保护、无闪烁静默切档且绝不抢输入框焦点；手动点选档位后本轮锁定不抢权；
  - **按模型 / 会话记忆推理档位（`effortMemory`）**：手动切换档位后按「会话 + 模型」优先、回退「模型级」自动恢复（LRU 48 条），面板实时显示摘要并支持一键清空。
- **零打扰驾驶舱体验增强**：
  - **输入草稿按会话本地防丢（`draftSave`）**：`450ms` 防抖自动保存未发送草稿（兼容 Lexical 富文本与 `<textarea>`，IME 安全，上限 20,000 字，LRU 32 会话）；切回空输入框自动恢复，**绝不覆写已有内容、绝不从模态框/终端/其他输入框抢焦点**，消息发出进入生成态即自动清空本会话草稿；
  - **后台完成 / 审批通知 & 零依赖 Web Audio 轻提示音**：严格仅在窗口切后台（`document.hidden === true`）时触发（长任务完成 `>= 10s` 或等待权限审批），前台零打扰；轻提示音默认静音且支持面板试听；
  - **上下文水位被动微点联动（`contextDot`）**：不新增任何冗余进度条，仅被动读取状态底栏（自动剔除「缓存命中 %」避免误判），`< 80%` 完全隐形，`80%–91%` 在铭牌尾端亮起 `4.5px` 琥珀微点，`>= 92%` 升级为珊瑚红。
- **五档太空天体叙事与 DSH `0.2.x / 0.3.x / 0.4.x` 全兼容**：
  | 锚点 | 铭牌显示 | 深色光谱 | 标志天体与视觉特征 |
  |---|---|---|---|
  | `leo` 近地轨道 | `LOW EARTH ORBIT` | `#38BDF8 → #00F0FF` | 三阶瑞利散射地球弧光带 + 极光薄纱脉动 + 低轨卫星反光划过 |
  | `moon` 月球轨道 | `LUNAR ORBIT` | `#A5F3FC → #60A5FA` | 离屏冷银立体弯月弧 + 地球反照灰面与克制月海微影 + 视差星群 |
  | `sun` 太阳轨道 | `SOLAR ORBIT` | `#FBBF24 → #FB7185` | 轻量 2 层日全食：静谧日冕 + 11 点方向 6 芒钻石星芒呼吸 + 镜头拉丝 |
  | `deep` 深空 | `DEEP SPACE` | `#A78BFA → #22D3EE` | 量子脉冲星：双极喷流 ±7° 灯塔扫束 + 心跳脉冲 + 激波环 + 偶极磁力线 + 22 颗光子流 |
  | `horizon` 事件视界 | `EVENT HORIZON` | `#FF9E3D → #F43F5E` | 视网膜级混合卡冈图雅黑洞：2D 精雕测地线与 3D 涡盘 + WebGL 65mm 解析光学与变形镜头微光 |
  - 顶层 `inject: []` 零强依赖兜底，DSH 0.3/0.4 下原生桥接 `ctx.theme.overrideTokens('dsh-voyage-theme', ...)`；严格保护侧边终端（`.xterm`）、文档预览 `iframe`、模态框与右侧分栏不被抠透。
- **60fps 丝滑渲染与低显存守卫**：
  - vsync 整数分频 + `p90` 自适应（先降画质 `Q2 → Q1 → Q0`，再降帧率 `60 → 30 → 20`，永不低于 `20fps`）；支持 `prefers-reduced-motion`、`prefers-reduced-transparency`、`forced-colors` 自动退让、`0×0` 窗口守卫、`contextlost/restored` 恢复与渲染熔断；禁用即 100% 无痕还原。

## 兼容矩阵

| DSH 版本 | 兼容状态 | 说明 |
|---|---|---|
| `0.2.x`（已实机验证 `0.2.2-rc.5`） | ✅ 支持 | 自动走 DOM/CSS 回退通道与 `<textarea>` 适配 |
| `0.3.x`（对齐 `0.3.0-rc.5` 契约） | ✅ 支持 | 原生接入 `ctx.theme.overrideTokens` + Lexical 编辑器 + 窄屏响应式 |
| `0.4.x`（对齐 `0.4.0-alpha.1` 契约） | ✅ 支持 | 兼容新版 `ThemeRuntime`、`corner-shape` 与保护区规则 |

## 安装

要求：DeepSeek Harness (DSH) `0.2.x / 0.3.x / 0.4.x`（`client platform=web`）；仅本地二次开发构建与跑自测时需要 Node.js ≥ 22。

### 方式一：DSH CLI / 插件市场一键安装（推荐）

```bash
dsh plugin --profile web add github:zhsilent0035/dsh-voyage-theme
```

或在内置插件市场（`dsh-market`）中搜索 **`dsh-voyage-theme`** 一键安装启用。

### 方式二：本地克隆安装

1. 克隆本仓库到本地目录（建议使用无中文/无空格路径，例如 `D:\Plugins\dsh-voyage-theme`）：
   ```bash
   git clone https://github.com/zhsilent0035/dsh-voyage-theme.git
   ```
2. 在 DSH 中安装插件包：
   ```bash
   plugin_manager install_bundle target=<你的本地插件路径>
   ```
3. **重启 DSH 应用**后生效（桌面端按 `Ctrl+R` 仅重载页面，请从托盘彻底退出再重开）。

卸载：在 DSH 插件管理里禁用或移除 `voyage-theme`，插件会在 `disable()` 中彻底还原画布、WebGL 上下文、样式、官方 Token 叠层、舞台标记、铭牌与控制台，不留任何残留。

## 安全与隐私

- **零网络、零 Token**：全插件不发起任何 `fetch` / `XMLHttpRequest` / `WebSocket` / `sendBeacon`，零遥测、零外链、零远程模型调用。
- **零外部依赖**：`package.json` 无任何 npm 依赖，无 `install` / `postinstall` 脚本。
- **零动态执行与注入**：无 `eval` / `new Function` / `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `@import` / CSS `url()`，全部 DOM 均由 `createElement` + `textContent` 构建；反序列化均采用空原型字典并过滤 `__proto__` / `constructor` / `prototype`。
- **本地存储完全透明**：仅在本机浏览器 `localStorage` 中保存以下 3 个独立键，绝不上传：
  - `voyage-theme:config`：控制台视觉与功能开关配置；
  - `voyage-theme:effort-memory`：按模型/会话记忆的推理档位偏好（LRU 48 条，可在控制台「领航」页一键清空或关闭）；
  - `voyage-theme:drafts`：按会话本地防丢的未发送草稿（LRU 32 条、单条上限 20,000 字，发送开始生成即自动删除；如习惯在输入框粘贴密钥等敏感信息，可在控制台「氛围 → 草稿防丢」随时关闭）。
- **自动领航隐私边界**：自动领航（`autopilot`）**默认关闭**；开启后仅在浏览器内存同步读取当前草稿的结构与关键词特征打分，不读取历史会话、不上传、不碰 Cookie 与凭据。

## 目录结构

```text
dsh-voyage-theme/
├── package.json          # DSH bundle 清单与 build/test 脚本
├── cordis.patch.yml      # Cordis insert 声明（id: voyage-theme）
├── index.js              # Host 侧入口（空实现，纯前端插件）
├── client.js             # 由 tools/build.mjs 产出的零依赖单文件运行产物
├── src/                  # 14 个模块化源码（config / i18n / state / dsh-bridge / cockpit / autopilot / styles / ui / render/*）
├── icon.svg              # 插件图标
├── screenshots.json      # 插件市场预览图清单
├── assets/               # 预览截图
├── locale/               # 插件清单中英文语言包
└── tools/
    ├── build.mjs         # 零依赖 Node 打包脚本（支持 --check 同步校验）
    └── selftest-gear.mjs # 纯 Node 自动化自测（16 组全覆盖，无需浏览器，Node >= 22）
```

## 运行时配置与性能遥测

除了直接点击输入舱右上沿的轨道铭牌调出三标签舰桥控制台，也可在开发者工具中调用：

```js
window.__voyageConfig.get();
window.__voyageConfig.set({
  intensity: 1.0,                  // 0 ~ 1.5，背景整体强度
  scrim: 0.5,                      // 0 ~ 1.0，中央阅读护盾浓度
  visorMode: 'cupola',             // 'cupola'（穹顶舷窗）| 'subtle'（隐形微光）| 'off'（纯深空）
  lightStrength: 1.0,              // 0 ~ 1.5，浅色天文星图显影倍率
  glass: true,                     // 舷窗玻璃半透明开关
  warp: true,                      // WebGL 3D 体积虫洞跃迁开关
  parallax: true,                  // 3D 舷窗鼠标视差开关
  readout: true,                   // 轨道读数铭牌开关
  autopilot: false,                // 本地零 Token 自动领航（默认关闭）
  autopilotPolicy: 'upgrade-only', // 'upgrade-only'（只升不降）| 'auto'（自由升降）
  effortMemory: true,              // 按模型/会话记忆推理档位
  notifyDone: true,                // 后台长任务完成通知（>= 10s）
  notifyApproval: true,            // 后台审批等待通知
  notifySound: false,              // Web Audio 星舰轻提示音（默认静音）
  contextDot: true,                // 上下文水位 >80% 铭牌微点联动
  draftSave: true,                 // 输入草稿按会话本地防丢
  orbitLock: null,                 // null（自动）| 'leo' | 'moon' | 'sun' | 'deep' | 'horizon'
  fps: 60,                         // 60（流畅 60）/ 0（静态）
});
window.__voyageConfig.analyzeDraft('重构分布式锁并发架构并排查死锁根因');
window.__voyageConfig.perf(); // { fps, vsyncMs, divisor, quality, p50, p90, longFrames }
window.__voyageConfig.reset();
```

## 本地构建与自测

需要 Node.js ≥ 22（零 npm 依赖，无需 `npm install`）：

```bash
npm run build
npm test
```

## License

[MIT](./LICENSE)
