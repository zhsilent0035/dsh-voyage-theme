# 远航 Voyage — DeepSeek Harness 太空主题插件

> **推理强度 = 离地距离**。档位越低越近地（蓝青瑞利散射地平线、明亮星群），越高越驶向深空与引力奇点（日蚀日冕 → 量子脉冲星双极喷流 → 卡冈图雅黑洞）。<img width="1334" height="741" alt="image" src="https://github.com/user-attachments/assets/6b3fba4d-5160-4c4a-b3be-88faff7dae09" />
<img width="1268" height="701" alt="image" src="https://github.com/user-attachments/assets/a31f362d-a43e-435c-85fa-d381ba2c367e" />



## 视觉与特性（v1.4.3）

- **五档太空天体叙事**：随推理强度自动切换深空色温、双色科幻光谱（`--voyage-accent` + `--voyage-accent-2`）与专属天体奇观：
  | 锚点 | 铭牌显示 | 深色光谱 | 标志天体与视觉特征 |
  |---|---|---|---|
  | `leo` 近地轨道 | `LOW EARTH ORBIT` | `#38BDF8 → #00F0FF` | 底部三阶瑞利散射地球弧光带（冰白晨线 + 电离青蓝 + 深海柔雾） |
  | `moon` 月球轨道 | `LUNAR ORBIT` | `#A5F3FC → #60A5FA` | 左下冷银弯月边缘弧线 + 低速视差星群 |
  | `sun` 太阳轨道 | `SOLAR ORBIT` | `#FBBF24 → #FB7185` | 右上日蚀日冕 + 11 点方向钻石环 + 磁环日珥弧 + 1px 水平镜头眩光 |
  | `deep` 深空 | `DEEP SPACE` | `#A78BFA → #22D3EE` | 右上量子脉冲星 + 紫青磁层柔光环 + 双极锥形相对论喷流 + 径向透视星轨 |
  | `horizon` 事件视界 | `EVENT HORIZON` | `#FF9E3D → #F43F5E` | 右上 `-22°` 卡冈图雅黑洞（实色奇点 + 引力光拱 + 三层多普勒吸积盘 + 开普勒流粒） |
- **底层画布 + 舰桥通透玻璃**：画布位于 `z-index: 0`（内容之下），绝不污染图片与正文色彩；侧边栏采用单层通透深空玻璃与双色能量光丝分隔线，输入框聚焦呼吸光晕，弹层/菜单高不透明度兜底。
- **动态生命力**：换档触发 650ms 径向跃迁光尾与 350ms 天体浮现淡入；AI 生成中触发 `1.85×` 引擎推进加速与光柱信号脉冲；支持极轻 3D 舷窗鼠标视差。
- **极简铭牌 + 迷你控制台**：输入框外框右上沿显示纯英文极简轨道铭牌与 5 颗轨道刻度点，点击铭牌原地展开控制台（背景强度、舷窗玻璃、跃迁、3D 视差、30/15/静态帧率、一键重置），配置持久化至 `localStorage`。
- **低内存 & 高稳定**：主画布 DPR 封顶 `1.25`、单槽位离屏天体缓存（切档主动释放 GPU 显存）、9 合 1 星点纹理图集；支持 `prefers-reduced-motion` 热切换、`forced-colors` 自动退让、`0×0` 窗口守卫、`contextlost/restored` 恢复与渲染异常熔断；纯前端零外部依赖，禁用即 100% 无痕还原。

## 安装

要求：DeepSeek Harness (DSH) `0.2.x` 桌面端（`client platform=web`）、Node ≥ 22（仅本地跑自测时需要）。

已在 **DSH 0.2.2-rc.5 / Electron 44.7.0 / Chromium 152 / Node 24.22.1** 实机验证（Windows），自测 136 条断言。

1. 克隆或下载本仓库到本地目录（建议使用无中文/无空格路径，例如 `D:\Plugins\voyage-theme`）。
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
voyage-theme/
├── package.json          # DSH bundle 清单
├── cordis.patch.yml      # Cordis insert 声明（id: voyage-theme）
├── index.js              # Host 侧入口（空实现，纯前端插件）
├── client.js             # 客户端渲染、样式注入、控制台与生命周期
├── icon.svg              # 插件图标
├── locale/
│   ├── zh.json           # 中文语言包
│   └── en.json           # 英文语言包
└── tools/
    └── selftest-gear.mjs # 纯 Node 自动化自测（无需浏览器，Node >= 22）
```

## 运行时配置

除了直接点击输入舱右上沿的轨道铭牌调出可视化控制台，也可以在开发者工具中调用：

```js
window.__voyageConfig.get();
window.__voyageConfig.set({
  intensity: 1.0,     // 0 ~ 1.5，背景整体强度
  glass: true,        // 舷窗玻璃半透明开关
  warp: true,         // 换档跃迁光尾开关
  parallax: true,     // 3D 舷窗鼠标视差开关
  readout: true,      // 轨道读数铭牌开关
  fps: 30,            // 30 / 15 / 0（静态）
  lightStrength: 1.0, // 浅色晨昏强度倍率
});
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
