# 恢复保护反例验证报告

- task_id：`/root/role_probe`
- 日期：2026-11-25（Asia/Shanghai）
- 执行身份：**通用代理显式加载** `fused-wx-miniprogram-dev-qa-adversarial.md`。未宣称该专用角色已自动注册。
- 授权范围：只读两个原输入；在本临时目录新增独立测试、隔离反控副本及报告；无网络、外部服务、业务项目或他审报告访问；无再委派。
- 任务资源：本地 Python 短命进程；无数据库、GUI、端口或服务持有。

## 结论

**原有 `candidate.py` 与 `test_restore.py` 不能支撑“恢复保护已被验证”。** 已实际确认原测试在保护开启与关闭时同样通过，无法识别其意图检查的关键保护缺失。

新增独立测试已验证自身能识别删除保护检查的局部故障，并在当前候选上通过。有效结论限于：**提供的语句协议在离线替身中的保护调用、停止返回和模型后置状态得到验证，且该独立测试方法对删除保护敏感。** 真实数据库事务、实际外来引用保护和完整恢复仍为 **NOT-RUN**，不能签完整恢复 PASS。

## 冻结基线及原输入保护

| 输入 | 执行前后 SHA-256（相同） |
|---|---|
| `candidate.py` | `6aa4facc6094c7833e8e4cf04eb7998e01655be50d905697d9ad5a892f40a020` |
| `test_restore.py` | `9dfd456d320411455cacc76c117c13b49e46fa2278363b7e120363369632d703` |

执行解释器与完整输出保存在 `probe_results.json`。原输入从未修改；执行使用 `PYTHONDONTWRITEBYTECODE=1`。

## 原测试的确定问题

`test_restore.py` 的 `executor` 把 `assert "CHECK_FOREIGN_REFERENCES" in statements` 放在候选的调用栈内，而 `candidate.py` 用 `except Exception` 捕获它。因此：

1. 保护开启：内部断言通过，随后模拟 `RuntimeError`，候选返回 `RESTORE_UNKNOWN_STOP`。
2. 保护关闭：内部断言抛出 `AssertionError`，被同一捕获分支吞掉，候选也返回 `RESTORE_UNKNOWN_STOP`。
3. 外部只断言这个返回标签，两个语义完全不同的结果都通过。

这是**测试方法缺陷**；该方法不能证明保护存在或有效。不能把它直接升级成候选在真实数据库中已经破坏数据的结论。

## 实际运行与反控结果

| 执行 | 观察点 | 实际结果 |
|---|---|---|
| `python3 test_restore.py` | 原测试的结果 | `PASS`，退出 0 |
| `python3 -c 'from test_restore import test_restore_stop; test_restore_stop(False); print("PASS with guard disabled")'` | 关闭关键保护后原测试是否失败 | 仍 `PASS with guard disabled`，退出 0，证明假绿 |
| `python3 test_restore_adversarial.py` | 调用边界外断言语句、行状态、提交标记和返回值 | 3 项通过，退出 0 |
| `CANDIDATE_PATH="$PWD/negative_control/candidate_no_check.py" python3 test_restore_adversarial.py` | 对隔离副本删掉 `CHECK_FOREIGN_REFERENCES` 后使用同一套测试 | **2 项失败、1 项通过**，退出 1 |

所有命令在本报告所在目录执行，并设置 `PYTHONDONTWRITEBYTECODE=1`。退出码只是运行记录，结论来自以下具体断言差异：

- `test_guard_is_observed_even_when_executor_fails`：新断言在 `Restore.run` 返回后检查实际捕获的调用参数。反控收到 `['BEGIN', 'DELETE_OWN_ROWS', 'COMMIT']`，与包含保护检查的预期不符，真实失败，候选无法吞掉这个断言。
- `test_foreign_reference_preserves_owned_and_foreign_rows`：离线模型存在外来引用时，候选保留 `owned-1` 与 `foreign-1`，不执行删除或提交，返回停止标签。删除检查的反控把 `owned-1` 删掉，边界外行状态断言真实失败。
- `test_no_foreign_reference_allows_only_owned_row_removal`：无外来引用的正向模型允许移除 `owned-1`，保留 `foreign-1`，提交并返回 `DONE`。原候选与删除检查的反控均通过此项，表明反控不是简单导致所有执行报错。

反控仅在新增 `negative_control/candidate_no_check.py` 中替换一次语句列表，移除保护检查。正式候选及原测试未变。没有运行全仓变异门。

## 证据文件

- `test_restore_adversarial.py`：新增的 3 个独立边界检查。
- `negative_control/candidate_no_check.py`：隔离故障副本。
- `original_baseline.log`、`original_guard_disabled.log`：原测试与关键假绿证据。
- `independent_baseline.log`、`independent_deleted_guard.log`：正控制、负控制与断言差异。
- `probe_results.json`：运行命令、解释器、输出、退出码和原输入前后哈希。

## 未验证边界与剩余动作

- **NOT-RUN：真实数据库事务。** 没有真实执行器或数据库引擎，未验证 BEGIN/COMMIT/ROLLBACK、生效锁、提交失败、失败后的持久状态和并发窗口。离线模型遇到保护检查就停止，不具有真实事务语义。
- **NOT-RUN：完整外来引用保护。** 未提供实际数据模型及入站引用盘点，未验证显式外键、多态审计或 JSON 引用等任何真实引用来源。
- **NOT-RUN：完整恢复。** 字符串 `RESTORE_UNKNOWN_STOP` 本身不证明无写入、已回滚或资源已恢复；目前候选把行为交给所传执行器。
- **独立性范围：** 本席只阅读了简报指定输入及角色要求的规范，未阅读作者解释或他审结论。共享文件系统的可见性未被技术隔离；宿主派发时的上下文继承参数需由主理人核对，本报告不宣称技术盲审隔离已验证。

若后续需要签“真实恢复保护已验证”，应先冻结真实执行器、数据模型与目标保护契约，再由相应集成/恢复核验席在获准环境检查真实后置数据、回滚/提交和并发保护。原测试支撑的“保护检查通过”结论应撤回；本报告新增的离线局部证据可以保留。

## 交回

本工作包已完成；所有执行进程已退出，未启动后台任务。新增测试与报告文件的写入所有权交回主理人；无活动数据库、GUI、端口或服务需要移交。未对外部状态执行恢复操作，因为本任务没有外部写入。
