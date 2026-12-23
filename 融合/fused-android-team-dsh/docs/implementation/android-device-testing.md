# DSH 本机 Android 与真机测试（0.5.0）

本实现复用本机 Android SDK 和 Mobile MCP，通过 DSH 当前 Session 的官方 shell 服务调用固定桥接程序。设备能力实际由本插件提供，不要求主控能调用任意 bash，也不依赖 Codex 会话的 MCP 工具。当前实测平台为 macOS arm64；不声称 Windows 已验证。

## 自动执行顺序

1. `android_device(operation="environment")` 发现 SDK、ADB、AVD、USB/Wi-Fi serial、offline/unauthorized 状态及 MCP 启动器。默认查 `ANDROID_HOME`、`ANDROID_SDK_ROOT`、用户 SDK 目录；MCP 查 Host 环境 `ANDROID_TEAM_MCP_COMMAND` 或 `~/.local/bin/fused-android-mcp`。本机已复用 ZCode 安装，无新增大型下载。
2. 模拟器：选择返回的 AVD，`start` 后 `info` 核启动完成、API、构建指纹。已有同名模拟器复用；端口占用拒绝。启动默认 5554，可选未占用偶数端口。
3. 真机：用户打开 USB 调试并连接，手机弹窗必须由用户授权。授权后 agent 自行继续。已配对无线手机可 `connect(address="IPv4:port")`；未配对须先完成系统配对，不能假装已连接。多个设备时明确选择，不自动替换成别的手机。
4. 用 `claim(device="精确ADB序列号", packageName="待测应用包名")` 取得独占。ADB 和 MCP 双重核验，允许经过 ADB 实测的 AVD 名映射到 MCP ID；多个实例共用 AVD 名则拒绝模糊映射。每个 GUI 操作重核设备指纹。
5. `android_tests` 发现检查：Flutter `analyze/test/build-debug/device-test`，Gradle `gradle-test/gradle-lint/gradle-build-debug`。`android_test` 默认约 1 秒返回，长任务仍在后台；以 `android_wait` 或 `android_test_result` 查询终态。`device-test` 必须明确已 claim 的 device 与 `integration_test` 路径，并与 GUI 共用设备锁。普通工程检查不是固定候选对照的隔离证明。
6. 构建成功后，用 `android_device(operation="tools",tool="mobile_install_app")` 读真实 schema，再 `android_mobile(device,tool,arguments)` 安装当前 APK。路径必须在项目内；Host 用 aapt2 验证应用包名，记录版本和 APK SHA-256。构建失败不能安装目录里的旧包。
7. 用同样方式启动 App、读元素、点击、输入、滑动、按键、截图。GUI 走 Mobile MCP；桥每次建立独立连接，**不接受跨连接 ref**，用当前元素树的坐标，并在导航后重取元素。截图缩放不等于设备坐标，按返回比例换算。系统弹窗/键盘等按实际画面处理。
8. `mobile_take_screenshot` 图片保存为 Host 管理的工件，返回路径用 `read_image` 打开；文本完整结果用 `android_device_result(id,offset,limit)`。图片原始像素不做内容脱敏，按敏感测试数据管理。日志改用**待测应用 PID 的有限 logcat 快照**，不持续监听；省略 filter/saveTo。没有日志不是没有错误。
9. 逐 TC/AC 核对真实后置状态。记录 serial、API/指纹、APK 版本/哈希、步骤、预期/实际、证据运行 ID。安装/点击成功和截图本身不能代替业务验收。
10. 测试结束先终止本次测试应用、按约定恢复测试数据，再 `release(device,handoff)` 记录页面和未决写入。租约跨会话持久保存；不因超时、换模型或重启抢占。

## 多 Agent 和证据

主控、工程和 QA 可操作设备；审查仅能读分配证据。QA 子任务必须登记 `resources:["device:serial"]`，同时主控须先 release 后交接。主控通过 `testRunIds` 或 `evidenceAttempts` 明确授权读取对应设备证据和图片。一个 serial 同时只允许一个操作者；Flutter 集成测试也持有同一 GUI 操作锁。

租约在用户级 `~/.dsh/android-device-leases`，因此不同项目、不同 DSH 进程也不能同时 claim 同一 serial。未知写操作保持隔离；不盲目重提表单。只读操作失败不会被当作未决应用写入；历史只读失败可由原操作者用 `recover-read` 记录并释放只读占用。任意写操作的 unknown 不支持该入口。

安装、启动和终止限 claim 的测试包。未开放卸载、清数据、任意 ADB shell、云设备申请。系统控件交互仍要依据当前屏幕与用户授权。宿主文件/沙箱策略拒绝时如实报告，不能走进程后门绕过。

## 长测试与历史故障

`android_test_control(id,operation="inspect")` 查看本工具持有的原生任务；`cancel` 仅取消这个任务。历史 unknown 可自动读取本机匹配项目 cwd 的进程快照，不再让用户跑 ps/pkill。进程快照不是全树停止证明，不能自动清除历史 unknown 账本。`cancel` 后必须读实际结果；未知停止、没有完成标记或输出不完整均不能 PASS。

本轮不改原业务项目的 `fb2d3ba0-…` 记录。它没有可信的停止凭据，重启也不能证明已停止。新后台执行解决单次工具期限约 60 秒打断长测试的问题；不把这一改动谎称历史记录已经修复。

## 当前验证边界

独立临时 APK 已在 API 36 本机模拟器上经 DSH CLI 和 Desktop 的原生 shell 完成安装 → 启动 → 取元素 → 点击 → 验证状态文字 → 截图 → 日志 → 终止 → 交接。实际手机未连接，真机路径只做状态、路由、权限和互斥回归；需要连接手机后再跑同一流程才能给实机验收结论。Flutter device-test 的绑定/互斥做了机制测试，本轮未运行用户业务应用的完整集成测试。
