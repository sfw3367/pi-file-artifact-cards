# 更新日志

本文件记录 **文件产物卡片（`local.file-artifact-cards`）** 的主要版本变更。

## v1.0.0（2026-12-18）

### 新增功能
- 在 PI-Desktop 助手回复下方通过 `entryExtra` 插槽渲染**双列文件产物卡片**（窄屏自动切换为单列，自适应浅色/暗色主题）。
- 支持多源本地产物识别：自动聚合助手回复中的 Markdown 本地文件链接、行内路径及同条消息中的文件变更栏（`.turn-changes-row`），经本地 `fs.stat` 核验真实存在并去重。
- 内置 10 类彩色图标（表格、网页、代码/配置、文件夹、PDF、Word、PPT、图片、压缩包及通用文档），并自动识别展示 Windows 扩展名默认关联应用名。
- 提供分体按钮交互：主按钮一键调用默认程序打开，下拉浮层菜单（基于宿主 `pi.ui.openLayer()`）支持「打开所在文件夹」「复制完整路径」「用系统方式打开」。
- 支持为回复正文中的本地文件链接自动添加非侵入式前置类型小图标，卸载时完整清理 DOM 标记与样式。

### Windows 平台稳定性修复
- **打开所在文件夹**：改用 Win32 原生 Unicode API `SHOpenFolderAndSelectItems` 配合前台窗口置前激活（`ForceForeground`），完整兼容含空格、逗号、括号与繁简体中文路径，彻底解决资源管理器藏在后台或无法选中的问题。
- **后台辅助进程执行**：修复 Windows PowerShell 5.1 在 `detached: true` 下静默退出的问题，统一采用 `-EncodedCommand` 与 `-InputFormat None` 安全调用。
- **系统打开方式**：改为直调 `rundll32.exe shell32.dll,OpenAs_RunDLL`（`windowsVerbatimArguments: true`），避免含空格路径被截断。
