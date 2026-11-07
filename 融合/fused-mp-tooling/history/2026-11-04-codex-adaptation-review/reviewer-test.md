主会话原样保存 `/root/audit_test` 最终回传；角色 `fused-mp-test-designer`，派发使用 `fork_turns=none`。以下为原文。随后补做的视觉席自验单独记录，不回改本回传。

本席为真实派发的 **fused-mp-test-designer「虑得周」**，已实际读取源稿、安装包、TOML 角色与快照；全程只读。

已核实：

- 安装与 `移植codex` 共 28 个文件逐字一致。
- 104 条本地 Markdown 引用均存在。
- references、templates 和 5 个成员正文，除路径及宿主名称转换外与源稿一致；5 个 TOML 均可解析。
- 三团安装的 handoff-contract 与共用源文件哈希一致；恢复规范包含授权复用、未确认写入先查询、资源持有者和修复计数去重。

确认两项适配问题：

1. **P2：安装清单未按 Codex 产物重新生成。**  
   [package-manifest.json:118](/Users/LXH/.codex/skills/fused-mp-test-team/package-manifest.json:118) 引用不存在的 `test-codex-adapter.md`；[同文件:124](/Users/LXH/.codex/skills/fused-mp-test-team/package-manifest.json:124) 起仍登记 5 个不存在的 `agents/*.md`，实际角色为 `.toml`。按清单逐项检查，另有 **14 个现存产物哈希不符**，配置及生成器哈希也不符。复现方法：以 `install_root` 解析 `files[].path`，检查存在性并计算 SHA-256。影响是清单无法用于准确校验、漂移检测或复建；不表示角色未注册。

2. **P2：入口硬编码了错误的派发参数名。**  
   [SKILL.md:37](/Users/LXH/.codex/skills/fused-mp-test-team/SKILL.md:37) 要求 `subagent_type`；本次真实工具为 `collaboration.spawn_agent`，字段是 `agent_type`。照文档构造请求会不符合当前工具 schema；本席成功接入只能证明主会话使用了正确接口。建议改成现场工具映射，并给出当前准确字段。

仍缺的运行证据：

- 本次只验证了设计席实际接入；其余 4 席及视觉已知差异图、缺图、通道不可用分支尚未实测。
- 原生 `view_image`、CUA 浏览器工具可见，但未验证图片像素回传和浏览器操作。
- `wechatide` 可定位至 `/usr/local/bin/wechatide`；尚未核帮助版本、登录、桌面权限及真实操作。
- 跨会话恢复、共享对象接力、授权复用和升级计数仅完成规范核对，未做运行演练。对应要求见 [runtime.md:47](/Users/LXH/.codex/skills/fused-mp-test-team/references/runtime.md:47)。
- 当前维护工具 [team_package.py:426](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/team_package.py:426) 仅支持 `all/zcode/cc`，尚无 Codex 生成与同步目标；属于维护缺口，不能据此判定业务流程错误。
