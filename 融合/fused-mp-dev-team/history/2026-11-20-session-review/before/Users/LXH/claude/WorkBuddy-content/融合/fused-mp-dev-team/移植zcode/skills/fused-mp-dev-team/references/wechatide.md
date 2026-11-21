# 微信开发者工具：MCP / CLI 测试路径

开发团的 QA 与小程序开发席在操作小程序前读本页。默认通过微信开发者工具官方接口操作模拟器，Computer Use（CUA）不是前置。当前指南依据2026-11-07本机官方 wechatide-skill v0.3.11及CLI帮助核对；工具名是发现线索，实际可调用工具、参数和版本以现场为准。

## 先发现正确入口

1. 查看宿主已注册或可发现的工具，搜索 `wechatide`、`微信开发者工具`、`automation_runtime_info`。存在官方微信 MCP 时，先读其真实 schema 后调用，不猜服务器前缀或把 CLI 参数直接当 MCP 字段。
2. 没有暴露微信 MCP 不等于不能操作。用 `command -v wechatide`、`wechatide --help` 查官方 CLI；它可通过 skill-call 调用开发者工具接口，无须先安装 MCP、启动第二套服务或使用桌面捕捉。MCP 明确拒绝授权时不能改走 CLI 绕过；各入口须通过自身授权。
3. `wechatide --help` 可返回内置 skills 目录。按返回路径读取根 `SKILL.md` 的 frontmatter `version`；需要具体动作时再读 `skills/initializer`、`compiler`、`automator`、`debugger` 下的 `SKILL.md` 或单工具帮助，不全量灌入 tools.yaml。macOS常见路径仅作发现线索：`/Applications/wechatwebdevtools.app/Contents/Resources/app.asar.unpacked/wechatide-skill`，不假定每台机器相同，也不把 `skill.yaml` 当版本来源。
4. CLI不可用、首次导入官方技能或明确做安装诊断时，按工具随附说明运行其 `skills/installer/scripts/check-installation.mjs`；诊断返回有效绝对 `command` 时可直接使用。日常已可用则不重复安装检查。不因缺PATH默认重装、改全局配置或安装依赖。

本页是包内执行指南；不要求先安装其他测试技能。读取已安装开发者工具的接口说明属于核实工具，不引入另一套测试生命周期。

## 版本、登录、客户端授权与 pending

GUI/模拟器席首次派发前由当前操作权持有者核实时登录态、入口授权及采样时间，并把loginExpired等原始状态和pendingTask交接；仅有旧“登录成功”记录不足。已过期或工具明确提示即将到期时，在派发依赖动作前呈报用户所需动作、目标应用/项目、观察时间与来源、已知时效、窗口不可见时的重新唤起办法及续跑范围；完成后核实际状态再续原任务；未知有效期不猜“临期”。长周期多席接力在交接检查点复核变化，不让主理人与执行席同时查询/刷新GUI；其余不依赖登录的就绪工作继续。

CLI形态为 `wechatide -c <clientName> <toolName> [flags...]`。Codex中 clientName 用 `Codex`，同一宿主会话/团队沿用已获授权的实际值，不为每个子代理换名字；其他宿主用实际产品名。项目参数为开发者工具实际项目的绝对路径，uni-app/Taro须映射到真实产物目录，不能默认业务仓库根。

首次实际连接检查 `check_wechatide_status --skill-version <已读取的根SKILL版本>`。当前协议：`skip_check` 补版本；`agent_behind` 按返回的skillPath更新并重载：使用已导入副本时按官方流程完整同步技能包，直接读取内置说明时重新加载根入口与本次所需场景规范；不能只改上报版本号；`equal` 可继续，`agent_ahead` 记录兼容风险；仍须确认 `loginExpired:false` 和该入口授权。只有实际登录过期才走 `login`，一般网络失败不等于要重新扫码。 `login`是开发者工具的微信登录，业务模拟登录仍须通过应用自己的已授权入口。`CONNECT_ERROR` / `AUTH_*` 先查当前官方说明，确需重新发起客户端授权时用 `wechatide auth -c <clientName>`；已有成功授权不重复发起。

