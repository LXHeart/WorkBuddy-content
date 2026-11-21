# 测试团追加同步 ZCode / Claude Code（2026-11-20）

用户在完成Codex版本优化后明确要求“帮我也同步到zcode和claude code”。沿用`2026-11-20-session-efficiency-v1`，只同步测试团，不修改业务规则、其他团队或全局配置。

## 执行

同步前ZCode为`2026-11-17-audit-v1`，Claude Code为`2026-11-16-quota-seed-v2`。两端安装均与各自旧manifest一致，未发现本地漂移。

先保存126份现有文件/摘要及ZCode成员配置，再分别执行：

```sh
python3 fused-mp-tooling/team_package.py --team test --target zcode --apply --keep-snapshots 0
python3 fused-mp-tooling/team_package.py --team test --target cc --apply --keep-snapshots 0
```

ZCode更新36个路径、Claude Code更新48个路径（均包含安装与快照），两次同步ok=true、错误0，未删除自动快照。恢复依据在[before-manifest.json](before-manifest.json)与before目录；生成器另保留覆盖前自动备份。

## 核验

- 三端版本均为`2026-11-20-session-efficiency-v1`。
- 三端manifest的安装文件及源文件哈希一致，安装与对应快照字节一致；新增视觉索引脚本与源稿相同。
- ZCode五名成员的model/thoughtLevel/color/injectAgentsMd设置保持一致。
- 540个保护文件无变化，覆盖其他团队、Codex生效包和本团行为源稿；本次源目录仅更新README与工作共识的同步状态。
- 最终`--team test --target all`检查ok=true、差异0、错误0。源链接171、ZCode链接127、Claude Code链接121、Codex链接127，见[检查结果](final-package-check.json)。

详细数据见[integrity.json](integrity.json)，同步回执见[sync-zcode.json](sync-zcode.json)与[sync-cc.json](sync-cc.json)。

这是文件安装及静态核验；未启动两端新的业务会话、派发成员或操作微信GUI，`runtime_verified=false`。使用时在对应宿主的新会话加载本团入口。
