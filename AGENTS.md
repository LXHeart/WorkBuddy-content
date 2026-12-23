# 项目协作说明（给 AI 编程助手）

本仓库主线是 **多智能体团队工程化**：提示词构建与安装工具链、团队运行控制台、DSH 原生运行时。开始任何操作前先读根目录 `README.md` 与 `docs/PORTABILITY.md`。

## 核心约定

- **目录**：`融合/` 下是团队定义与工具；`scripts/` 是仓库级检查/测试脚本；`docs/` 是说明文档。仓库根下的早期归档目录只读保留，不在主线。
- **生成物不可手改**：各团 `移植zcode/`、`移植claude/`、`移植codex/`、`移植pi/`、`适配包/` 与 `package-manifest.json` 由构建管线生成；源是 `提示词设计稿/`、`references/`、`templates/`、`scripts/` 与 `package-config.json`。
- **改源后的流程**：先跑 `python3 融合/fused-mp-tooling/team_package.py` 看差异；需要写入时加 `--apply`（写前备份到 `history/snapshots/`，滚动保留最近 3 份）。
- **控制台边界**：面板只产出变更请求；写宿主安装件只走 `team_package.py` / 各团 `install_zcode.py` 管线，不直接改 `~/.zcode/agents` 或 `~/.zcode/skills`。控制台真源为 `融合/fused-team-console/`，改脚本后同步插件快照并用 `check_sync.py` 校验。
- **回归**：改完运行 `bash scripts/test_all.sh`；改 dsh 后运行 `cd 融合/fused-android-team-dsh/bundle && node --test test/*.test.mjs`（当前存在已知失败项，见 README「完成度边界」）。
- **路径**：脚本用相对路径、`Path(__file__)`、`FTC_REPO_ROOT` / `ZCODE_HOME`；文档示例用 `<repo>` / `~`；`python3 scripts/check_portability.py` 必须保持 `current` 类 0 命中。
- **历史与隐私**：`history/`、`docs/validation/` 下的历史证据不重写；个人会话导出等记录不擅自删除，风险与建议见 `docs/PORTABILITY.md`。
