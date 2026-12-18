# 文件产物卡片（File Artifact Cards）

[![PI-Desktop](https://img.shields.io/badge/PI--Desktop-%3E%3D0.20.1-blue)](#环境要求)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Plugin ID](https://img.shields.io/badge/ID-local.file--artifact--cards-informational)](#目录结构)

一款适用于 **PI-Desktop** 的渲染扩展插件，在助手回复下方以**双列网格卡片**展示本轮生成、修改或引用的本地文件与文件夹产物，提供一键默认程序打开、定位所在文件夹（并置前高亮选中）、复制完整路径、系统「打开方式」菜单，同时为回复正文中的本地文件链接自动补充前置类型小图标。

---

## 核心特性

### 1. 双列文件产物卡片
- 挂载于 PI-Desktop 原生 `entryExtra` 助手消息插槽，无需修改应用本体。
- 宽屏下采用**双列网格排版**，窄屏自动退化为单列；自动适配浅色与深色主题。
- 卡片结构清晰：
  - **左侧**：按扩展名或目录类型显示彩色图标。
  - **中间**：第一行加粗文件名（悬停查看完整绝对路径）；第二行展示用途说明（优先提取 Markdown 链接说明或上下文，自动合并「本轮新建 / 本轮修改」标记，无说明时回退展示类型与文件大小/所在目录）。
  - **右侧**：分体操作按钮（主按钮直接打开 + 下拉箭头展开更多操作）。

### 2. 多源产物聚合与真实存在性核验
- **正文链接与路径提取**：解析助手回复中的 Markdown 本地文件链接（支持含中文、空格、括号路径、`file:///` URI 以及 `:行号` / `:行号:列号` 锚点后缀）、行内代码路径与裸路径，自动忽略围栏代码块和临时粘贴文本。
- **本轮改动关联**：自动读取同条助手消息下的文件变更栏（`.turn-changes-row`），将本轮新建或修改的文件纳入产物列表并标注状态。
- **本地存在性核验与去重**：经主进程批量执行 `fs.stat` 校验，仅展示真实存在的文件/文件夹，并按规范路径去重（单条消息最多展示 24 张卡片）。

### 3. 10 类文件类型彩色图标

| 类别 | 常见扩展名 | 图标风格 |
|---|---|---|
| 表格文件 | `.xlsx` `.xls` `.csv` `.xlsm` `.xlsb` `.ods` `.tsv` | 绿色表格 |
| 网页文件 | `.html` `.htm` `.mhtml` `.xhtml` | 蓝色地球 |
| 代码 / 配置 | `.json` `.py` `.js` `.ts` `.tsx` `.css` `.sql` `.yaml` `.ps1` `.sh` `.go` `.rs` `.java` `.c` `.cpp` 等 | 紫色代码括号 |
| 文件夹 | 目录 | 琥珀色文件夹 |
| PDF 文档 | `.pdf` | 红色 PDF |
| Word 文档 | `.doc` `.docx` `.rtf` `.odt` | 蓝色文档 |
| 演示文稿 | `.ppt` `.pptx` `.odp` | 橙色幻灯片 |
| 图片文件 | `.png` `.jpg` `.jpeg` `.gif` `.webp` `.svg` `.bmp` `.ico` | 青绿色图片 |
| 压缩包 / 插件包 | `.zip` `.rar` `.7z` `.tar` `.gz` `.piplug` | 灰蓝色压缩包 |
| 其他文档 | `.txt` `.md` 及其他格式 | 默认文档图标 |

### 4. 分体按钮与系统级操作
下拉菜单通过宿主 `pi.ui.openLayer()` 浮层与 Portal 渲染，不会被消息容器裁剪：
- **打开（主按钮）**：调用系统默认关联程序打开文件或目录；Windows 下自动读取并缓存扩展名默认关联应用（如 WPS 表格 / WPS 文字 / Microsoft Edge / 记事本 / 资源管理器），悬停主按钮即可看到即将调用的程序名。
- **打开所在文件夹**：
  - **Windows**：调用 Win32 原生 Unicode API（`SHOpenFolderAndSelectItems`）精准打开父目录并高亮选中目标文件或子文件夹（完整兼容空格、逗号、括号与繁简体中文路径），随后自动将对应资源管理器窗口置前激活，解决后台窗口被遮挡的问题。
  - **macOS**：`open -R <路径>` 在 Finder 中显示并选中。
  - **Linux**：使用 `xdg-open` 打开所在目录。
- **复制完整路径**：将本地完整路径写入系统剪贴板并弹出提示。
- **用系统方式打开**：Windows 下直接调用 `rundll32.exe shell32.dll,OpenAs_RunDLL` 唤起系统「打开方式」弹窗（目录则直接打开）。

### 5. 正文链接前置小图标
- 通过防抖 `MutationObserver` 为助手消息正文中的本地文件链接自动标记类型属性，并使用非侵入式 CSS `::before` 绘制对应彩色小图标。
- 不修改 React 子节点结构，禁用或卸载插件时自动清理样式与标记。

---

## 环境要求

- **PI-Desktop**：`>= 0.20.1`（已在 Windows 10/11 + PI-Desktop `0.24.0` 上完成实测验证）
- **操作系统**：重点针对 Windows 优化；macOS / Linux 提供基础打开与目录定位适配

---

## 安装方式

### 方式一：安装 `.piplug` 插件包（推荐）

1. 前往本仓库的 **[Releases](https://github.com/sfw3367/pi-file-artifact-cards/releases)** 页面（或直接获取仓库中的 [`dist/local.file-artifact-cards-1.0.0.piplug`](./dist/local.file-artifact-cards-1.0.0.piplug)）下载最新的 `.piplug` 文件。
2. 打开 PI-Desktop，进入左侧边栏的 **「插件市场」**。
   > 若左侧边栏未显示「插件市场」，请前往 **设置 → 外观 → 侧边栏模块**，开启 **「插件市场」** 开关。
3. 点击 **「安装插件包」**，选择下载好的 `local.file-artifact-cards-1.0.0.piplug` 并确认权限。
4. 确保插件处于 **已启用** 状态（若此前已安装旧版本，直接导入新包覆盖后重载插件或重启一次 PI-Desktop 即可生效）。

### 方式二：从源码加载本地插件（开发调试）

1. 克隆本仓库到本地：
   ```bash
   git clone https://github.com/sfw3367/pi-file-artifact-cards.git
   ```
2. 在 PI-Desktop 的 **「插件市场」** 中点击 **「加载本地插件」**，选择仓库根目录（包含 `manifest.json` 的目录）。

---

## 快速体验

启用插件后，在任意本地工作区会话中向助手发送类似下面的一句话，即可一次体验多种图标、双列卡片排版、正文链接前置小图标和分体按钮菜单：

> 在当前工作区新建一个 `demo_artifacts` 文件夹，并在里面生成 `月度汇总.xlsx`、`数据看板.html`、`config.json` 和 `说明.txt`，然后用 Markdown 本地文件链接列出这 4 个文件和文件夹。

---

## 权限与安全说明

本插件仅申请以下三项权限（见 [`manifest.json`](./manifest.json)）：

| 权限 | 用途说明 |
|---|---|
| `renderer.extension` | 挂载 `entryExtra` 助手消息插槽、渲染双列产物卡片与正文链接前置小图标（渲染扩展与主窗口共享上下文，属于高信任权限，请从可信来源安装）。 |
| `fs.read`（`workspace: **`, 只读） | 仅用于核验助手回复中提到的本地路径是否存在、区分文件/目录及读取文件大小，不修改或删除任何用户文件。 |
| `clipboard.write` | 仅在你主动点击「复制完整路径」时将路径写入系统剪贴板。 |

- **无网络权限**：不请求 `net.fetch`，不上传任何路径、文件名或对话内容。
- **按需触发**：打开文件、打开所在文件夹、复制路径、系统打开方式均仅在你明确点击按钮或菜单项时执行。

---

## 目录结构

```text
pi-file-artifact-cards/
├── manifest.json                                # 插件清单（ID、权限、入口与渲染调用白名单）
├── main.js                                      # 插件主进程逻辑（路径解析、元信息核验、系统文件操作）
├── renderer/
│   └── index.mjs                                # 渲染进程扩展（双列卡片 UI、浮层菜单、正文小图标）
├── dist/
│   └── local.file-artifact-cards-1.0.0.piplug   # 预打包的 PI-Desktop 可直接安装包
├── README.md                                    # 中文使用说明文档
├── CHANGELOG.md                                 # 更新日志
└── LICENSE                                      # MIT 开源许可证
```

---

## 开发、校验与打包

### 语法检查
```bash
node --check main.js
node --check renderer/index.mjs
```

### 官方校验与打包
> 注意：PI-Desktop 安装器要求 `.piplug` 为无压缩归档格式，请勿使用普通 zip 工具手动压缩打包，应通过 PI-Desktop 内置工具链完成：
- **校验**：调用 `PluginCheck` 检查插件目录（提示 `renderer.extension` 高权限与 `contributes.empty` 为纯渲染扩展插件的常规提醒，非错误）。
- **打包**：调用 `PluginPack` 生成可直接安装的 `dist/local.file-artifact-cards-<version>.piplug`。

---

## 常见问题

**Q：在「设置」里找不到「插件」菜单怎么办？**  
A：PI-Desktop 的插件管理位于左侧主导航栏的 **「插件市场」**，不在「设置」弹窗中。如果左侧栏没有看到，请进入 **设置 → 外观 → 侧边栏模块** 打开 **「插件市场」** 开关。

**Q：为什么某条回复里的文件路径没有显示卡片？**  
A：插件会对提取到的路径执行本地 `fs.stat` 核验，只有磁盘上真实存在的文件或文件夹才会生成卡片；同时围栏代码块（```` ``` ````）中的示例路径默认不会触发卡片，以避免误报。

**Q：更新插件后没有立刻生效？**  
A：请在 **插件市场** 中点击 **重载插件**（或先关闭再重新开启插件开关），若涉及渲染脚本缓存，完全退出并重启一次 PI-Desktop 即可。

---

## 许可证

本项目基于 [MIT License](./LICENSE) 开源。
