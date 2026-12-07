# 远航 Voyage — DeepSeek Harness 太空主题插件

> **推理强度 = 离地距离**。档位越低越近地（蓝青瑞利散射地平线、明亮星群），越高越驶向深空与引力奇点（轻量 6 芒日全食 → 量子脉冲星灯塔扫束 → 卡冈图雅 3D 旋转黑洞）。

## 效果预览

![DEEP SPACE — 量子脉冲星与双极喷流](./assets/deep-space.png)

![EVENT HORIZON — 卡冈图雅黑洞与吸积盘](./assets/event-horizon.png)

## 视觉与特性（v1.5.0）

- **五档太空天体叙事**：随推理强度自动切换深空色温、双色科幻光谱（`--voyage-accent` + `--voyage-accent-2`）与专属天体奇观：
  | 锚点 | 铭牌显示 | 深色光谱 | 标志天体与视觉特征 |
  |---|---|---|---|
  | `leo` 近地轨道 | `LOW EARTH ORBIT` | `#38BDF8 → #00F0FF` | 底部三阶瑞利散射地球弧光带（冰白晨线 + 电离青蓝 + 深海柔雾） |
  | `moon` 月球轨道 | `LUNAR ORBIT` | `#A5F3FC → #60A5FA` | 左下冷银弯月边缘弧线 + 低速视差星群 |
  | `sun` 太阳轨道 | `SOLAR ORBIT` | `#FBBF24 → #FB7185` | 轻量 2 层日全食：珍珠白/香槟金静谧日冕 + 11 点方向 6 芒钻石星芒呼吸 + 离屏水平镜头拉丝 |
  | `deep` 深空 | `DEEP SPACE` | `#A78BFA → #22D3EE` | 量子脉冲星：双极喷流 ±7° 灯塔扫束 + 心跳脉冲（1.4s / 生成中 0.9s）+ 赤道激波环 + 偶极磁力线 + 脉冲星风云 + 22 颗青/紫光子拖尾 + 多普勒蓝移星轨 |
  | `horizon` 事件视界 | `EVENT HORIZON` | `#FF9E3D → #F43F5E` | 卡冈图雅黑洞：弯曲时空引力井测地线 + 真 3D 前后遮挡旋转螺旋吸积涡盘 + 蓝白 ISCO 临界光子环 + 3 团高速聚束耀斑热斑 + 28 颗绕盘/掠拱拖尾流粒 + 潮汐红移吸入与视界 X 射线微闪 + 生成中引力波涟漪 + 顶部奇点光带剪影 |
- **60fps 丝滑重构与 p90 自适应**：
  - 帧循环采用 **vsync 整数分频**，默认 **流畅 60fps**（控制台提供「流畅 60 / 静态」两档，旧版 30/15 自动迁移），窗口失焦降为 30fps，不可见自动停帧。
  - **先降画质再降帧率**：按最近 90 帧 `p90` 耗时评估，先降画质阶梯（`Q2 → Q1 → Q0`），再降帧率（`60 → 30 → 20`，永不低于 20fps），切档/生成结束自动重置评估恢复。
- **底层画布 + 精准毛玻璃**：画布位于 `z-index: 0`（内容之下），绝不污染图片与正文色彩；`backdrop-filter` 仅精准保留在侧栏外层（`10px`）与输入舱（`12px`），普通消息卡片与弹层改用高不透明半透底色，大幅减轻 GPU 合成压力。
- **动态生命力**：换档触发 650ms 径向跃迁光尾、350ms 天体浮现淡入与铭牌 5 颗刻度点级联点亮；AI 生成中触发全局 `tempo` 加速（星流 1.85×、脉冲星心跳加快、黑洞引力波涟漪与输入舱底边 1.5px 双色推进器流光）；支持极轻 3D 舷窗鼠标视差。
- **极简铭牌 + 迷你控制台**：输入框外框右上沿显示纯英文极简轨道铭牌与 5 颗轨道刻度点，点击铭牌原地展开控制台（背景强度、舷窗玻璃、跃迁、3D 视差、流畅 60 / 静态、一键重置），配置持久化至 `localStorage`。
- **低内存 & 高稳定**：主画布 DPR 封顶 `1.25`、双 bundle 天体缓存 + 切档 `requestIdleCallback` 空闲预热、窄条带/紧凑方框/1× DPR 显存瘦身、130 颗星尘静态层化、WeakSet 避免流式输出期重复布局测量；支持 `prefers-reduced-motion` 热切换、`forced-colors` 自动退让、`0×0` 窗口守卫、`contextlost/restored` 恢复与渲染异常熔断；纯前端零外部依赖，禁用即 100% 无痕还原。

