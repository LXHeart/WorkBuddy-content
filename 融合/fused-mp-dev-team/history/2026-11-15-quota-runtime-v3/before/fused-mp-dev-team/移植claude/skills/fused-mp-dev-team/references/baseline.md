# 文件基线的统一口径

已有项目工具能给出相同可复现信息时直接复用。否则使用 [baseline_manifest.py](/Users/LXH/.claude/skills/fused-mp-dev-team/scripts/baseline_manifest.py)，仅依赖 Python 3 标准库。脚本只读输入、向 stdout 输出 JSON，不扫描整个仓库，不创建证据保管设施。

主理人的前置摘要与成员复核使用同一核验包：显式清单、manifest、工具版本、准确cwd/生成及核验命令、期望摘要和原输出；填入派发简报或引用已有稳定记录。prose可解释口径，但不能代替可执行命令；禁止仅给摘要值让下游猜算法。清单或命令缺失时先集中回传缺件，由提供方补齐；当前重算不能冒充已恢复的历史摘要。干净commit可沿用documents的基线规则，不强制所有任务另建文件manifest。

在本批既有证据目录保存 `files.json`，内容为显式文件数组，例如 `["backend/src/a.java", "backend/src/test/aTest.java"]`。范围由实际 diff 和依赖分析确定，包括适用的未跟踪文件；删除的文件由 diff 保留删除事实。各角色引用同一清单，不自行换根或猜摘要算法。文件名相对项目根（保留 backend 等前缀），使用 POSIX 路径；符号链接、重复、越界、非规范路径和空清单会报错。输出 manifest 放在清单范围外。

```sh
python3 /实际包根/scripts/baseline_manifest.py --root /业务项目根 --files /证据目录/files.json > /证据目录/baseline.json
python3 /实际包根/scripts/baseline_manifest.py --root /业务项目根 --verify /证据目录/baseline.json
```

- schema/工具版本为 `fused-file-baseline-v1`。文件按路径字符串的 Unicode 码点排序；逐文件 SHA-256 读取原始字节，不转换换行/编码。聚合输入是 `path:sha256` 的 UTF-8 文本，以 LF 连接且末尾无 LF。manifest 带逐文件路径、大小、摘要及聚合算法；绝对 root 仅定位，不进入聚合值，因此同内容跨根结果相同。
- 生成成功退出 0；verify 一致退出 0、内容变化退出 1 并列具体文件；输入/版本无效、文件缺失或读取期间发现变化退出 2。非 0 输出不能当有效新基线。缺失文件保留原manifest，检查是否属本批有意删除。
- 工具不证明所选范围完整、业务正确或测试执行过。verify 只核原清单，不发现范围外新增文件；新 diff 必须重新检查清单。暂停该范围写入后取摘要；脚本检查文件读取期间的状态变化，但不是原子快照。活动日志先冻结段副本再纳入。
- 摘要争议先比较清单、算法/schema、命令与实际文件差异。相同清单和字节必须产生同值；不按复算人数表决，不让专业席反复试算法变体。
