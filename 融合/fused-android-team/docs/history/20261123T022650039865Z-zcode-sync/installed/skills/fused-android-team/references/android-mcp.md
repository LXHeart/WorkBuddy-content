# Mac Android 模拟器与 MCP

## 强制边界

Android GUI 操作通过 MCP，设备限定本地模拟器。不使用用户真机、USB手机或远程云设备；不能因 MCP 故障改走 ADB input、直接 UIAutomator 点击脚本或桌面坐标操作。MCP 内部通过 ADB 驱动模拟器属于允许的实现机制。命令行可用于构建、单元测试、环境诊断和模拟器生命周期，不把命令行启动页面当 GUI 验证。

其他平台按 workflow 的用户确认门推进，本规范不假设 iOS 工具已装好。

## 开始前预检

首次接入核主机是 macOS、芯片架构、SDK/模拟器、适配架构的系统镜像、AVD 与 MCP 配置；复用现有合适组件。未安装时列具体缺口和安装方案，遵守本次用户授权，不擅自安装无关大组件。检查存在不等于连接成功。

需要操作时启动/复用项目指定 AVD。确认 Android 启动完成、AVD 名和 serial，调用当前会话 MCP 发现设备，只选 `platform=android` 的本地模拟器，并交叉核 AVD/serial，不只信某个 type 标签。记录设备实际 ID，后续所有调用显式指定。

发现设备后读取页面元素，按需取图验证当前可操作；启动中/ANR/断连分别处理，不直接测试业务。确认 MCP 工具对当前执行席可见；只有主会话有工具时可移交主理人代执行明确操作并署明，QA仍负责断言和结论；不得假称子席已操作。

本机既有环境示例：AVD `Fused_Android_API_36`、Android16/API36、MCP名称 `mobile-mcp`；这些不是跨机器常量，也不证明新项目兼容性。若发现可用 `~/.local/bin/fused-android-start` 可按本地资料启动，否则用现场 SDK 正式命令。用户个人机器路径不作为安装包运行依赖。

## 操作与证据

先读当前工具 schema。本机 Mobile Next 示例：`mobile_list_available_devices`、`mobile_launch_app`、`mobile_list_elements_on_screen`、`mobile_click_on_screen_at_coordinates`、`mobile_type_keys`、`mobile_swipe_on_screen`、`mobile_press_button`、`mobile_save_screenshot`。宿主前缀和参数以现场为准，不虚构名称或通用工具。

元素树优先定位；点击 ref 后发生导航需重新取元素，坐标依据当前截图。点按与文本注入一律优先元素 ref，坐标随键盘弹起和滚动漂移，截图坐标仅当前画面有效。中文注入用「点输入框唤起键盘→长按→立即取元素→按 ref 点 Paste」配方，粘贴工具栏会自动消散必须即时抓取；误触产生垃圾字符时用全选→粘贴整段覆盖，不清字符逐个退格；BACK 收键盘只按一次，连按会退出应用到桌面。截图用于视觉，业务断言核实际后置状态和同一业务对象。命令“成功”只证明操作回执，不证明业务成功。应用安装优先通过 MCP 的安装工具，记录包名、版本与构建指纹。设备实跑集成测试会用测试入口重写输出目录 APK，测试结束卸载包但文件残留；集成测试实测后再走查必须重建产物并核对构建指纹与派发落档一致才安装，防止把测试构建当正牌包诊断黑屏。

走查实测配方（批 3 AVD 1080×2400 补充）：

- **悬浮 AppBar 条带吞点**：滚动列表顶部若干行滑入悬浮 AppBar 下方条带（约 y≤273）时点击被 AppBar 吸收——坐标点击一律点行下半部；自动化与真机同受影响，记录为滚动安全边距评估项。
- **run-as 包名以构建脚本为准**：`adb shell run-as` 报包名不存在时查 build.gradle `applicationId`，不以目录名/namespace 猜。
- **取证截图直取 PNG**：用 `adb exec-out screencap -p` 直出 PNG；CDN 中转会把截图转 JPEG，纯 zlib PNG 解码通道会失败。
- **release 构建插探针用 debugPrint**：`print` 及动态调用可被 AOT 树摇触发 NoSuchMethodError 静默杀异步闭包；debugPrint 需 `import 'package:flutter/foundation.dart'`；日志用 `adb logcat -s flutter` 读。Gradle 失败后不得 install（会装上旧包误导诊断），先确认构建成功再装。
- **uiautomator dump 可能被资源限制 kill**：改用元素树几何推算+试探点击定位行位，不为取树反复重试。

每用例记录 device/AVD/API/屏幕、APK和后端版本、TC/AC、步骤、方法/Mock、预期/实际、结果和证据路径。截屏日志落项目 `docs/testing/cycles/{cycle}/evidence/`，保护敏感字段；模拟器日志不混入原型画面。

## 环境与协作

按 [并发规范](parallel.md) 可安排多个QA实例，但一个 AVD 单一操作者；不同AVD具备独立设备ID、已核MCP能力和无冲突数据且主机容量足够时，才并行多个Android UI流。本机只验证过单AVD，不默认多设备已就绪。浏览器和共享测试数据同样明确所有权；主理人也必须交接后操作。API和离线读证据可在独立资源下并行。操作后记录所在页面、账号、业务对象、未确认写入和下一操作者。

客户端访问 Mac 本地测试服务时按 emulator 网络机制核地址和监听范围（常见主机别名为 10.0.2.2，不是模拟器内 localhost）；先验证本项目实际连接，不把本机 SDK 安装成功当后端可达。依项目约定选择代理/TLS调试方案，不关闭产品正式安全校验来凑 PASS。

用例需要位置/弱网/权限拒绝/进程恢复时，使用 MCP 实际支持的动作或经过说明的环境准备。缺接口只阻塞相关断言；硬件真实性、厂商后台限制等不能由模拟器充分证明，显式标未验。

写入结果未知时先查询对象，不能重复提交。清理仅本轮测试数据，按业务键和原值恢复；停止前核在途动作和所需服务消费者。相同工具故障无新前提不反复换席重试。
