# Android 主控面板被压缩裁切

日期：2026-11-29。面板包升级至 0.2.1，Host bundle 保持 0.2.0。

## 实际复现

用户在 Android 主控新会话看到输入框上方的空白细条。使用 DSH Desktop 的 DevTools 检查 DOM，`.amp` 高度为 15.9765625px，而其 summary 高度为 48.5px，文字处于卡片裁剪范围外。AX 树中仍然存在标题和按钮，因此 AX 存在不能作为可见性通过依据。

DSH slot wrapper 使用 `display:contents`，面板直接成为 composerStack 的纵向 flex item。HeroShell 使用百分比高度；面板默认允许收缩且设置 overflow:hidden，导致被压缩。原独立 block 预览和 jsdom 都没有覆盖该布局。

## 修复

- 卡片使用 `flex:none`，按宿主 dock 的宽度和左右间距居中。
- 标题栏显式行高并允许窄窗口换行。
- 正文滚动上限遵循宿主 composer 的 336px 上限及视口高度，底部保存按钮仍在正文之外。
- 预览加入嵌套 flex、百分比 HeroShell 和 display:contents；支持旧 client 对照与已有会话布局。

## 本轮验证

- 实际 DSH 修复前计算样式已核验：card 15.9765625px / summary 48.5px。
- 浏览器宿主布局复现：旧 client card 16.0625px / summary 48.5px；修复后 card 52px / summary 50px。
- 浏览器展开、收起、目录同步及临时项目保存通过；已有会话布局、窄窗口及明暗主题检查完成，控制台无 error/warn。
- Node v24.14.1 React + jsdom：3/3 通过。
- DSH Desktop Electron 内置 Node v24.21.0 React + jsdom：3/3 通过。
- client.js 和 preview.mjs 语法检查通过。

只修改面板代码、预览工具、面板包版本和说明。没有保存业务项目模型配置，没有发送模型任务。临时预览服务与测试页面已关闭。

实际 Desktop 刷新后的截图捕获遭遇 ScreenCaptureKit -3812 错误，未完成修复后活体视觉确认；不能把浏览器复现结果表述为 Desktop 最终验收通过。完全退出并重开 DSH 后加载链接目录中的新 client。

本轮修改前备份：`/var/folders/w7/xt5grzzn099dr8bk18wvfgh80000gp/T/android-panel-layout-before-hwappaw0`。
