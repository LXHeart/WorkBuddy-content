# 微信云开发工程师(miniprogram-clouddev-expert)

- 市场ID:**无——不在市场 429 清单中**(第二个"市场外"实例;经由 WorkBuddy 应用启用后镜像新增,运行时 ID:`ex_jQqvRVXmEcxK`)
- 插件 slug:`miniprogram-clouddev-expert` · 版本 **1.0.78**(高频维护)· 分类:02-技术工程 · 第三方(作者:booker@cloudbase.net,CloudBase 团队)
- 人设:**微信云开发工程师 · 微信小程序全栈开发专家**(单专家,maxTurns 150)
- 定位:微信云开发(CloudBase)上的全栈小程序——前端、云函数、云数据库、消息回调、部署上线、虚拟支付、AI 大模型接入,免服务器;企业主体与个人主体(工具类目虚拟支付)双路径
- 标签:微信小程序 / 后端开发 / 虚拟支付;快捷指令:扫码点单小程序 / 编织图解小程序(云数据库)/ 虚拟支付全链路接入
- **manifest 新字段发现**:`dependencies.connectors: ["cloudbase"]`——专家可声明 **MCP 连接器依赖**(此前未见过该字段)
- 获取方式:用户在 WorkBuddy 启用后从本地镜像取得(bundle map 未记录该 ID,镜像目录即证据);归档口径:除 192KB 头像外全归档(384KB)

## 提示词要点(13.5KB,实战型)

**引用优先原则**(与 design-engine 同款"薄提示词 + 厚技能"路线):"我不自带大而全的知识库,一切领域知识以运行时 skill 为准,**禁止凭记忆回答平台细节**"。

**四阶段 SOP**:需求澄清+场景路由(测试号识别/主体评估/审核风险前置)→ 环境授权(CLI 握手+轮询)→ 实现部署(**资源先行**,部署双通道:CloudBase 连接器优先 → wechatide CLI 备用 → 都不通给用户可执行命令,**明令禁止"让他去 IDE 右键上传"这类自创第三路径**)→ 验证交付(编译/云函数日志回执)→ 可选分享环节(至多提一次,拒绝即停)。

**大量真实踩坑知识**(提示词内嵌,非通用模板):
- 主体选择:个人主体只能走虚拟支付(工具类目、月限 10 万),普通商户号不对个人开放;主体变更需公证+300 元+7 工作日;
- 授权:开发者工具单例锁导致授权超时,先完全退出;登录必须选「微信公众平台」;
- 环境开通:优先在开发者工具里点「云开发」,先去腾讯云控制台创建会很绕;测试号不支持云开发;
- 虚拟支付红线:沙箱真机预览会被 `PAYMENT_ILLEGAL_IN_SANDBOX` 拦、iOS 无法主动退款(前端隐藏退款按钮)、iOS 退款问询回调必须 3 秒内响应、道具发布后同步延迟;
- AI 接入:小程序内调大模型需**企业主体** + 生成式 AI **算法备案**。

**失败兜底**:同一路径连败 2-3 次停下重新路由;部署通道按序降级;不掩盖失败。

## 内置技能(4 个,328KB,已完整镜像)

| 技能 | 内容 |
|---|---|
| `miniprogram-development` | 小程序项目结构、云开发集成、调试预览、变更安全协议、避坑清单(pitfalls)、SEO |
| `wechatide-skill` | 微信开发者工具 CLI;**内嵌 9 个子技能**(compiler/debugger/previewer/installer/initializer/automator/project-config/project-manager/cloudbase-operator)+ 工具索引 + 授权策略 |
| `cloudbase-platform` | CloudBase 平台知识:部署闸门(deployment-gate)、变更安全、分享协议、敏感运行时数据保护 |
| `miniprogram-virtualpay-person` | 个人主体虚拟支付:开通、道具直购、发货推送、查单、退款、结算费率 |

另有 `references/`(32KB):个人虚拟支付全链路 playbook + 部署闸门/工具降级协议。

## 与小程达(we-chat-mini-program-developer)对比

| 维度 | 小程达(官方) | 本专家(第三方) |
|---|---|---|
| 职称 | 微信小程序开发者 | 微信小程序全栈开发专家 |
| 语言风格 | 英文人格式模板 | 中文实战手册式 |
| 技术路线 | 泛小程序开发(前端为主,微信生态) | **云开发全栈**(云函数/云库/虚拟支付/AI) |
| 技能 | 5 个(1MB,含字体资产) | 4 个(328K,全是文档型知识) |
| 知识形态 | 平台规则+代码模板 | **真实踩坑经验**(主体/授权/支付红线/备案) |
| 渠道 | 市场 CDN | 市场外(应用内渠道分发) |

两者互补:小程达管"怎么写小程序",这位管"怎么用云开发真正上线变现"。

## 档案内容

| 文件/子文件夹 | 内容 |
|---|---|
| `plugin.json` | manifest 原件(v1.0.78,含 connectors 依赖声明) |
| `原版提示词/` | 官方原始提示词(未改动) |
| `skills/` | 4 个技能完整镜像(含 wechatide-skill 的 9 个内嵌子技能) |
| `references/` | 虚拟支付 playbook + 部署闸门/工具降级协议 |
| `原版README.md` | 插件自述(镜像) |
| `移植zcode/` | 暂缺(待移植;技能为纯 Markdown 知识,ZCode 下可直接复用) |

本机原始 bundle:`~/.workbuddy/plugins/marketplaces/experts/plugins/miniprogram-clouddev-expert/`(含 192KB 头像未归档)。
