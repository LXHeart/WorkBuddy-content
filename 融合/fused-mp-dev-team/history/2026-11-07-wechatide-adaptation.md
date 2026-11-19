# 微信开发者工具MCP/CLI适配

日期：2026-11-07，Asia/Shanghai。版本：2026-11-07-wechatide-v1。授权：D-U21；实现选择：D-A12。

用户要求依据会话 `01a1ac1e-25a4-7e51-9d79-808cf847f144` 的新进展，将无需Computer Use的微信工具路径补入开发团与测试团。本次只读原会话、官方安装说明与CLI帮助；没有调用实际status/刷新/开窗/登录，不抢占正在运行的模拟器。

## 直接依据

- 该会话2026-11-07 12:14后发现官方wechatide-skill v0.3.11；12:18发起客户端授权，用户回复已允许，随后记录授权成功、currentPage、控件查询和模拟器截图成功。实际路线为CLI skill-call，不能写成该会话已直接注册微信MCP。
- 本轮确认 `/usr/local/bin/wechatide` 存在；`--help` 返回官方随附skills根。读取根SKILL、environment-readiness、initializer/automator/compiler/debugger、async-task-polling；核对单工具帮助，未执行连接动作。
- 官方版本来自根SKILL的version；刷新只触发编译；元素动作与页面方法区分；console/network要求grep命令字段；MCP Token与CLI可选Token分离。

## 修改

- 新增本团 [微信执行指南](../references/wechatide.md)，提供发现/授权/项目/页面/元素/截图日志/pending与移交的具体路径及CLI示例。
- 主理人与QA、小程序开发席显式路由该指南，runtime与执行规范去除CUA/屏幕录制默认前置，派发卡传已核上下文。
- 同一模拟器跨MCP/CLI/桌面仍串行；不以换通道绕过明确拒绝。模拟器证据不替代真机、真实微信链路及原型视觉配对。
- 保持开发团工程验证、测试团独立验收边界；未改原始档案、业务代码或需求团安装。

## 维护与验证

共同备份与证据目录：`fused-mp-tooling/history/20261107T123541+0800-wechatide-adaptation`。源稿快照在其before/，包括两团源与受影响配置；安装由原生成器选定单团同步，保留漂移保护及自动备份。

71项维护回归、两团技能元数据校验通过；独立检查8个场景，示例参数与官方帮助一致，已补版本重载/auth/polling细节。Codex、ZCode、Claude Code安装与快照已同步；完整证据见 [共同验证记录](../../fused-mp-tooling/history/20261107T123541+0800-wechatide-adaptation/validation.md)。本轮未执行真实业务。

## 限制

目标会话已证明官方CLI的连接/读取/查询/截图能力，本轮只复核该事实和本机官方文档。新版两团没有在本轮重新执行完整业务；实际注册MCP、点击/登录/真机及各AC结果以具体项目执行证据为准，不从静态包校验推断。
