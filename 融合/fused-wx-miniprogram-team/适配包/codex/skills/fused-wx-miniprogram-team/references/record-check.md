# 可选报告结构检查

需要检查 handoff-dev 或 acceptance-report 的结构化快照时，可使用本包 [check_handoff.py](../scripts/check_handoff.py)。它来自共享维护工具的只读检查器，按当前产物打包；不会调用原三个团或改变业务状态。

```sh
python3 <包根>/scripts/check_handoff.py <业务项目的报告.md> --project-root <业务项目根>
```

报告内 `<!-- team-check:v1 -->` 后的 JSON 必须从当前权威记录核实生成，内容变化后重新生成；不存在自动全量导出能力。未采用此格式不新增交付门槛。检查器能发现结构/引用/基线或计数的部分矛盾，不能替代专业语义审查、真实执行和独立裁决。字段与用法见脚本 `--help`；完整业务门槛仍以专业规范为准。