- client授权（可能显示 `Waiting for user authorization`）与微信扫码在开发者工具内由用户完成；已有成功事实传给成员，同环境移交不重复索权。新会话、明确失效或版本变化再核状态。
- MCP Token与可选CLI Token分开。`mcpTokenRequired:true`只约束MCP入口，不能据此阻止未要求CLI令牌的skill-call。CLI仅在 `cliTokenRequired` /兼容字段 `tokenRequired` 为true或实际报 `cli_token_required` 时取既有安全凭据引用。MCP缺失/失效按工具指引让用户在开发者工具安全设置重新复制配置到客户端；不翻软件内部找令牌、不猜、不把令牌写入仓库/日志/全局记忆。
- `pending + taskId` 仅表示已发起。记录原工具、非敏感参数、taskId、最后状态及已查询次数；`login` / client auth按当前官方协议提示用户后有界轮询（v0.3.11：每10秒最多10次），只有 `success` 后继续。其他确认类pending不套用登录轮询，等待用户完成后查询旧taskId。
- 续接先查询旧任务：success复用结果，pending继续保留，failed核原因/副作用后按原授权处理；cancelled/expired不自动重发，未知先查对象，不重复可能产生写入的动作。

查询原任务的CLI命令为 `wechatide -c <clientName> polling_task_result --task-id <旧taskId>`；MCP入口使用其实际同名工具schema。将查询次数与最后状态一并传给接续席，不能以换席重置轮询预算。

按宿主实际许可使用能连接本机开发者工具的执行环境；不能绕过沙箱或授权。系统屏幕录制权限、CUA截图错误与微信接口连接是不同能力，不以CUA失败提前判整条小程序测试BLOCKED。

## 已知通道边界与输出解析

本节据2026-11-15～16的CC Helper复盘沉淀；指南原核对基线为wechatide-skill v0.3.11（2026-11-07），复盘未给出各次CLI精确版本，记unknown，不混称已在v0.3.11重现。以下是历史失败线索，不是永久能力结论；现场记录CLI/根SKILL版本、实际接口和复核结果，版本或前提变化后查随附帮助并做最小核验。项目特有边界仍写项目恢复入口。

| 历史现象 | 当前执行选择与边界 |
|---|---|
| CLI元素入口对XPath、自定义组件穿透及部分伪类（如:nth-child）失败 | 先查询当前页和实际节点，优先已验证的属性选择器并核命中对象/数量；不能重复点错行。复盘中Node端miniprogram-automator曾作为组件访问替代，但XPath等具体语法仍须核该版本帮助和实际能力，不承诺通用支持。只在已有可用且获授权的接口上替换，沿用同一GUI操作权，不默认安装依赖。 |
| 未找到机型切换CLI入口 | 先查当前帮助；仍无入口则回收用户IDE切换或已授权可执行手工路径，记录实际机型/窗口尺寸，不猜命令或伪称已切换。 |
| close_project_window后自动化端口延迟释放（复盘端口9420） | 关闭回执不代表端口已释放；按本次实际端口有界复查监听者/项目归属，不硬编码9420、不杀归属不明进程、不立即重复开窗。 |
| banner可能进入stdout/stderr或重定向文件首行；返回值有envelope | 按下述解析纪律保存原件、分离载荷并核状态；JSON失败先检查夹具文件本身，不反复改管道或重放写操作。 |

CLI输出先分别保存原始stdout、stderr与退出码，再解析完整JSON；有banner时可从首个JSON起始位置（常为首个`{`，数组为`[`）尝试解析，但首个括号可能属于banner，不能盲切后认定正确。用JSON解析器核完整候选、尾部非空内容及预期schema；多候选/截断/格式不明保留错误并定点核帮助/原文，不用正则猜业务值，不吞异常当空对象。

解析后按实际schema核外层success/error/pending/taskId，再按已核字段路径取业务载荷；复盘曾见`result.result.result`，不能硬编码层数或一直剥所有同名result，以免误吞业务字段。pending继续原taskId，失败先分流，不因内层出现值就视作成功。用于基线的夹具另存已验证的业务值并记录路径/版本/摘要，写后重新解析、核类型和关键字段；原始CLI响应单独留证，禁止直接重定向覆盖唯一原值快照。

