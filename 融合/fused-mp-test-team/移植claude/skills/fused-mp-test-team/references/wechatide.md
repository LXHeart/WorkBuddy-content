# 包内微信开发者工具执行指南

本指南随测试团部署，不读取其他测试技能。2026-11-01 依据本机微信开发者工具随附的官方 wechatide-skill v0.3.11 核对并整理；这些名称用于定位能力，实际参数、权限和版本关系以当前 CLI 帮助/工具注册表为准。指南内置不代表 CLI、微信开发者工具、登录账号或桌面权限已经具备。

## 首次接入

1. 确认当前环境真实提供 wechatide CLI 或等价注册工具；仅设计不启动开发者工具。需要执行时检查帮助与登录/版本，不自动安装软件或依赖，不启动第二套业务栈。
2. CLI 调用形态为 `wechatide -c <clientName> <toolName> [flags...]`；工具帮助为 `wechatide -c <clientName> <toolName> --help`，是否支持 `-t` 别名以现场帮助为准。clientName 沿用已授权值；路径使用实际绝对路径，数据安全引用，复杂参数用接口支持的 JSON 文件。
3. 首次会话调用 check_wechatide_status；如需 skill-version，按现场可核验版本填写，不把本指南整理日期或模型知识当版本。若帮助不足，可读取开发者工具自身的 skill.yaml、tools.yaml，这是工具随附接口说明，不是外部测试技能依赖；不可核验则停止猜参数。
4. 在宿主允许的、可访问桌面的执行环境操作；被权限限制时说明具体障碍，不能自行绕过沙箱/审批。只检查已授权项目，按需要打开项目窗口；不无故关闭原有窗口或服务。
5. CLI 与 MCP 凭据不可混用。仅在实际错误或状态要求对应令牌时使用安全凭据引用；不猜令牌、不搜索软件内部凭据，不写入报告/仓库。客户端授权与扫码由用户在工具内完成。

## 本团常用能力

| 意图 | v0.3.11 核对到的工具名称 | 使用边界 |
|---|---|---|
| 会话/登录/版本 | check_wechatide_status | 只读检查，不等于登录已完成 |
| 找项目/打开窗口 | project_list / open_project_window | 项目路径与实际构建一致，按需开窗 |
| 编译开页/刷新 | simulator_open_page / simulator_refresh | 刷新成功不证明编译成功；page 路径与 query 按帮助分开 |
| 页面导航/当前页 | automation_navigate / automation_runtime_info | 页面跳转后先核当前页，不能把绑定滞后当产品缺陷 |
| 元素事件 | automation_element_action | 经确认的 selector 与 tap/input/scroll 等支持动作；不能用页面方法代替真实入口 |
| 查元素/页面数据 | automation_page_action | querySelectorAll 等读操作用于定位；写 data/callMethod 仅限授权夹具或诊断 |
| 运行时测量 | automation_evaluate | 最小受控表达式；测 rect 时不夹带业务写入 |
| wx API / Mock | automation_wx_api | 记录真实/Mock边界、恢复原值，Mock不证明真实第三方链路 |
| 页面滚动/真机调试 | automation_viewport_action | 不是元素 tap/input 工具；真机能力按现场核验 |
| 截图 | simulator_screenshot | 保存路径与尺寸，交本团视觉席实际读图；URL相同不代表画面相同 |
| 控制台/网络 | get_simulator_console / get_simulator_network | 脱敏保存与本次步骤/对象对应的原始证据 |
| 异步结果 | polling_task_result | 按下节恢复旧任务，不重放写操作 |
| 脚本草稿 | automation_generate_script | 可选能力；生成后核断言、数据准备/清理与路径，实际运行才有结果 |

生成脚本不等于测试通过；执行所需运行时/库沿用项目既有配置，缺失只记录，不自动 npm install。确定性回归资产放项目已约定测试目录，周期目录保留此次执行证据。正式构建门禁仍归②。

## pending 与恢复

返回 pending + taskId 后停住依赖步骤，记录原工具、非敏感参数摘要、taskId、最后状态和已查询次数。登录/client auth 需要用户在开发者工具扫码或授权；v0.3.11 的规定为先提示用户，再每10秒查询，最多10次。当前版本若不同按现场协议执行；到上限保留恢复句柄，不重置预算重复等待。

其他确认类 pending 不套用登录轮询循环，也不因尚未成功重发。恢复时先查询旧 taskId：success 使用已有结果；pending 保留等待；failed 查原因及副作用后按原授权决定重试；cancelled/expired 核用户是否仍要求；未知则先核对象，不重放可能写入的动作。上传、提审和生产发布不属于本团职责。

## 常见障碍与证据

- uni-app/Taro 等先核实际编译产物目录和源码/配置对应关系；不要默认仓库根就是开发者工具项目目录。保留日志或构建标识，不能仅凭目录时间判版本。
- 元素找不到先核当前页、页面状态、查询结果和产物选择器；跨自定义组件选择器按现场帮助与实际结构核验，不凭历史经验无限加等待。
- 原生支付/授权弹窗可能不在 WXML 中。仅使用当前工具真实支持且已授权的交互；无法操作则用户手工并回收证据，不能调用页面方法冒充弹窗操作。
- AppID/权限/测试环境错误记录原错误码，交实际负责人处理；测试席不直接改产物配置掩盖源配置问题。
- 小游戏的坐标工具与小程序选择器不同；遇 game/gamePlugin 先核本次范围及工具能力，不把小程序流程套用。
- 桥接不可用时使用实际可执行的手工路径；收齐执行人、时间、构建、步骤、对象与截图/响应，按手工记录。仍不足则相关用例 BLOCKED，其他独立项继续。

执行与清理遵循 [执行规范](/Users/LXH/.claude/skills/fused-mp-test-team/references/execution.md)，视觉走 [包内协议](/Users/LXH/.claude/skills/fused-mp-test-team/references/visual.md)，状态与证据按 [证据规范](/Users/LXH/.claude/skills/fused-mp-test-team/references/evidence.md)；无需 fullstack-e2e、qa 或共享视觉 agent。
