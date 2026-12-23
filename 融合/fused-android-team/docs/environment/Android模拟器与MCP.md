# 本机 Android 模拟器与 MCP 历史环境记录

安装与验证日期：2026-11-21，Asia/Shanghai。以下设备、AVD 与 MCP 安装数据仅描述当时事实，不是当前操作授权或可执行流程。自 2026-12-16 起，当前规则为：只在用户明确授权时通过 MCP 操作已连接的真实 Android 设备；禁止启动或使用本机模拟器/AVD及远程云设备。历史记录保留，不追溯改写。

## 历史约定（2026-11-21 时点）

- 当时的 Android 测试计划使用 Mac 本机 Android 模拟器，不使用用户真机或云端真机；该约定已被当前规则取代。
- 历史预检要求核本机安装、指定 AVD、运行状态与 MCP 可用性；这些检查步骤不再适用于当前真实设备测试。
- 编译、单元测试与服务诊断仍可使用命令行，但当前 GUI 点击、输入、滑动、返回与截图只允许通过 MCP 操作已授权的真实设备。
- 同一设备同一时刻只有一个操作负责人。客户端、后端与后台业务测试需要具体项目和测试环境，安装自验不代表业务验收通过。
- Android 完成并得到用户明确确认后，才推进 iOS 等平台的实现和测试；当时没有安装或启动 iOS 测试环境。

## 安装清单

| 项目 | 当前配置 |
|---|---|
| 主机 | Apple Silicon / arm64，macOS 27.2.1，16 GiB 内存 |
| Android SDK | `~/Library/Android/sdk`，复用既有安装 |
| Android Emulator | 37.3.10，使用 macOS Hypervisor.Framework 硬件加速 |
| 系统镜像 | Android 16 / API 36，Google APIs ARM64，revision 7 |
| AVD | `Fused_Android_API_36`，Pixel 7 配置，1080 × 2400 |
| 资源 | 2 个虚拟 CPU、2048 MiB 内存、6 GiB 数据分区上限；不使用主机摄像头 |
| ADB 标识 | 本启动脚本固定使用 `emulator-5554`；端口已被其他实例占用时拒绝启动 |
| MCP 设备标识 | 本次实际发现为 `Fused_Android_API_36`；操作前仍从 MCP 发现结果取值 |
| Mobile MCP | `@mobilenext/mobile-mcp@1.0.18`，本地固定版本及 package-lock |
| Mobile CLI | 随依赖安装，实测版本 1.0.24 |
| Node.js | 使用现有 `~/.nvm/versions/node/v22.22.3/bin/node` |

只补齐官方模拟器和系统镜像，没有额外安装 Android Studio IDE。SDK 原有 build-tools、platform-tools、平台、NDK 等组件保留。

MCP 安装目录：`~/.local/share/fused-android/mobile-mcp/`。

## 启动与接入

启动模拟器：

```sh
~/.local/bin/fused-android-start
```

脚本检测同名模拟器是否已经运行，不重复创建实例；发现端口冲突时报告并停止。首次启动可能较慢，应等系统就绪后再测试。日常关闭可以直接关闭模拟器窗口。

统一 MCP 启动入口：

```text
~/.local/bin/fused-android-mcp
```

该入口显式设置 SDK 和 Node 路径，使用本地 stdio 通信，无需每次 npx 下载。关闭 Mobile MCP 使用统计；不改变宿主模型或权限配置。它是标准 Mobile MCP 服务，工具本身支持多类设备；“只操作本地模拟器”是本项目的执行约束，不宣称已经实现设备权限沙箱。

| 宿主 | 已新增配置 | 本轮验证程度 |
|---|---|---|
| Codex | `~/.codex/config.toml` 的 `mcp_servers.mobile-mcp` | `codex mcp get mobile-mcp` 已识别为 enabled；当前聊天工具列表未重新加载 |
| Claude Code | `~/.claude.json` 的用户级 `mcpServers.mobile-mcp` | `claude mcp get mobile-mcp` 返回 Connected |
| ZCode | `~/.zcode/cli/config.json` 的 `mcp.servers.mobile-mcp` | 已按本机既有 MCP 配置结构添加；应用内新会话加载尚未实测 |