## 从连接到首条真实业务

1. 先核服务健康、客户端地址、运行版本、授权测试角色和最小业务对象。接口不可达交环境负责人恢复已授权前提；不要用重新绑定GUI解决后端未启动。
2. 核项目路径、AppID与 `compileType`；小程序使用selector/页面栈，小游戏工具不混用。已有窗口直接接续，确需开窗才用 `open_project_window`。`project_import`只导入列表，`automation_runtime_info`只读上下文，都不代替开窗。
3. 需要刷新到当前代码时用 `simulator_refresh` 或编译到指定页的 `simulator_open_page`。触发成功不等于编译成功；结合当前页、console、实际运行产物/基线判断，禁止无差别反复刷新。`build_npm`会改产物，只在确有需要、已授权且由指定负责人执行时使用。
4. `automation_runtime_info --action currentPage`确认页面，`automation_page_action --action querySelectorAll`查实际控件，再用 `automation_element_action` 的 `input` / `tap` 操作。等待优先用工具支持的 `waitForSelector`（CLI为 `--wait-for-selector`）；找不到元素先核页和选择器，不无限延长等待。
5. 登录后核实际身份与入口，再走首条核心业务及异常恢复。多角色各自做正控制，同角色不同主体验证对象权限；切换角色前核并恢复上一会话/Mock。跨端用同一业务对象交接。
6. 每个关键断言保存动作前后状态、截图、请求/响应或服务日志与同对象新读。入口可读、编译确认、界面登录、业务断言分别给结果；不把API登录或页面数据可读写成原生入口通过。

### CLI最小操作示例

下面占位符必须替换为本次真实路径、根SKILL版本、页面和已查询的选择器。只在取得模拟器操作权及适用授权后逐步执行，不能整段盲跑；使用MCP时按其schema表达同样动作。

```sh
wx_client='Codex'
wx_project='/absolute/path/to/actual/miniprogram-project'
wx_skill_version='<version-from-installed-SKILL.md>'
wx_input_selector='<observed-input-selector>'
wx_submit_selector='<observed-button-selector>'
wx_test_value='<authorized-test-input>'
wx_capture='/absolute/path/to/current-run/step.png'

wechatide -c "$wx_client" check_wechatide_status --skill-version "$wx_skill_version"
# 仅窗口未开时执行
wechatide -c "$wx_client" open_project_window --project "$wx_project"
# 需要更新运行代码时触发，并结合后续日志/页面核实编译结果
wechatide -c "$wx_client" simulator_refresh --project "$wx_project"
wechatide -c "$wx_client" automation_runtime_info --project "$wx_project" --action currentPage
wechatide -c "$wx_client" automation_page_action --project "$wx_project" --action querySelectorAll --selector 'input'
wechatide -c "$wx_client" automation_page_action --project "$wx_project" --action querySelectorAll --selector 'button'
wechatide -c "$wx_client" automation_element_action --project "$wx_project" --action input --selector "$wx_input_selector" --value "$wx_test_value"
wechatide -c "$wx_client" automation_element_action --project "$wx_project" --action tap --selector "$wx_submit_selector" --wait-for-selector "$wx_submit_selector"
wechatide -c "$wx_client" simulator_screenshot --project "$wx_project" --path "$wx_capture" --optimize false
wechatide -c "$wx_client" get_simulator_console --project "$wx_project" --command 'grep -i error'
wechatide -c "$wx_client" get_simulator_network --project "$wx_project" --command 'grep -n .'
```

console/network的 `command` 是接口要求的grep过滤字符串，不是shell命令执行入口；不能传 `all` 或任意命令。无匹配行不代表无日志；必要时 `grep -n .` 获取全部，再按动作时间和对象关联、脱敏保存。

## 证据与边界

