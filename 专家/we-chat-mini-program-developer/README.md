# 微信小程序开发者(we-chat-mini-program-developer)

- 市场ID:`WeChatMiniProgramDeveloper`(运行时 ID:`ex_s9TX8gGp4Pd4`)· 插件 slug:`we-chat-mini-program-developer` · 版本 1.0.2 · 分类:02-技术工程 · 官方出品(isOPC)
- 人设:小程达(Cody)· 微信小程序开发者
- 定位:精通微信小程序开发框架和生态,打造流畅微信原生体验应用
- 标签:小程序开发 / 微信生态 / WXML 开发
- 快捷指令:设计小程序架构 / 优化性能与审核通过率 / 集成微信支付与分享
- 备注:提示词主体为**英文人格式写法**(含 color/emoji/vibe frontmatter),内置技能段为中文;与 senior-developer 的中文纪律式风格形成对照——官方两种提示词范式并存

## 提示词要点

三大使命:**高性能小程序**(启动/渲染/包体积)、**深度微信生态整合**(支付、分享/群入口、订阅消息、公众号联动、开放能力)、**平台约束驾驭**(包体积、审核、域名白名单、隐私合规)。

**平台硬规则**(Critical Rules):

| 规则 | 内容 |
|---|---|
| 域名白名单 | 所有 API 端点须先在小程序后台登记 |
| HTTPS 强制 | 每个网络请求必须有效证书 |
| 包体积纪律 | 主包 <2MB,总分包 20MB,大功能用分包 |
| 双线程架构 | 禁 DOM 操作;App/Page/Component 生命周期意识 |
| setData 性能 | 最小化调用次数与载荷(每次 setData 都跨 JS-Native 桥) |
| API Promise 化 | 回调式 wx.* 统一封装成 Promise |

**自带代码模板**:统一请求封装(带 401 刷新重试)、微信支付下单(wx.requestPayment + 订阅消息授权)、性能优化商品页(图片限 5 张懒加载、onShareAppMessage/onShareTimeline 分享配置)。

**四步工作流**:架构配置(路由/tabBar/分包/域名/环境)→ 核心开发(组件库/状态管理/请求层/微信能力)→ 性能优化(启动/渲染/图片/网络)→ 测试与提审(双端真机/合规检查/预判拒审原因)。

**成功指标**(量化):中端安卓启动 <1.5s;主包 <1.5MB;审核一次通过率 ≥90%;崩溃率 <0.1%;DevTools 性能评分 >90/100。

**高级能力**:Taro/uni-app 跨端;视频号/企业微信生态;WebSocket 实时、离线优先、A/B 实验;PIPL 合规、msgSecCheck/imgSecCheck 内容安全、支付服务端验签。

## 内置技能(WorkBuddy 侧,共 5 个)

| 技能 | 触发场景 |
|---|---|
| `wechat-miniprogram` | 小程序框架开发:模板、组件、API、云开发 |
| `tdesign-miniprogram` | TDesign 组件库(60+ 组件、主题定制) |
| `fullstack-dev` | 全栈应用 / REST API / 后端服务 / 前后端集成 |
| `impeccable` | 高质量、有设计感的前端界面(避免通用 AI 美学) |
| `skyline` | Skyline 渲染引擎:组件、动画、路由、样式 |

## 档案内容

| 子文件夹 | 内容 |
|---|---|
| `原版提示词/` | 官方原始 `we-chat-mini-program-developer.md`(v1.0.2,未改动) |
| `移植zcode/` | 暂缺(待移植) |

原版完整 bundle(含上述 5 个技能)在本机两处均有,已核对一致:
`~/.workbuddy/plugins/marketplaces/experts/plugins/we-chat-mini-program-developer/`(镜像)与
`~/.workbuddy/plugins/cache/experts/we-chat-mini-program-developer/1.0.2/`(启用缓存)。

**版本核对记录**(2026-10-29 复核):CDN 同路径仍在发 **v1.0.0 旧版**——与本地 v1.0.2 的全部差异仅为:①CDN 为 LF 换行、本地为 CRLF;②v1.0.0 提示词多一行 `brand-guidelines` 技能声明(该技能从未实际打包,v1.0.2 删除了此漂移引用,与 ui-designer 的技能清单漂移同型)。**本地 v1.0.2 为新版,档案即最新,无需更新。** 结论:CDN 可能滞后于本地启用版本,取件时以版本号高者为准。
