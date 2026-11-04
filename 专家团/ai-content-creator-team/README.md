# 内容创作专家团(ai-content-creator-team)

- 市场ID:`AiContentCreatorTeam`(运行时 ID:`ex_72Rk27KEibdA`)· 插件 slug:`ai-content-creator-team` · 版本 1.0.0 · 分类:06-内容创作 · 官方出品(isOPC,WorkBuddy团队)
- 主理人:`ai-content-creator-team-lead` 司远 · 创意总监/创意制片人(maxTurns 150)
- 定位:AI 驱动的多模态内容生产团队——创意策划、文案、视频生成、图片设计、精修合成、素材改编,从创意到成品全覆盖
- 标签:创意策划 / AI视频与图片 / 精修合成
- 获取方式:CDN 直拉(本机无包)
- **市场元数据漂移(第 4 例,新方向)**:市场条目列 **7 名成员**,多出一位"策凌 · 创意策划师(creative-strategist)"——但 manifest `teamInfo`(5 成员)、bundle 文件、主理人提示词(0 次提及)三方一致为 **6 人**;CDN 上 `creative-strategist.md` 返回 NoSuchKey。属"市场多列了已下线成员"的陈旧数据

## 团队构成(实际 6 人,三组)

| 组 | Agent ID | 花名 | 职责 |
|---|---|---|---|
| 主理人 | `ai-content-creator-team-lead` | 司远 | 需求拆解、模型选型、编排汇编、质量把控 |
| 文案创作组 | `copywriter` | 笔澜 | 长文/短文案/视频脚本/营销文案/SEO |
| 内容生成组 | `video-generator` | 维欧 | 文生视频/图生视频/人物视频/特效视频/Prompt 工程 |
| 内容生成组 | `image-creator` | 珀西 | 文生图/图生图/批量生成/平台尺寸适配 |
| 后期制作组 | `video-editor` | 柯立 | Track 结构剪辑、拼接转场、字幕水印、滤镜 |
| 后期制作组 | `content-adapter` | 艾达 | 视频理解(YT-VITA)、精彩片段、视频翻译(声纹克隆+唇型同步)、多媒体合成、本地 ffmpeg+whisper 预处理 |

## 编排设计(主理人提示词要点,18.5KB)

**多模态工具清单直接写进主理人提示词**(成员调度依据):4 个视频模型(HY-Video-1.5 文生/图生、YT-Video-2.0 图生、YT-Video-HumanActor 单照驱动人像、YT-Video-FX 特效)+ 2 个图像模型(HY-Image-V3.0 80B、HY-Image-Lite)+ 1 个理解模型(YT-VITA)+ ImageGen/ImageEdit;另配**模型选型快速决策表**(需求场景 → 模型 → 成员)。

**任务分配预检(CRITICAL)**——专治"误派":带误派警告的能力匹配速查表(写文章≠派 image-creator、要脚本文本≠派 video-generator);能力不匹配**禁止派发**直接告知限制;模糊意图先确认。

**六条预设工作流**:①短视频流水线(可选先出关键帧→图生视频,可选后期)②图文批量生产 ③视频+图文混合(注意图生视频依赖不能全并行)④视频翻译本地化 ⑤文章+配图(copywriter 出稿带配图建议→可选 image-creator)⑥脚本→关键帧→视频→后期一条龙。

**图生视频优先策略**:用户无素材时优先"先生成关键帧图片→再图生视频"(质量与可控性优于纯文生视频)——领域经验写进编排规则。

**异常处理**:成员 >10 分钟未回传主动通报、>15 分钟视为失败;成员报告超出能力范围**禁止重派同一任务**、立即终止任务线给替代建议。

铁律同款(TeamCreate 仅主理人/消息中转/成员结论为准)。**注意内部矛盾**:「子任务命名(CRITICAL)」要求 `name = Agent ID 禁止中文`,而「协作规则 #5」又说 name 传中文角色名——同一提示词自相矛盾(code-review-team 也有类似问题),移植时统一用 Agent ID。

## 内置技能(manifest 声明,已镜像)

| 技能 | 内容 |
|---|---|
| `ai-content-production` | AI 多模态内容生产知识包:基于 HY-Video/YT-Video/HY-Image/YT-VITA/ImageGen/ImageEdit 的视频生成、图片创作、视频编辑、素材改编完整知识体系 |

## 横向定位

已逆向 6 个团队中唯一的**多模态媒体生产**团队:编排逻辑与前几队同构,特色在于 ①主理人内嵌完整模型选型表 ②"误派预检"机制 ③图生视频优先等领域策略 ④超时分级(10/15 分钟)。移植 ZCode 的关键差异:媒体生成依赖 WorkBuddy 内置工具(HY/YT 系列模型、ImageGen 等),ZCode 下需替换为等价的媒体生成能力(如 mmx-cli)或降级为"出 Prompt + 指引"。

## 档案内容

| 文件/子文件夹 | 内容 |
|---|---|
| `plugin.json` | manifest 原件(v1.0.0) |
| `原版提示词/` | 6 个角色官方原始提示词(CDN 下载,未改动;creative-strategist 不存在于 CDN,详见上方漂移记录) |
| `skills/ai-content-production/SKILL.md` | 声明的团队技能(镜像) |
| `移植zcode/` | 暂缺 |

CDN 原始位置:`https://acc-1258344699.cos.accelerate.myqcloud.com/workbuddy/expert-marketplace/plugins/ai-content-creator-team/`
