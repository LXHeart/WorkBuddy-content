# 融合

本目录是团队定义与工程工具的实验区：重新设计多角色智能体团队的角色与编排，把提示词当源码构建/安装到多种 Agent 宿主，并提供运行期控制台与原生运行时。

## 团队定义

| 团队 | 规模 | 定位 | 入口 |
|---|---|---|---|
| [fused-mp-req-team](./fused-mp-req-team/) | 主理人 + 5 席 | 需求与原型：需求澄清、PRD、可走查原型、开发前评审 | [README](./fused-mp-req-team/README.md) |
| [fused-mp-dev-team](./fused-mp-dev-team/) | 主理人 + 9 席 | 开发：架构选型 → 契约先行 → 多端开发 → 三审盲审 + 评审官裁定 → ≤2 轮升级梯子 | [README](./fused-mp-dev-team/README.md) |
| [fused-mp-test-team](./fused-mp-test-team/) | 主理人 + 5 席 | 独立验收：三档重验、证据分列、双端 GUI 串行、缺陷回流 | [README](./fused-mp-test-team/README.md) |
| [fused-android-team](./fused-android-team/) | 13 个角色 | Android 优先的跨平台应用：需求 → 原型 → 开发 → 审查 → 测试 → 缺陷闭环 | [README](./fused-android-team/README.md) |
| [fused-wx-miniprogram-team](./fused-wx-miniprogram-team/) | 35 个成员配置 | 微信小程序全流程：统一需求/原型、开发与独立验收 | [README](./fused-wx-miniprogram-team/README.md) |
| [fused-android-team-dsh](./fused-android-team-dsh/) | 39 个角色 | DSH 原生 Android 开发系统（v0.5.3）：持久控制器、评估队列、并行评估、进程约束 | [README](./fused-android-team-dsh/README.md) |

## 工具与控制台

| 目录 | 说明 | 入口 |
|---|---|---|
| [fused-mp-tooling](./fused-mp-tooling/) | 三团共享构建/安装/校验工具：`team_package.py`（758 行，纯标准库）、`check_handoff.py`、`package-config.json`（席位模型/思考档与降级链配置） | [README](./fused-mp-tooling/README.md) |
| [fused-team-console](./fused-team-console/) | 团队运行控制台（v0.3.3）：只读采集、单文件面板、确认式变更协议、降级链、漂移解锁、同步守卫 | [SKILL](./fused-team-console/SKILL.md) |
| [plugins/fused-team-console](./plugins/fused-team-console/) | 控制台插件市场快照（真源 = `fused-team-console/`，scripts 逐字节一致） | [plugin.json](./plugins/fused-team-console/.zcode-plugin/plugin.json) |
| [fused-mp-suite-融合方案.md](./fused-mp-suite-融合方案.md) | 小程序团队方案综述 | — |

## 核心约定

- **真源**：各团 `提示词设计稿/`、`references/`、`templates/`、`scripts/` 与 `fused-mp-tooling/package-config.json`。
- **生成物**：`移植zcode/`、`移植claude/`、`移植codex/`、`移植pi/`、`适配包/` 与各宿主用户目录由构建管线生成，不手改；`package-manifest.json` 记录版本与哈希，用于漂移守卫与快照回滚。
- **只读优先**：控制台采集以 `mode=ro` 读取会话数据库；脚本默认只检查，写操作必须显式 `--apply`。
- **过程留在目录里**：各团 `history/` 保存决策、复盘与同步备份，`OPTIMIZATION-*.md` 记录迭代轮次。

## 运行与检查

```sh
# 仓库级：4 个 Python 测试套件（240 用例）+ 可移植性检查
bash scripts/test_all.sh

# 三团提示词工具链只读检查（检查既有安装，需要本机已安装对应团队）
python3 融合/fused-mp-tooling/team_package.py

# 控制台同步守卫（全新 clone 未安装时直接通过）
python3 融合/fused-team-console/scripts/check_sync.py
```