三处配置都引用同一启动入口。原有 MCP 配置已按解析后的结构核对保留；没有重启正在使用的客户端。后续会话应先确认工具已加载，未出现时通过对应宿主的重新连接或重新启动入口加载，再核验实际工具列表。

本次用独立 stdio MCP 客户端执行了 initialize、tools/list 和 tools/call，确实通过 MCP 操作模拟器；这与三种宿主都已完成新会话业务试跑是不同的验证范围。

## 开始任务前的最小检查

1. 确认 SDK 的 `emulator/emulator`、`platform-tools/adb`、指定 AVD 和 MCP 启动入口存在。
2. 通过启动脚本启动或复用指定模拟器，等待 Android 启动完成。必要时以 `adb -s emulator-5554 shell getprop sys.boot_completed` 检查，应为 `1`。
3. 当前宿主调用 `mobile_list_available_devices`，只选择本地 Android 模拟器；不要选择物理设备或远程设备。记录本次返回的设备 ID。
4. 调用 `mobile_list_elements_on_screen`，确认不是开机动画、错误弹窗或过期页面；按需截图核验。只有“列出了设备”不足以证明可执行测试。
5. 记录操作负责人、应用包名、构建版本与环境，再进入项目测试。界面变化后重新读取元素，不复用旧页面的 ref。

## 运行自验与证据

本次使用系统设置应用，没有业务应用，也没有进行真实支付、消息投递或第三方账户登录。

- 模拟器启动、硬件加速及 Android 启动完成状态已核验。
- MCP 握手成功，返回 35 个工具定义。
- MCP 发现本地 Android 16 模拟器。
- 通过 MCP 启动设置应用、读取元素、点击搜索、输入 `display`，读取结果确认输入值与搜索结果。
- 通过 MCP 保存截图，已实际打开图片目视确认。
- 通过 MCP 进入 Display & touch 并向上滑动，前后元素位置及可见内容变化已核对。
- 通过 MCP 按 BACK，重新读取页面确认返回搜索结果；最后通过 HOME 返回桌面。
- 所有界面操作均针对 `Fused_Android_API_36`，未操作真机。

证据目录：[2026-11-21](evidence/2026-11-21/)。

- [MCP 请求及响应记录](evidence/2026-11-21/mcp-transcript.jsonl)
- [实际工具定义](evidence/2026-11-21/mcp-tools.json)
- [搜索输入与结果截图](evidence/2026-11-21/mcp-settings-search.png)
- [MCP 服务日志](evidence/2026-11-21/mcp-server.stderr.log)

首次冷启动时出现过一次 `System UI isn't responding`，通过 MCP 点击 Wait 后系统完成启动，后续搜索、导航和滑动成功；保留原始记录，不据此宣称长期稳定性已验证。既有 SDK 命令行工具会提示 XML 版本较旧，但本次下载、安装和 AVD 创建均正常完成。若后续包管理受影响，再单独更新命令行工具。

尚未验证：实际业务 APK 安装与业务闭环、多 API 版本兼容、长时间稳定性、模拟器联网及后端访问、其他平台和硬件真实性。未验证项不影响已完成的本机 MCP 基础操作结论，但不能被当成项目测试通过。

## 维护与恢复

- 模拟器日志：`~/.local/share/fused-android/emulator.log`。
- 本次 MCP 探测脚本：`~/.local/share/fused-android/mcp-probe.py`。
- 配置修改前备份：`~/.local/share/fused-android/backups/20261121-085052/`，文件权限 0600；备份可能包含原配置敏感信息，不复制进仓库。
- 若移除 MCP，只移除三个宿主中新增的 `mobile-mcp` 配置。不要整份覆盖后续已有变化的用户配置。
- Node 升级并删除上述固定版本时，需要同步更新 `fused-android-mcp` 中的 Node 路径，再验证握手和操作。
- 一个 API 36 AVD 是初始测试环境；将来按具体项目最低系统版本和兼容范围添加其他 AVD，不默认为已覆盖所有 Android 版本。

上游说明：[Mobile Next MCP](https://github.com/mobile-next/mobile-mcp)、[Android Emulator](https://developer.android.com/studio/run/emulator)。
