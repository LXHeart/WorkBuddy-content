# ZCode 移植与安装

2026-11-21已安装版本 `2026-11-21-zcode-model-v1`（当日起两步安装：`2026-11-21-parallel-v2` 全量安装，同日按 fused-team-console 类比表为 12 席写入模型/思考档配置）。此前只有仓库内的适配包，未写入ZCode生效目录，因此此前新开会话找不到技能。

## 安装位置与入口

- 主理人技能：`~/.zcode/skills/fused-android-team/SKILL.md`。
- 专业成员：`~/.zcode/agents/fused-android-*.md`，共12个。
- 配套资料：技能目录内的references与templates，包含同角色多实例并发规范。
- 安装清单：技能目录内的`package-manifest.json`，含源/产物SHA-256、安装根和时间。
- 本目录skills与agents为实际生效文件的逐字快照，包含安装清单。

安装后新建ZCode会话，输入 `/fused-android-team`；也可明确要求“使用 fused-android-team 安卓应用专家团”。若仍未显示，重启ZCode后再新建会话。此前已打开的会话不能作为安装后注册结果的证据。

## 机制映射

主理人通过skill在主会话编排，12个专业角色通过宿主Agent工具派发并回传；同一角色可以创建多个实例，实例任务、文件责任与资源分别登记。成员提示词携带name/description/tools与逐席`zcode_frontmatter`（model/thoughtLevel，2026-11-21起按小程序团类比表配置并随安装写入，后续经 fused-team-console 协议变更）；账号不写入、不从参考团复制。

skills与agents保留共同安装根下的相对目录结构，成员可读取技能内规范。安装不依赖另外三个小程序专家团。Android模拟器/MCP的既有安装与本次专家团安装分别记录，详见 [环境说明](../docs/environment/Android模拟器与MCP.md)。

## 本次验证与边界

35个运行文件（23个技能/规则/模板文件＋12个成员）及1份安装清单已写入，快照与实际文件一致；其他100个既有ZCode技能/成员文件哈希未变。检查结果见 [安装核验](../docs/validation/2026-11-21-zcode-install.json)。

已检查生成器6项测试、技能frontmatter、成员身份与工具字段、源稿/生成件/实际安装哈希、运行引用闭合和快照一致性。

尚未验证安装后的ZCode会话注册、真实成员派发、子席MCP可见性及完整业务流程，因此`runtime_verified`保持false。静态文件检查通过不代表需求、原型、开发或业务验收已经通过。

## 后续同步

合规安装入口是 `tooling/install_zcode.py`（2026-11-21 起）：先修改源稿或 package-config 并运行 `tooling/build_package.py --build` 重生成适配包，再 `python3 tooling/install_zcode.py`（只读检查，输出计划变更数）→ 确认后 `--apply`。它按安装清单守卫式同步：生效目录文件与清单不符且不等于新渲染时拒绝（安装件被手改须先人工调和），变更前字节自动备份到 `docs/history/<时间戳>-zcode-sync/{installed,snapshot}/`，原子写 `~/.zcode` 与本目录快照并复核。`build_package.py` 本身仍仅生成适配包，不写全局安装目录；不再手工 cp 安装。

席位模型/思考档变更走 fused-team-console 协议（改本 package-config 的 `roles[].zcode_frontmatter` → 上述 build→install 管线），与 fused-mp-tooling 的 team_package 管线互不相干。

安装前源稿与适配包保存在`docs/history/2026-11-21-before-zcode-install/`；首次写入模型配置的同步备份在 `docs/history/20261121T021903493633Z-zcode-sync/`。安装前无本团同名技能和成员，无需覆盖旧安装。Codex与Claude Code本次未全局安装。
