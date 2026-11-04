# 共享依赖归档

本目录保存本团实际复用的非官方共享agent快照，不是③移植或安装目录。

| 依赖 | 当前生效文件 | 归档快照 | 调用方 |
|---|---|---|---|
| e2e-visual-judge | [本机文件](/Users/LXH/.zcode/agents/e2e-visual-judge.md) | [快照](agents/e2e-visual-judge.md) | 既有fullstack-e2e、未来fused-mp-test-team |

2026-10-31依据D-U19优化授权统一读图通道、外部视觉授权、JSON事实边界与几何复核；模型和tools字段保留原配置。当前生效文件与快照同步更新，后续修改也须两边同步。原文件保存在[优化前快照](../history/snapshots/2026-10-31-before-review-optimization/external/e2e-visual-judge.md)。

本机mmx命令/帮助可以只读核查，但help成功不证明视觉服务或新会话agent运行成功。首次真实派发需按[运行规范](../references/runtime.md)与[自验清单](../references/self-check.md)验证。
