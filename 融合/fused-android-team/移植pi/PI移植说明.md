# pi 移植与安装

对位文档:[ZCode移植说明](../移植zcode/ZCode移植说明.md)(ZCode 侧的安装与同步机制;pi 侧布局与宿主机制不同,本文按 pi 宿主实况撰写)。

## 当前安装(2026-11-25)

版本 `2026-11-25-pi-host-v1`,安装根 `/Users/LXH/.pi/agent`。宿主 `/opt/homebrew/bin/pi` 实测版本 1.6.0,子代理扩展 pi-subagents 0.90.0(取自 `~/.pi/agent/npm/node_modules/pi-subagents/package.json`)。37 个运行文件(1 个 SKILL＋12 个 references＋12 个 templates＋12 个成员)与 1 份 installed 形态安装清单写入生效目录;本目录为安装树逐字快照(38 文件,`diff -r` 与逐文件 `cmp` 校验一致)。24 项工具测试通过,四宿主清单 version 与 `tooling/build_package.py` 源哈希机械核对一致。安装前冲突扫描五项全部无命中,既有 `~/.pi/agent/agents/task-implementer.md` 未触碰(与备份逐字节比对一致);安装前整树备份在 `~/.pi/agent/backups/fused-android-team-20261124T194441Z/`。

## 安装位置与入口

- 主理人技能:`~/.pi/agent/skills/fused-android-team/`(整目录:SKILL.md、references、templates、package-manifest.json,实体目录非 symlink)。
- 专业成员:`~/.pi/agent/agents/fused-android-*.md`,共 12 个;frontmatter 仅 name/description(机械复核逐文件解析确认,不含 model/thinking 等任何其他字段)。
- 安装清单:技能目录内 `package-manifest.json`,status=installed、37 个相对 install_root 的文件键逐文件 SHA-256、清单自身不入 files;`runtime_verified` 恒 false,冒烟与真实派发结果不写入清单。
- 本目录 agents/ 与 skills/ 为实际生效文件的逐字快照。

pi 与 pi-subagents 在新进程启动时自动发现,无需注册或 /reload;安装后新建 pi 会话,明确要求"使用 fused-android-team 安卓应用专家团"即可。已打开的会话不能作为安装后注册结果的证据。

## 模型与工具边界

- **成员不写 model/thinking 等模型字段**(用户拍板,与 codex/claude 先例一致):模型走 pi 宿主默认(settings.json 的 defaultModel)或 `subagents.defaultModel` / `subagents.agentOverrides.<成员名>.model`。
- **pi-model-tiers 扩展不接管本团成员**:该扩展只管理 task-implementer 一个文件;后续调模型经 agentOverrides 或直接编辑成员文件,不指望 /tiers 顺带同步。
- 工具沿宿主默认集,不猜 MCP 工具:pi 前台子代理不加载环境扩展、吃不到 MCP 工具(pi-usage §8,设计如此)。Android 模拟器操作由主理人代为执行并在结果中署明,或实测确认可用通道后另行约定。
- 权限按 pi-permission-system 门禁:bash 与外部目录默认 ask,弹窗由用户应答;确需放行时在 config.json 增白名单,新增条目须同时写原命令与 rtk 改写前缀两份。
- 项目 `.pi/agents` 同名会遮蔽用户级定义;项目信任被拒时项目级 agents/技能/设置全部失效,派发前确认运行目录无同名遮蔽。

## 技能扫描实况(2026-11-25 实测)

pi 1.6.0 实际同时扫描 `~/.pi/agent/skills` 与 `~/.agents/skills`(空目录新进程实测列出 12 个技能,其中 fullstack-e2e、miniprogram-code-review、requirements-workshop 仅存在于 `~/.agents/skills` 且被列出);pi-usage.md §4/§8"不扫 ~/.agents/skills"的说法对本版本已过时。本团技能目录安装为 `~/.pi/agent/skills` 下的实体目录,规避与 `~/.agents/skills` 的同名歧义;冲突扫描时 `~/.agents/skills` 无 fused 条目。

## 冒烟结果与未验项

- **2026-11-25 两项冒烟均通过。**13 席复述冒烟(空目录新进程,`--no-tools --no-extensions --no-context-files --no-session`,`SKILL.md`+`roles.md` 经 `--append-system-prompt` 喂入):输出恰 13 行,13/13 席 ID 与花名逐项核对全对,`--no-session` 核验无会话落盘。技能发现冒烟(空目录新进程,禁用 `--no-tools`/`--no-extensions`):技能清单命中 `fused-android-team`(列于 `~/.pi/agent/skills` 组),且仅存在于 `~/.agents/skills` 的 fullstack-e2e、miniprogram-code-review、requirements-workshop 三项同时出现——pi 1.6.0 双目录扫描断言经独立复跑再证实。
- 判定过程如实记录:编排工作流冒烟门禁共跑 3 回合,第 1 回合网关未启(ECONNREFUSED 43112),第 2、3 回合输出 13 席全对,但门禁按"输出逐字包含关键字"判定且关键字被设计成整段说明文字,永不可能命中,故误报未通过;主会话同日按逐席锚点核对第 2、3 回合存档输出并重跑两项冒烟,确认功能通过。pi-switch 网关由安装编排按方案 `pi-switch proxy start --daemon` 启动,按方案约定结束后保持运行。
- 尚未验证:真实派发链路(subagents_enable 授权→全量 subagent 工具→按名派发 fused-android-* 成员)、成员回传与并行多实例、子席 MCP 可见性(静态结论见上文,未实测)、agentOverrides 调模型实效。因此 `runtime_verified` 保持 false。
- 静态文件检查通过不代表需求、原型、开发或业务验收已经通过。

## 后续同步

pi 侧暂无 install_zcode.py 等价自动管线;改动走「源稿/tooling→`build_package.py --build` 重生成适配包→按本说明手工同步 `~/.pi/agent` 并逐字刷新本快照→更新清单哈希」的顺序,改动后新开 pi 会话生效。ZCode 侧仍装 `2026-11-23-overall-review-v1`,与本版本(2026-11-25-pi-host-v1)存在版本差;ZCode 重同步须用户授权后按 WORKING-CONTEXT 维护流程与 install_zcode.py 管线另行执行,本档案安装时未做 ZCode 侧重同步。
