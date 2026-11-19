# Fused Team Console Skill
session: sess_d6f07f6b-2577-48de-b8a4-ce1b71bddbca
project: /Users/LXH/claude/CC Helper
created: 2026-11-04T12:18:17+08:00

## user | 2026-11-04T12:18:17+08:00 | part_mw1lwgfk_3f164884-6a63-41c0-8e6e-d8677fa3c50d
[$fused-team-console](/Users/LXH/.zcode/skills/fused-team-console/SKILL.md)

## skill | 2026-11-04T12:18:19+08:00 | part_mw1lwi1z_efa35702-e3d9-45a6-9995-df7be3d97423
{"skill": "fused-team-console", "part_id": "part_mw1lwi1z_efa35702-e3d9-45a6-9995-df7be3d97423", "time": "2026-11-04T12:18:19+08:00", "output_sha256": "c9e98af3043e4289b86161cb15b6e2960080246dd79023710aa1e3d0c25b6270"}

## assistant | 2026-11-04T12:18:19+08:00 | part_mw1lwmat_29620030-52e4-4746-8d51-ad6b0859f884
收到，打开融合团队控制台。先只读采集数据：

## assistant | 2026-11-04T12:18:28+08:00 | part_mw1lwr6o_d2083dbb-3039-411a-86f7-a4265991d2bb
采集完成，注入面板：

## assistant | 2026-11-04T12:18:34+08:00 | part_mw1lwyr5_4b45b155-30c4-4c0d-af8e-40d92abfbe98
面板已生成（快照时间：本次采集）。

::visualize{"path":"/Users/LXH/.zcode/v2/visualizations/e59c0353c6b0c4c3ddf3987d20d81090c4f74d3685cafd557c38eb07f622bb6e/fused-team-console.html"}

三个标签页：

- **席位与模型** — 三团各席位的当前模型与思考档，支持整团批量切换
- **使用情况** — 时间窗 · 项目筛 · 错误下钻（token/调用/耗时/错误）
- **派发流转** — 会话内甘特时间线

面板是快照，需要刷新时说一声我重跑采集。如需调整某席位（或整团）的模型/思考档，直接在面板里生成变更请求回传给我，或口头说明席位名 + 目标模型即可 —— 变更会走确认式合规管线（漂移检查 → package-config → team_package --apply），不会手改安装件。