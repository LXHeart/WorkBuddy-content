# 2026-11-27 Android DSH 技能团优化与续接验证

## 范围与结论

用户在 session-0308eff2-5480-485b-9784-bb5a9082c968 指定本团队并要求继续优化；该会话因供应商 100 轮上限中断。本次根据用户“继续”恢复其只读历史、核对已落盘改动，完成剩余 Evaluator 回调隔离、全套验证和文档同步。

**离线全套 119/119 通过，0 失败、0 取消、0 跳过；preset 重建字节一致；39 个冻结角色技能及执行契约校验通过。** 原始输出见[完整测试日志](2026-11-27-tests.log)。本结论是机制和适配器验证，不是 Android 产品验收或真实模型候选效果证明。

## 完成的优化

### 固定案例与发布门

涉及[固定案例桥](../../bundle/runtime/validation.mjs)、[版本管理](../../bundle/lib/release.mjs)、[适配器](../../bundle/runtime/adapter.mjs)及[桥测试](../../bundle/test/validation.test.mjs)、[核心测试](../../bundle/test/core.test.mjs)、[适配集成测试](../../bundle/test/runtime-validation.test.mjs)。

- 每个 case/repetition 使用其真实 judge；默认 independent-judges-v1 报告无统一 actorId，judgeActorIds 必须精确去重排序。显式 buildReport(candidateId,judgeActorId) 保留旧单 judge 格式。
- baseline/candidate/judge/候选作者相互独立；任何 judge 不得执行报告内任意 baseline/candidate；固定案例、重复数、比较身份和工具证据禁止缺项或重放。
- judge observation 持久保存实际完成报告中的 acceptance。发布门要求 status=passed、所有固定断言 true、非空证据引用；否决、缺决定、伪造/修改决定均拒绝。
- publish 在锁外重新认证最后完整验证报告与内容哈希，并重验实际工件、命令记录、裁判决定及适用的截图/collector 证据。锁内比较候选快照、最后验证和父版本 CAS。
- 回归覆盖 2 cases × 2 repetitions、12 个独立会话发布；验证后工件、日志、verifier 和离线 GUI 证据失效；最后报告篡改/变化与双进程发布竞争。

旧观察缺少 acceptance 会明确失败。比较 ID 和观察不可原地替换，不能补造通过结果；使用新候选/比较或受控工程迁移。

### 长期 Evaluator 与冷恢复

涉及[适配器](../../bundle/runtime/adapter.mjs)、[生命周期入口](../../bundle/index.mjs)和[运行时回归](../../bundle/test/runtime.test.mjs)。

- Evaluator 的持久身份按 root/版本核对；同工作区 A→B→A 恢复 A 自己的子会话，不跨根投递。
- 切换 session 重置事件水位；每轮 spawn/send 分配独立 turnToken。activation 成功与失败闭包都绑定该 token，异步 readSession 之后仍核对，旧回调不能结算新一轮。
- turn/end listener 仅取当前轮起点至该事件终点内的 assistant 输出，不取先前或后续轮消息。
- 冷恢复核对 session ID、parent、workspace，并只从保存窗口导入真实最终结构化报告；普通结束不冒充报告收到或独立验收通过。

本次先运行 3 个新增回归，均复现失败：迟到 resolve/reject 使当前 lease 消失；listener 读取到后续轮文本。修复后运行时 **14/14 通过**，约 29.4 秒。只读复审确认 token 检查位于异步读取之后，成功/失败路径均覆盖。

### 检查取消与证据持久化

涉及[检查执行器](../../bundle/runtime/commands.mjs)及[检查回归](../../bundle/test/commands.test.mjs)。

- 取消由执行器管理，避免 spawn AbortError 提前返回而绕过清理。取消、超时和父退出后的原进程组残留均执行有界 SIGTERM/SIGKILL 清理，并确认直接子进程退出。
- 预取消不启动检查；无法确认原进程组停止时抛 CHECK_CLEANUP_FAILED 并保留不通过证据，不能据此安全交接资源。
- 成功记录省略不存在的 termination 字段；测试夹具用真实 digest 约束模拟 Controller 持久化，防止 undefined 导致 INVALID_JSON。
- 清理只覆盖原进程组。源码注释和 API 已明确此边界；没有把进程组确认写成任意子树 containment。

## 执行记录

| 检查 | 结果 | 证据/说明 |
|---|---|---|
| 修复前新增运行时回归 | 0/3，通过前先失败 | 同 session 迟到 resolve/reject 与 listener 窗口均真实复现 |
| 修复后运行时 | 14/14，0 跳过 | 会话恢复、回调、边界、报告与根归属 |
| 全套 node:test | 119/119，0 失败/取消/跳过 | [完整日志](2026-11-27-tests.log)，156886.330791 ms |
| preset 构建 | 7 条隔离条目 | 构建前后输出文件 SHA256 一致 |
| 冻结角色自验 | 39 roles / 39 skills | catalog、执行契约、技能和资源匹配锁；86 个本地链接通过 |
| 独立只读复审 | 约定优化范围无新增阻断问题 | 核对验证门、发布复核、命令清理、回调异步边界；保留下述限制 |

构建与角色自验命令：

```sh
node tooling/build-presets.mjs
node roles/validate.mjs
node --test test/*.test.mjs
```

角色目录 SHA256：50a8f0d33506f8b9be5d8b5f8d6c0d6524c07f89a8eaee3b240717f3299a4278。
执行契约 SHA256：400d712fd50027e3c2649d2a0b82aff304d67c8ef7d3b7c024b9af0e51a2c78b。

## 已复现的进程清理限制

只读复审员在本机 macOS/darwin、Node v22.22.3 下，用实际 sandbox-exec 文件效果沙箱复现：允许 default、禁止文件写、仅放行 /dev/null 和 scratch（取消用例另放行专用 build 输出）。固定检查脚本启动 detached 子进程并 unref：

```js
const child = spawn(process.execPath, ['-e', 'setTimeout(()=>{},10000)'],
                    { detached: true, stdio: 'ignore' });
child.unref();
```

父进程正常退出可得到 code=0、passed=true、descendantsStopped=true，但 detached 子进程仍存活；取消父进程同样可得到 termination=cancelled、descendantsStopped=true，而该子进程仍存活。复现进程均已终止清理。

该字段只确认原 PGID，并非整棵任意进程树；文件效果沙箱也不提供这种存活约束。固定检查不得主动 detach；原组确认不能作为设备/外部资源安全交接证明。平台级任意子树 containment 保留为后续工程，未声称已修复。旧快照只有 7 个文件且不含命令/验证/发布三个实现，不能由该快照证明此边界的逐行引入来源。

## 生效与未验证范围

2026-11-26 已安装 @local/fused-android-team-dsh 0.1.0，且完成当时真实 Desktop headless 第 3 轮机制冒烟。本轮不重装、不修改运行档案、不强制热重载；源码链接存在也不证明宿主模块已加载新版本。应在重新加载插件或重启 DSH 后，用新会话复验活体链路。

本轮未执行真实模型冒烟、真实业务试点、mobile MCP/设备 GUI、真实候选对照发布、多模型质量比较。离线 GUI 证据校验夹具不能替代真实 GUI 验收。失败比较的 revision 重试入口和资源隔离后的可信安全交接流程仍待后续实现。