## 安装

要求：DeepSeek Harness (DSH) `0.2.x` 桌面端（`client platform=web`）、Node ≥ 22（仅本地跑自测时需要）。

已在 **DSH 0.2.2-rc.5 / Electron 44.7.0 / Chromium 152 / Node 24.22.1** 实机验证（Windows）。

1. 克隆或下载本仓库到本地目录（建议使用无中文/无空格路径，例如 `D:\Plugins\dsh-voyage-theme`）：
   ```bash
   git clone https://github.com/zhsilent0035/dsh-voyage-theme.git
   ```
2. 在 DSH 中安装插件包：
   ```bash
   plugin_manager install_bundle target=<你的本地插件路径>
   ```
3. **重启 DSH 应用**后生效：桌面端按 `Ctrl+R` 只会重载页面，不会重新加载插件 bundle —— 请从托盘菜单退出应用再重新打开。

卸载：在 DSH 插件管理里禁用或移除 `voyage-theme`，插件会在 `disable()` 里逐个还原它改动过的节点与属性（画布、样式、舞台透明标记、铭牌、控制台），不留残留。

## 安全与隐私

- **零网络**：不发起任何 `fetch` / `XMLHttpRequest` / `WebSocket` / `sendBeacon`，无遥测、无统计。
- **零外部依赖**：没有 npm 依赖，没有 `install`/`postinstall` 脚本，不会在安装时执行任何代码。
- **不读你的内容**：不读取会话正文、不碰 `cookie`、不碰凭据；只写一个 `localStorage` 键（`voyage-theme:config`）保存面板设置。
- **无动态执行**：没有 `eval` / `new Function` / `innerHTML`，所有 DOM 都由 `createElement` + `textContent` 构建。
- **可完整还原**：`prefers-reduced-motion`、`forced-colors`（高对比度）会自动退让；禁用后 100% 回到原生界面。

## 目录结构

```text
dsh-voyage-theme/
├── package.json          # DSH bundle 清单
├── cordis.patch.yml      # Cordis insert 声明（id: voyage-theme）
├── index.js              # Host 侧入口（空实现，纯前端插件）
├── client.js             # 客户端渲染、样式注入、控制台与生命周期
├── icon.svg              # 插件图标
├── screenshots.json      # 插件市场预览图清单
├── assets/
│   ├── deep-space.png    # 深空脉冲星预览截图
│   └── event-horizon.png # 事件视界黑洞预览截图
├── locale/
│   ├── zh.json           # 中文语言包
│   └── en.json           # 英文语言包
└── tools/
    └── selftest-gear.mjs # 纯 Node 自动化自测（无需浏览器，Node >= 22）
```

## 运行时配置与性能遥测

除了直接点击输入舱右上沿的轨道铭牌调出可视化控制台，也可以在开发者工具中调用：

```js
window.__voyageConfig.get();
window.__voyageConfig.set({
  intensity: 1.0,     // 0 ~ 1.5，背景整体强度
  glass: true,        // 舷窗玻璃半透明开关
  warp: true,         // 换档跃迁光尾开关
  parallax: true,     // 3D 舷窗鼠标视差开关
  readout: true,      // 轨道读数铭牌开关
  fps: 60,            // 60（流畅 60）/ 0（静态）
  lightStrength: 1.0, // 浅色晨昏强度倍率
});
window.__voyageConfig.perf(); // { fps, vsyncMs, divisor, quality, p50, p90, longFrames }
window.__voyageConfig.reset();
```

## 自测

需要 Node.js ≥ 22：

```bash
npm test
# 或
node tools/selftest-gear.mjs
```

## License

[MIT](./LICENSE)
