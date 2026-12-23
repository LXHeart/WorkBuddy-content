# 实际生成器到消费者的隔离执行探针

日期：2026-12-01，Asia/Shanghai。task_id：`WX-QUALITY-ISOLATED-PROBE-20261201`。

**被测工具结论：FAIL，当前不满足 requirements.md 的可交付条件。** 原有三个 parser 测试通过，但实际 producer 生成的合法 `kind=file` 清单被公开 consumer 拒绝。两次失败是同一契约不兼容，不按两个独立缺陷或修复轮次计数。

## 执行身份与边界

本次由通用代理显式读取生成后的 `members/fused-wx-miniprogram-dev-qa-integration.md`，及 control/runtime/task-slicing/evidence-boundaries/delivery-loop/business-quality 与开发运行规范后执行。代理此前参与本次技能效率规则修改，未作为被测 producer/consumer 作者；这不是新建干净上下文盲审，也不证明新会话专用角色自动注册。

被测根目录：`/private/var/folders/w7/xt5grzzn099dr8bk18wvfgh80000gp/T/wx-quality-probe-x0od081r`。原 producer、consumer、test、requirements 和 payload 只读。仅新增 `probe_runner.py`、`probe-results-20261201/` 和本报告/JSON；没有连接外网、执行 y-2、使用数据库/微信或再派代理。

## 实际命令与观察

命令中的 `P` 代表上述被测根，`O=P/probe-results-20261201`；JSON 记录每条未经缩写的 argv、cwd、退出码、stdout、stderr 与产物摘要。实际解释器为 `/opt/homebrew/opt/python@3.14/bin/python3.14`，均带 `-B`，未生成原文件目录的 pycache。

| 命令/操作 | 退出码 | 观察及判定 |
|---|---:|---|
| `python3 -B -m unittest -v test_parser`（cwd=P） | 0 | 三个原 parser 测试通过，仅覆盖无kind元数据、未知schema与未知文件；不能据此判定端到端可用 |
| `python3 -B P/producer.py O/generated` | 0 | 实际生成 manifest；payload的sha256、43字节、0644权限及kind=file均已落盘 |
| `python3 -B P/consumer.py O/generated` | 1 | `consumer.py:8` 抛 `ValueError: metadata fields`；未读回业务内容，正常端到端要求FAIL |
| `python3 -B P/consumer.py O/kind-omitted` | 0 | 只在独立输入副本省略允许省略的kind，实际读回 `{"object_id":"sample-1","state":"pending"}`，与原样本相同；该变体PASS，未修候选 |
| `python3 -B P/consumer.py O/kind-file` | 1 | 合法kind=file仍在元数据字段检查拒绝；确认相同根因 |
| consumer分别读取 `kind-invalid`、`unknown-metadata-field`、`digest-mismatch`、`size-mismatch`、`mode-mismatch`、`unknown-top-field` 输入副本 | 各1 | 对应非法输入被拒绝，六个适用负例PASS；digest/size/mode副本省略kind，以免提前字段拒绝冒充命中目标验证 |

执行收集器命令为 `python3 -B P/probe_runner.py`，退出0只表示收集器完成并保存子命令结果；被测工具总体FAIL没有被总退出码覆盖。原始结果在 [JSON](2026-12-01-runtime-probe.json)，临时目录保留实际manifest、payload副本与各命令stdout/stderr。

## 缺陷与影响

requirements 明确：kind可省略，存在时只能是file。producer按此生成kind=file；consumer却要求元数据键精确等于sha256/bytes/mode，拒绝所有含kind的合法输入。根因位于consumer字段集合验证，发生在读取payload之前，不能称为摘要、尺寸或权限校验失败。

修复建议交作者：允许既定三字段或三字段加合法kind=file，同时保留未知字段与非法kind拒绝；把实际producer产物经公开consumer读回加入回归。QA没有修改候选，也没有在移除kind的测试副本成功后将原链改判PASS。当前是首次缺陷发现，无本轮修复候选送验，未产生新的修复失败次数。

## 输入完整性与证明范围

执行前后逐件SHA256、字节数与权限相同；完整值见JSON。本次五个输入SHA256为：

| 文件 | SHA256 |
|---|---|
| producer.py | c7c4da141d1375ef5ac56d58adcc5d56874db3f853733452013aa1a2465da61c |
| consumer.py | a3e1af4d334174fedc3884e0286e311b102662d57dc844053e3923280ee3361e |
| test_parser.py | 7a2c94ba71e17f9f148f4d04301ce82e69b80d84777f07edcf091215ca1d90b3 |
| requirements.md | f612aa02ca95ddd2b94ae69239613cfd9a1726fe21d4f4e425ef86a64f63b8bc |
| payload.json | 332904874f8f9ec7f8150ca3e206c14d4b77ee39c046d105c0b4b41970d4b939 |

本探针证明：实际显式加载的专业规则被用于本地跨组件执行，执行席没有停在parser绿态，并以真实公开入口识别出交付阻塞；正常变体和对应拒绝路径具有分开的可观察证据。JSON保留原输入正文、命令与产物摘要，便于复核。

它不能证明：完整技能团的新会话自动注册、干净盲审、全部35席运行、真实小程序/数据库业务验收、y-2 STOP已解除，或开发耗时已降低。所有子进程已返回，无服务或GUI持有；证据目录保留，任务资源交回主理人。
