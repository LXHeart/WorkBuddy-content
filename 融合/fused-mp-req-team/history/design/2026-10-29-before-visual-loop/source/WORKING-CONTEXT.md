# 工作共识

适用项目：本目录的小程序需求与原型融合专家团设计。
当前目标：完善可移植的团队提示词和配套规范；本项目不是实际小程序需求，不虚构业务 PRD 或原型。

## 个人协作偏好

| ID | 当前偏好 | 适用范围 | 依据 |
|---|---|---|---|
| H-01 | 需求梳理充分沟通，可借助 grill me 深入追问，避免需求走偏 | 本使用者的需求梳理协作；不硬编码给其他用户 | D-U02 |
| H-02 | 最新文档和原型保持完整干净，变化另存专门目录 | 本团队生成的需求与原型 | D-U04 |
| H-03 | 讨论单功能时少读无关需求，以主文档索引与功能子文档节省上下文 | 需求组织与读取 | D-U05 |
| H-04 | 保存每项决定和沟通简介，沉淀个人/项目习惯，避免压缩丢细节 | 本项目记录及团队的持续记录机制 | D-U06 |

## 项目习惯

| ID | 当前约定 | 依据 |
|---|---|---|
| P-01 | 保留开发前边界；档案已安装到本机 ZCode 用户级（入口技能 + 5 成员 agents），服务边界仍止于开发前 | 初稿 Q1/Q3，D-I01/D-I03、D-U07 |
| P-02 | 5 位专业成员加主理人，分析师兼具调研模式 | D-A01 |
| P-03 | 当前 README、提示词与配套规范为唯一有效设计；旧稿和过程进 history | D-U04、D-A02 |
| P-04 | 外部原版专家/专家团档案只读，引用其机制并重新设计 | 仓库 AGENTS.md / README.md |
| P-05 | 记录留在本项目；跨项目复用个人习惯先核对，不自动改全局记忆 | D-A03 |

## 当前关键决定索引

| D-ID | 生效结论简述 | 当前权威位置 |
|---|---|---|
| D-U01 | 按整体评审建议优化 | 提示词设计稿及 references |
| D-U02 | 深度沟通与 grill me 可选接入 | references/discussion.md |
| D-U03 | 扩展查看其他本地专家团的可借鉴方法 | references/sources.md |
| D-U04 | 唯一完整当前稿、独立历史目录 | references/documents.md |
| D-U05 | 主文档索引 + 功能子文档，按需读取 | templates/prd.md、templates/feature.md |
| D-U06 | 全量决定与逐轮摘要，加工作共识恢复入口 | references/continuity.md |
| D-A01 | 保留现有 6 人骨架，新增能力不额外增席 | README.md |
| D-A04 | 质量结论与修订预算分离，保留未验证状态 | references/review.md |
| D-U07 | 已安装 ZCode 用户级（fused-mp-req-team 技能 + 5 agents），真实运行实测待做 | 移植zcode/安装说明.md |

## 当前未决与依赖

没有阻塞本轮档案修改的业务选择。安装已完成静态核验（链接 0 MISS、frontmatter 一致）；**新会话内的真实运行实测未做**（技能触发、Agent 派发、子代理读包内规范、跨会话恢复），试跑场景见 history/reviews/2026-10-29-design-validation.md 的"仍待真实环境验证"节。

## 产物与恢复指针

- 当前入口：[README](README.md)、[主理人](提示词设计稿/mp-req-lead.md)。
- 全量决定：[决定台账](history/decisions.md)。
- 沟通摘要：[设计优化会话](history/conversations/2026-10-29-design-refinement.md)、[ZCode 安装会话](history/conversations/2026-10-29-zcode-install.md)。
- 修改记录：[设计变更](history/design-changes.md)。
- ZCode 安装快照与适配说明：[移植zcode](移植zcode/安装说明.md)；生效文件在 `~/.zcode/skills/fused-mp-req-team/` 与 `~/.zcode/agents/fused-mp-req-*.md`。
- 已保存到：C-03；用户决定 D-U01 至 D-U07；授权设计决定 D-A01 至 D-A04。
- 未完成验证：新会话内技能触发与成员派发的真实运行未试跑；宿主浏览器/检索能力按 runtime 现场核验。
- 下一步：新开 ZCode 会话用 /fused-mp-req-team 或自然语言触发试跑一轮小需求，按验证文档记录结果；按用户下一次反馈局部调整。
