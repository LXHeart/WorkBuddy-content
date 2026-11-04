# 小红书文案专家团(xhs-copywriting-team)

- 市场ID:**无——不在市场 429 清单中**(第三个"市场外"团队;CDN 上该 slug 404,纯应用内渠道分发,经 WorkBuddy 启用后取得)
- 运行时 ID:`ex_Mkzhk3SR5uJO`(bundle map 映射确认)· 插件 slug:`xhs-copywriting-team` · 版本 **1.8.0**(高频迭代)· 分类:06-内容创作 · 第三方(作者:大厂FDE,manifest displayName 就叫"大厂FDE")
- 主理人:`xhs-copywriting-lead` 沈知衡 · 首席内容官(maxTurns 180)
- 定位:小红书内容全流程——种草笔记、爆款标题、封面设计、选题对标、**合规把关**;以**证券内容**为成熟落地场景,**架构支持可插拔行业扩展**(美妆/母婴/职场等)
- 标签:创意策划方向;典型链路:选题(scout)→写作(writer)→复盘(analyst)→对标(bench)
- 获取方式:用户在 WorkBuddy 启用后从本地镜像取得;归档口径:除 1.6MB 头像外**全部归档**(484KB:提示词/4 技能/行业资产/风格包/LICENSE/setting)

## 团队构成(5 人)

| 角色 | Agent ID | 花名 | 职责 |
|---|---|---|---|
| 主理人(lead) | `xhs-copywriting-lead` | 沈知衡 | 需求拆解、初始化确认、模板/风格决策、汇编与合规复核 |
| 行业资讯研究员 | `xhs-copywriting-scout` | 陆闻远 | 行业信号/热点选题(联网检索)、合规预筛 |
| 内容主编 | `xhs-copywriting-writer` | 苏文昭 | 笔记生成/改写、标题生成与评分、封面、违禁词自查 |
| 内容数据分析师 | `xhs-copywriting-analyst` | 林澈 | 阅读/互动/转化归因、账号诊断、策略优化 |
| 竞品研究员 | `xhs-copywriting-bench` | 周明鉴 | 对标账号爆款六维拆解、风格模板库、素材获取 |

## 编排设计(主理人提示词要点,13.8KB)

**① 可插拔行业包机制(本团队最独特的架构)**:`assets/industries/registry.yaml` 注册行业,每行业一个配置包(`profile.yaml` 行业画像 / `topics.yaml` 选题库 / `compliance.yaml` 行业红线 / `templates/` 行业模板);主理人把**行业 ID** 随任务下发,成员按行业加载合规包、模板路由与画像。当前仅证券包落地,扩展新行业只需加配置不改提示词。

**② 初始化强制弹窗确认**:未明确指定时必须先确认行业/选题方向/输出格式(卡片 3:4 / 海报流 / 纯文字 / 图文混排 + 风格),不得擅自假设。

**③ 四条工作流**:WF0 环境预检与账号定位(四要素:赛道/人设/人群/变现,说不清就派 analyst 反推)→ WF1 内容选题流(scout 出选题**带建议模板**→模板歧义先确认→writer 动笔)→ WF2 数据复盘流(analyst 归因→writer 出下一批)→ WF3 对标拆解流(bench 六维拆解→writer 优化模板)。

**④ 两层模板路由**:通用模板(好物测评/干货教程)+ 行业模板(证券:K线/产业链),`route.py --industry` 语义自动判定,`need_confirm` 时主理人负责向用户确认;**模板显示名唯一来源是两处 registry,汇编时禁止改写**;所有产出开头标注「本次使用模板:×」。

**⑤ 两层合规红线(铁律)**:通用(广告法绝对化用语、收益承诺零容忍)+ 行业(证券:**不荐股**/不给目标价点位、每篇必附固定风险提示、引流仅限资料包);违规产出**打回重做,不得带病汇总**。

**⑥ 素材库与授权三态**:用户素材两级分类管理(`materials.py list/add/scan`);授权分 自有/已授权/**待确认——禁止进入任何产出**;品牌资产(logo/简介)只原样引用禁止改写。

**⑦ 运维级落盘纪律(同类团队最细)**:任务产物强制隔离到 `output/{任务名}-{时间戳}/`(00-brief→各阶段→99-summary);`tmp/raw` 与 `tmp/drafts` **永久保留**(数据快照与不可再生源数据),`tmp/build` 可清理且清理前须验证可再生成;删除一律走废纸篓**严禁 rm -rf**;**产物文件名强制带尺寸后缀** `_<宽>x<高>` 并终审核对。

**⑧ 带日期的沉淀规则**:如「视觉/风格分叉决策规则(2026-09-28 沉淀)」——新风格需求禁止直接动手,先做适配性分析(AI 生图对中文长句/大段数字易错字,财经数据错一位即事故)→给 2-3 个方案选择题→先样张后量产+脚本溢出自检+逐张肉眼验收。把运营教训固化进提示词,与 code-review-team 的记忆系统异曲同工。

铁律同款,且 `name = Agent ID` 规则正确(无前两队的中文命名矛盾)。

## 内置技能(4 个,336KB,已完整镜像)

| 技能 | 内容 |
|---|---|
| `xiaohongshu-write` | 写作主技能:平台规则(platform-rules.md)、模板路由 route.py、改写规则、笔记报告脚本 |
| `topic-scout` | 选题侦察(topic_scout.py 脚本) |
| `finance-card-generator` | **金融卡片生成器**:14 个 HTML 模板(封面/概念/数据/产业链/榜单/复盘…)+ 手绘 SVG 插画库 + render.py 渲染 + cutout_bg.py 抠图 |
| `sec-compliance-check` | 证券合规检查:redline-lexicon.yaml 红线词典 + check.py / check_tickers.py(带自测) |

另有 `assets/`(证券行业包 + 通用笔记模板)与 `styles/`(3 套风格:手绘涂鸦默认/卡通糖果/机构蓝)。

## 横向定位

"厚资产"路线的又一实例,但资产形态三合一:**配置(行业包 YAML)+ 脚本(路由/合规/渲染)+ 素材(SVG/模板/风格包)**;其可插拔行业包、素材授权三态、运维级落盘纪律均为全市场孤例。与已建档内容向团队互补:ai-content-creator-team 管"多模态生成",本团管"垂直行业的合规内容运营"。移植 ZCode:脚本与 YAML 资产可直接复用,联网选题检索映射为 WebSearch。

## 档案内容

| 文件/子文件夹 | 内容 |
|---|---|
| `plugin.json` | manifest 原件(v1.8.0) |
| `原版提示词/` | 5 个角色官方原始提示词(未改动) |
| `skills/` | 4 个技能完整镜像(含脚本/SVG/HTML 模板) |
| `assets/` | 证券行业配置包 + 通用笔记模板(镜像) |
| `styles/` | 3 套风格包 + registry(镜像) |
| `LICENSE` / `setting.json` / `原版README.md` | 原件(镜像) |
| `移植zcode/` | 暂缺 |

本机原始 bundle:`~/.workbuddy/plugins/marketplaces/experts/plugins/xhs-copywriting-team/`(含 1.6MB 头像未归档)。
