# 开发团优化实施记录 · 2026-11-16

当前版本：`2026-11-16-channel-boundaries-v4`。依据用户提供的OPTIMIZATION-20261116，直接调整维护源、模板、安装与快照；复盘会话作为用户提供的输入，本轮未重新读取原会话或声称重现实战结果。

## 逐项取舍

| 建议 | 实施与边界 |
|---|---|
| D1 并发等待成本 | 用户本轮明确选择“维持每个新任务单独确认”。不新增项目常设授权，不以历史N或沉默取默认；同一未完任务续接沿用有效N。共享concurrency及入口原规则保持。 |
| D2 微信已知边界 | 两团wechatide同批增加相同边界与解析段；记录来源日期及复盘CLI版本unknown，不把指南v0.3.11冒充各次实测版本。XPath/组件/伪类、机型和端口均作现场复核线索。banner须完整JSON/schema校验，envelope先核状态再按实际路径取值，不固定剥三层。 |
| D3 终态证据 | testing及dev-handoff新增权威闸门文件表，含运行时点、源码/脏快照、测试/构建、命令/环境、退出与断言结果；阶段快照不新命名final，旧误名件保留并注明替代关系，逐AC原件仍须审核。 |
| D4 共享文件提交 | delivery增加hunk归属拆分/整文件留交及替代持久记录；明确pathspec只按文件选择，不能分离hunk，避免照抄建议造成混合改动夹带。 |
| D5 登录预检 | GUI首次派发前与长周期交接检查点核实际登录/授权和时点；过期提前呈报、未知有效期不猜，沿用单GUI所有权。 |
| D6 乱码判定 | 选择技能侧按需核验，在两团documents加入UTF-8严格解码与U+FFFD上下文核对；不默认全库扫描，不把iconv错误一律归因macOS/ioctl，不把合法解码等同文本无乱码。 |

## 文本场景检查（非运行验收）

逐段对照新增规则及原边界：同项目新任务历史N=6但未答仍不派发；同任务续跑沿用；阶段final=575与真正终态690以交接索引定位原件，不能按名字/最大数采信；共享文件有②/③混合hunk时pathspec不足以拆分；登录过期只阻塞依赖GUI；banner含花括号或业务本身含result字段不能盲切/循环剥壳。未发现这些场景要求覆盖用户偏好、历史证据或他方改动。

维护回归完整日志：[tooling-tests.log](tooling-tests.log)。

## 同步与验证

- 先保存两团维护源及配置到本目录`before/`，对应`before-source-sha256.json`；本轮改动以`source-changes.diff`对照当时工作区，未用Git HEAD覆盖既有未提交修改。
- 开工只读检查发现两团Claude Code/Codex的package-manifest.json已与当前生成结果不同，其余安装产物未报差异；见`before-check.json`。本轮经生成器重算清单，未绕过安装漂移保护或手改清单哈希。
- 分别执行`python3 fused-mp-tooling/team_package.py --team dev|test --target all --apply --keep-snapshots 0`。两团均成功；生成器另备份实际安装/快照，关闭滚动清理以保留既有历史。详见`sync-result.json`。
- 同步后分别执行`--team dev|test --target all`，均`ok: true`，差异和错误为空；见`after-check.json`。ZCode、Claude Code、Codex三端安装与对应移植快照一致。
- 维护回归`python3 -m unittest discover -s fused-mp-tooling -p 'test_*.py' -v`：86项通过，耗时6.923秒；覆盖包生成、重定位、引用闭合、漂移保护、目标隔离及现有工具行为。这不证明模型会按新规范执行。
- 两个Codex技能均通过skill-creator的quick_validate；见各自`skill-validation.txt`。
- 六个宿主包共195个登记产物逐一核SHA-256及安装/快照字节一致，并核六份manifest一致；两团新增微信边界段完全相同。见`final-verification.json`。
- 需求团源、安装、快照及历史的1142个既有文件哈希未变；共享并发规则、三团交接契约和生成器未修改。package-config仅改dev/test版本，模型/角色/工具白名单保持。

## 验证边界与后续

本次是规范编辑、文本场景检查、打包与静态回归，没有在业务项目触发实际成员、微信GUI、登录、账户配额错误或存储写入恢复；`runtime_verified=false`。建议在后续已授权业务任务的新会话核实际加载版本，再验证相应分支；磁盘同步不代表当前会话热加载。没有提交或推送Git，也未修改CC Helper项目规约或全局记忆。