| 能力 | 用法与能证明的范围 |
|---|---|
| `automation_navigate` / `simulator_open_page` | 可准备目标页；若AC验证入口可达，仍须从真实入口点击，不能用深链跳过待测链路 |
| `automation_element_action` | 元素tap/input等真实事件；滚动动作以帮助中的 `scrollTo` 等枚举为准，不能猜 `scroll` |
| `automation_viewport_action` | 页面滚动/远程调试等，不能用于元素tap/input；remote/close不默认执行 |
| `automation_page_action` / `automation_evaluate` | 查询与最小只读测量可补断言；`setData`、`callMethod`、注入身份/令牌不能替代登录、点击或业务状态流。授权夹具/诊断须单列并恢复 |
| `automation_wx_api` | 真实调用与mock/restore分列；不能把mock手机号、支付、定位或重放回调当成真实平台通过 |
| `simulator_screenshot` | 官方模拟器截图，保存返回路径/宽高并实际读图；截图文件存在不等于目视完成，也不证明先前点击成功 |
| `automation_generate_script` | 可选回归草稿；生成不等于执行，不为本条验证默认新增依赖。使用前核真实入口、断言与数据恢复 |

工具驱动的模拟器页面交互是真实模拟器运行证据，可证明对应入口/状态；不能自动覆盖真机、真实微信授权、支付投递、正式HTTPS或原型视觉配对。产品缺陷、测试方法错误、环境故障分别记录，不用CLI能力恢复升级所有旧AC。

## 操作权、失败与交接

隔离工程不是一次性截图夹具。创建时在既有资源记录写明原源码/生成方式、允许的隔离差异、工程路径/窗口、存储及文件命名空间、保留负责人和释放条件；原项目与副本同 AppID 时核实际写入口隔离，不能仅凭目录不同推定数据隔离。快照只覆盖可能触及的数据，原有业务隔离规则继续适用。

工程、构建依赖和恢复脚本保留至本批 QA、适用复核及恢复确认结束，不在页面仍运行或下游仍要复测时清理临时源码。磁盘文件缺失、窗口切换或运行包身份不明时，先保存现场与已得证据；“页面仍在/未刷新”不足以证明当前送审版本。历史结果按当时可证范围保留；新操作须恢复可核验实例，或使用能证明该运行实例来源的既有证据。不能证明则仅该范围受阻，不在残缺工程上反复重建与刷新。

原生弹窗、辅助焦点等特殊观测先在不触发待测业务写入的最小场景验证通道；焦点读数须能区分已知控件，只有容器信息即记录能力缺口。观察能力未成立不反复搭建长业务链。新工具/版本、已恢复权限或用户解除现场阻塞可触发定向重探；重探仍遵守同一操作权，不把历史失败永久化。

- MCP、CLI、CUA和人工控制若指向同一模拟器，均共用同一操作权；主理人也不得与执行席并发切页、刷新、登录或改Mock。子代理继承项目、clientName、已核状态、当前页/角色/对象、pendingTask及证据目录，不继承旧句柄/控件编号。
- 开发者工具接口可用就继续该路线，不先尝试CUA。接口确有能力缺口时，只对该动作采用现场允许且实际可执行的手工方式；不能绕过明确拒绝或把桌面捕捉错误当作MCP失败。
- 缺命令查安装/PATH；连不上查状态/客户端授权；接口业务失败查服务与地址；找不到元素查页/选择器；编译异常取console。实质新前提出现在原周期有界重试，同条件失败不来回换代理/通道原样重放。
- 回传实际 `MCP` 或 `wechatide CLI skill-call`、工具/技能版本及来源、项目/源码/运行产物、角色/对象/Mock、步骤与原证据、未决taskId、当前持有者/接收人。完成本席操作后释放控制权，不默认 `quit` /关闭项目或后续仍需的业务服务。

开发团按 [测试规范](/Users/LXH/.zcode/skills/fused-mp-dev-team/references/testing.md) 回链AC与平台风险、按 [协作规范](/Users/LXH/.zcode/skills/fused-mp-dev-team/references/delivery.md) 维护环境与服务、按 [视觉规范](/Users/LXH/.zcode/skills/fused-mp-dev-team/references/visual.md) 读取截图。源码问题给对应开发，QA不修源码；正式构建验证与独立复核仍按原职责，接口已连通不等于开发交付完成。
