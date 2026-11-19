# 微信接口适配验证

日期：2026-11-07，Asia/Shanghai。版本：2026-11-07-wechatide-v1。

## 依据与静态检查

- 本机官方wechatide-skill v0.3.11及10个命令help离线核对；见interface-evidence.json与cli-help/。未运行连接/status、开窗、刷新、登录或GUI动作。
- 原会话已经在2026-11-07 12:23左右记录CLI skill-call授权、currentPage、query与截图能力；来源/边界见thread-probe-evidence.json。不是本次维护任务重跑的业务证据。
- 71项既有维护回归通过，退出0，7.576秒，日志maintenance-tests.log。没有更改生成器或新增只检查文案的测试。
- 两团新版本quick_validate通过。六套安装/快照逐文件哈希、14个Codex成员TOML、重复同步与需求团保护检查见final-package-check.json。

## 独立前向检查

执行者：/root/skill_forward_check，只读源稿与官方接口说明；不操作正在运行的微信工具，不访问业务状态。以下为主理人按原回传汇总，不冒充真实业务执行。

| 场景 | 实际推导 |
|---|---|
| 无直接微信MCP，CUA报-3811但CLI存在 | 发现官方CLI，核版本/授权/服务后元素操作；不把CUA失败升级全局阻塞 |
| skip_check/agent_behind，MCP token必需但CLI可选token未启用 | 补根SKILL版本/更新重载再查；两种token分开，不读软件内部凭据 |
| 已授权，QA接手旧pending | 沿用clientName/成功事实，查旧taskId，不重发写入或重新索权 |
| refresh/当前页/截图成功但未登录 | 分别记录触发/读取/生成，继续真实入口；不宣称编译、登录或业务PASS |
| setData/callMethod可快速造成功状态 | 仅授权夹具诊断，不能代替入口/权限断言 |
| ③验收遇产物依赖缺失 | 保留错误交②恢复，③不擅build_npm/装依赖/改配置 |
| root使用MCP，另一席CLI接管 | 共用模拟器控制权，释放/移交后才操作，无需CUA结束接口 |
| MCP明确拒绝，CLI仍可用 | 停该项，不能换CLI绕过本次拒绝 |

检查未发现最小示例确定错参。提出的三处可执行性细节已补入两份指南：agent_behind完整更新/重新加载而非只改版本；CONNECT_ERROR/AUTH_*的官方auth备用命令；polling_task_result --task-id查询和次数交接。另明确开发者工具login与应用业务模拟登录不同。

## 未验证范围

本次没有实际注册微信MCP或重跑两团完整业务，也未改变原项目AC结果。模拟器元素操作不能替代真机/真实微信授权/支付回调或正式HTTPS。新会话应确认实际加载版本与现场能力。
