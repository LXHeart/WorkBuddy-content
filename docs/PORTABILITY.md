# 可移植性与本机路径说明

本仓库早期是在一台 macOS 机器上迭代的个人工作区，很多日志、安装快照与文档示例里留有 `/Users/<name>` 绝对路径。本页说明这些路径如何分类处理、已经改了什么、哪些按约定保留，以及如何检查。

## 约定

| 场景 | 写法 |
|---|---|
| 仓库根目录 | `<repo>`（文档示例）/ `Path(__file__).resolve().parents[N]`、`FTC_REPO_ROOT`（脚本） |
| 当前用户主目录 | `~`（文档示例）/ `Path.home()`、`os.path.expanduser("~")`、`ZCODE_HOME`（脚本） |
| 宿主数据根 | 默认 `~/.zcode`，可用环境变量 `ZCODE_HOME` 覆盖 |

## 当前处理结果

`python3 scripts/check_portability.py` 的实测结果（2026-12-23）：

| 分类 | 含义 | 文件 / 处 | 处理 |
|---|---|---|---|
| `current` | 当前源码、配置、文档示例 | **0 个文件** | 已全部改为相对路径、环境变量或 `<repo>` / `~` 占位符 |
| `generated-snapshot` | 各团队的多宿主安装快照（`移植zcode/`、`移植claude/`、`移植codex/`、`移植pi/`、`适配包/`） | 193 / 1,019 | 保留：这是已解析安装根的生成物，`package-manifest.json` 记录了这些绝对路径与文件哈希；手改会让漂移校验失败。跨机时由 `team_package.py` / `build_package.py` / `install_zcode.py` 以本机根重新生成 |
| `history-evidence` | `history/`、`docs/history/`、`docs/validation/`、`docs/environment/`、`.workbuddy/` 等历史备份、日志与验证证据 | 1,522 / 35,093 | 保留：历史原样存档，不重写、不改写 Git 历史 |
| `test-guard` | 测试中 `assertNotIn` / `assertNotRegex` 类断言里用于守卫的绝对路径字面量 | 3 / 7 | 保留：断言语义所需 |
| `known-external` | `融合/fused-mp-req-team/references/sources.md:8` 的 3 个本机技能链接（共 5 处） | 1 / 5 | 见下方“已知残留” |
| `archive` | 仓库根下的两个早期只读归档目录（不在作品主线） | 0 | 只读保留 |

### 已改动的当前文件

- `融合/fused-team-console/scripts/check_sync.py`：移除 4 个写死的本机常量，改为从脚本位置向上探测仓库根（`FTC_REPO_ROOT` 可覆盖）+ `ZCODE_HOME`；未安装直装件时 `(a)` 项跳过比对，全新 clone 也可跑。插件快照内的同名脚本逐字节同步。
- `融合/fused-team-console/SKILL.md` 与插件快照 `融合/plugins/fused-team-console/skills/fused-team-console/SKILL.md`：仓库根/主目录改为 `<repo>` / `~` 占位符，并在“常量”节补充占位符说明。
- `融合/fused-team-console/scripts/collect.py`（含插件快照）：docstring 示例改为 `~` 路径。
- `融合/fused-team-console/preview/*.html`（3 个历史预览）：把真实目录前缀替换为 `~` / `/workspace/...` 占位，不再暴露具体项目目录名。
- 其他当前文档与配置示例：`融合/fused-mp-dev-team/OPTIMIZATION-20261113.md`、`融合/fused-mp-test-team/OPTIMIZATION-20261113.md`、`融合/fused-android-team/docs/environment/Android模拟器与MCP.md`、`融合/.workbuddy/memory/2026-11-03.md`、`融合/fused-android-team-dsh/bundle/tooling/headless-smoke.patch.yml` 均改为 `~` / `<repo>` 占位。

### 已知残留（本机技能链接）

`融合/fused-mp-req-team/references/sources.md:8` 有 3 个指向本机 `~/.claude/skills/...` 的溯源链接（5 处绝对路径）。该文件是生成源的一部分：直接修改会让生成物与已安装的 `package-manifest.json` 哈希失配，需要先执行 `python3 融合/fused-mp-tooling/team_package.py --apply` 刷新安装件与快照。因此本次只登记为 `known-external`，未改动源文件；建议在有可写宿主目录的环境里执行一次 `--apply` 后，再把链接改为占位符。

## 隐私提示（未删除，由仓库所有者决定）

`history/` 与 `docs/validation/` 中保留了开发期间的会话导出、日志与证据（含真实项目目录名、会话 ID，例如 `融合/fused-mp-tooling/history/2026-11-17-two-project-audit/session-text/`、`child-session-text/` 与 `融合/fused-android-team/docs/validation/skill-usage.log`）。这些文件不包含密钥，但属于个人开发记录。分享仓库链接前可自行选择移出、脱敏或保留；本次按要求未删除任何历史文件，也未改写 Git 历史。

## 检查命令

```sh
python3 scripts/check_portability.py            # 摘要；current 类有命中时退出 1
python3 scripts/check_portability.py --verbose  # 列出各组文件明细
python3 scripts/check_portability.py --json     # JSON 输出
```

`scripts/test_all.sh` 已包含该检查。
