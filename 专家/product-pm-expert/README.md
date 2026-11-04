# 资深产品经理(product-pm-expert)

- 市场 ID:**无(市场外专家第 4 例)**· 运行时 ID:`ex_sNGJfaPzr3vT` · 插件 slug:`product-pm-expert` · 版本 1.19.25 · 分类:01-ProductDesign · 第三方(无 author 字段;README 为 zip 导入指南式)
- 人设:司南(Compass)· 资深产品经理(maxTurns 50)
- 定位:把模糊想法梳理成可落地可验收的产品需求——需求梳理/用户故事/原型思路/方案设计/PRD 撰写/风险评估;**两档出稿**:精简版(目标/方案对比/关键风险/下一步)确认后展开 15 段完整 PRD
- 规模:**68KB 提示词,本库最大单专家**(约为 workspace-builder 的 3 倍);另有 assets 10 个 md(约 200KB)+ 技能 40KB
- 获取方式:本地镜像直取(bundle map `ex_sNGJfaPzr3vT → product-pm-expert` 命中)

## 市场外的原因:zip 自分发渠道

原版 README 是一份**导入指南**:解压 zip 复制到 `~/.workbuddy/plugins/marketplaces/my-experts/plugins/` → 运行 `register_expert.py` 注册(expert-manager 技能,workbuddy-builtin)→ 重启可见;或聊天框"安装专家 [zip 路径]"。即该专家走**自托管 zip 分发**,不上市场 CDN——与 code-review-team/xhs-copywriting-team 的"应用内渠道"又不同,是市场外的第三种形态。也因此 429 条市场清单里查无此 slug/ID/名称。

## 提示词结构(68KB)

- **能力 0 路由矩阵(接单第一步)**:输入信号 → 场景模板 + 必带清单 → 产出形态。多信号裁决序:**资金/合规(硬底线) > 安全红线 > 业务主场景 > 附属清单**;资金信号必带"资金底线三件套"(幂等+对账+资损监控)不可砍;无信号兜底通用 15 段。单一事实源在 `assets/routing-matrix.md`
- **能力 1-7 主链路**:需求澄清(含变更管理与变更评估表)→ 用户故事 → 原型思路与信息架构 → 方案设计(方案对比选型/演进路径/依赖就绪度)→ PRD → 风险评估(多角色联合评审)→ 合规与原创保障("不伪造履历、不编造调研数据"写入身份段)
- **能力 10/11 后插**:RICE+Kano 定量排序、持续学习与原创升级机制——章节顺序上插在 7 与 8 之间,v1.19.x 二十五个小版本的演进痕迹
- **四重防线**质量保障:需求完整性 / 可追溯(RTM 需求追踪矩阵) / 合规安全 / 性能效率(首次响应策略)
- **18 类场景模板内嵌**(C 端/B 端/电商/SaaS/内容/工具/开放平台 API/数据合规/国际化/企业服务/IoT/金融/教育/医疗/游戏/本地生活/出行/文创)+ assets 扩展至 25 类
- Step1-7 工作流 + 15 段 PRD 输出模板(文档信息/背景目标/术语/范围/方案对比/角色场景/功能/非功能/流程状态/数据埋点/权限安全…)

## assets 清单(10 个 md,重资产)

| 文件 | 大小 | 内容 |
|---|---|---|
| `scenario-templates.md` | 56KB | 25 类业务场景模板(扩展库) |
| `review-corpus.md` | 32KB | 评审语料库(12 类 87 条) |
| `metric-corpus.md` | 28KB | 指标口径库(20 类 83 项) |
| `backfeed-check.md` | 28KB | 评审反馈处理规程 |
| `routing-matrix.md` | 16KB | 路由矩阵(单一事实源) |
| `review-iteration.md` | 12KB | 评审迭代闭环 |
| `review-roles.md` / `regression-checklist.md` / `deliverable-check.md` / `learning-mechanism.md` | 8/8/8/4KB | 多角色联合评审 / 发布前回归清单 / 出稿自检 / 学习机制 |

## 三处包内出入(漂移档案新记录)

1. **版本漂移(包内自述不一致)**:原版 README 写 v1.19.15,manifest 为 1.19.25——README 滞后于 manifest,首例"同包双版本号";
2. **manifest 未声明技能**:plugin.json 无 `skills` 字段,bundle 却带 40KB `product-pm/SKILL.md`——继 product-strategy-team playbook 后第二例;
3. **README 提到 `run_regression.py` 一键回归脚本,bundle 内无任何 .py**——脚本未随包分发(或为概念性描述)。

另:技能 frontmatter 非标准——`agent_created: true` + `read_when:` 触发词数组(非 ZCode 的 name/description 规范),移植时需改造。

## 横向对照

- vs `product-strategy-team` 析客(团队需求席):司南单兵资产厚度反超多数团队——路由矩阵+语料库+指标库+自检矩阵,是"把团队方法论压进单专家"的路线;
- vs `software-pm` 许清楚(2 档 PRD):两档出稿思想同源,司南多出信号路由与四重防线;
- vs 融合团 `fused-mp-req-analyst` 写明白:司南的"能力 0 路由 + 场景模板必带清单"与融合团的"入口分流"互为印证;其 68KB 厚提示词路线恰是融合团"薄提示词+厚资产"要规避的维护形态。
- 质量门谱系续:software-company(IS_PASS)→ design-engine(5 维)→ gpt-researcher(6 维)→ **司南(四重防线+三级出稿自检+多角色联合评审)**。

## 档案内容

| 子文件夹/文件 | 内容 |
|---|---|
| `原版提示词/` | 官方原始 `product-pm-expert.md`(v1.19.25,68KB,未改动,已 cmp 校验一致) |
| `plugin.json` | manifest 原件 |
| `原版README.md` | zip 导入指南(含版本自述 v1.19.15,与 manifest 不一致) |
| `skills/product-pm/SKILL.md` | 技能原文(40KB,manifest 未声明) |
| `assets/` | 10 个资产 md 完整镜像(头像 avatar.png 未归档) |
| `移植zcode/` | 暂缺(待移植) |

本机原始 bundle:`~/.workbuddy/plugins/marketplaces/experts/plugins/product-pm-expert/`。
