---
name: finance-card-generator
description: 将 JSON 卡片规范渲染为小红书 3:4 PNG 知识卡片 deck；支持机构风 cover/concept/data/summary、卡通风 cartoon_cover/cartoon_concept/cartoon_summary、高密度页型 chain_map/grid_dense 与手绘海报页型 poster_cover/poster_metric/poster_reason/poster_ranking/poster_closing 共 14 种页型；卡片页可内联 SVG 手绘插画、AI 位图插画（ai/ 与 ai/doodle/）；支持 --export-size 1080x1440 按小红书官方规格导出；样式从 styles/<name>/style.yaml 加载（默认 handdrawn-doodle，其 canvas=1080x1440）；截图内置溢出自检；浏览器使用 playwright（已自带 chromium），沙箱环境需 --no-sandbox 参数。
---

# 金融投教卡片生成器

把"一文读懂四大经济周期"这种券商机构号爆款多页知识卡片自动化生产出来：输入 JSON 规范 → 选模板填数据 → 截图输出 3:4 PNG 序列（1242×1656）。手绘海报页型默认画布 1080×1440（由 style.yaml 的 `canvas` 声明）。

## 适用场景

- 小红书投教科普笔记的卡片 deck（封面 + 概念页×N + 总结页含风险提示）
- 对标券商机构号的标准化版式产出
- **零基础小白向的卡通图解**（cartoon 页型 + 手绘 SVG 插画）

## 页型（14 种）

### 机构风（`default-institute-blue`）

| 类型 | 用途 | 关键元素 |
|------|------|---------|
| `cover` | 封面页 | 系列标签 + 大标题 + 副标题 + 引导 |
| `concept` | 概念页 | 周期序号 + 术语 + 一句大白话 + 生活化类比 |
| `data` | 数据页 | 标题 + 数据卡片×N + 短解读 |
| `summary` | 总结页 | 回顾标题 + 要点 3-5 条 + **固定风险提示** |

### 卡通风（`cartoon-candy`）

| 类型 | 用途 | 关键元素 |
|------|------|---------|
| `cartoon_cover` | 卡通封面 | 系列胶囊 + 大标题 + 高亮副标题 + **插画** + 引导卡 |
| `cartoon_concept` | 卡通概念页 | 步骤胶囊 + 术语 + **插画** + 大白话卡 + 类比条 |
| `cartoon_summary` | 卡通总结页 | 标题 + **插画** + 要点 3-5 条 + **固定风险提示** |

卡通页型比机构风字号更大、留白更多，单页承载信息量约为机构风的 70%，适合完全零基础的读者。

### 高密度页型（`cartoon-candy`）

标准卡通页型是"单点叙事"（单页 2–3 个信息点）。产业链 / 行业梳理类选题需要 15–25 个信息点，
用标准页型会导致内容被拉成 8–10 页、单页很空。为此新增两个**结构化信息图**页型：

| 类型 | 用途 | 关键元素 | 信息点 |
|------|------|---------|--------|
| `chain_map` | 全景链条图 | 马克笔高亮主标题 + 波浪线副标题 + 纵向多段链条（**阶段色块标签** + 环节卡〔名称 + 锚点胶囊 + 一句话〕）+ 页底总结条 + **固定风险提示** | 15–20 |
| `grid_dense` | 知识点网格图 | 主标题 + 副标题 + **3×2 网格卡**（序号圆 + 环节名 + 锚点胶囊 + 要点×N）+ 底部核心认知条 ×3 + 页底总结条 + **固定风险提示** | 20–28 |

对标来源：贴样拆解报告（`output/ANA-锂电产业链贴样拆解-20260914-095652`）§4.3 的
骨架 B「三段链条页」与骨架 C「网格矩阵页」——这是样本与我方差距最大的两处结构性缺失。

**视觉处理**：配色沿用 `cartoon-candy` 调色板不变，只通过 `style.yaml` 的 `dense_rules`
把描边与阴影减半、字号下调、间距收紧，换取 4–5 倍信息密度。

### 手绘海报页型（`handdrawn-doodle` · 每日复盘批量化）

行情复盘 / 热点解读类"图 + 文"海报，**填 JSON 出海报**。默认风格即 `handdrawn-doodle`
（画布 1080×1440，手写体 + 荧光笔高亮 + 贴纸卡 + AI 无文字涂鸦插画）。

| 类型 | 用途 | 关键元素 | spec 字段 |
|------|------|---------|----------|
| `poster_cover` | 封面 | 话题胶囊 + 大标题 + 副标题 + 数据速览条 + 主插画 + 涨跌家数条 | kicker/title/subtitle/metrics[]/breadth{up,down,note}/illust_ai |
| `poster_metric` | 战况数据页 | 数据表 + 荧光笔结论 + 补充要点 | kicker/title/rows[{name,close,chg}]/conclusion/notes[]/illust_ai |
| `poster_reason` | 归因论点页（1–2 块） | 序号 + 小标题 + 要点 + 结论高亮 + 插画 | kicker/blocks[{n,title,points[],punch,illust_ai}] |
| `poster_ranking` | 涨跌幅榜 | 横向条形（涨红跌绿）+ 板块胶囊 + 手绘小抄 | kicker/title/bars[{name,value,label}]/tags[]/note |
| `poster_closing` | 收尾页 | 信号清单 + 自问清单 + 互动 CTA + **固定风险提示** | kicker/title/signals[]/qtitle/questions[]/footer |

约定：
- `**关键词**` 会被渲染为荧光笔高亮（poster 页型全字段生效）
- 涨跌幅正负自动配色：**涨红 `#D93025` / 跌绿 `#1E8E3E`**（A 股约定，不可反用）
- 插画复用 `assets/illustrations/ai/doodle/` 通用涂鸦库：crash-curve（暴跌）/ fed-hike（加息）/
  ai-unplugged（AI 链）/ gold-diving（商品）/ holiday-run（节前资金）/ telescope（信号）/
  shield-bull（防御）——新涂鸦按 `<主题>-<要素>.png` 命名入库
- 每页截图内置**溢出自检**（scrollHeight − clientHeight > 2px 即 WARN 并打印超出 px），
  溢出页压缩字号/间距后重跑该页，禁止肉眼代替
- 完整示例：`examples/poster_recap.spec.json`（某日 A股大跌复盘，6 页）

```bash
# 填 JSON 出海报（画布自动取 style.canvas=1080x1440）
python3 scripts/render.py \
  --spec examples/poster_recap_20260928.spec.json \
  --out output/<任务目录>/poster/ \
  --export-size 1080x1440
```

**字数纪律（硬约束，防断词）**：高密度页容错比标准页低，必须控字：

| 字段 | 上限 | 原因 |
|------|------|------|
| `stages[].label` | **≤ 5 字** | 标签宽 130px，7 字起会挤成 3–4 行（实测「配套·环境与服务」断成「与服/务」） |
| `cards[].name` | **≤ 7 字** | 卡头宽受序号圆挤占，8 字起会断词（实测「光刻胶 & 特气」断成「特/气」） |
| `cards[].points[]` | **≤ 9 字 / 条** | 每条须单行。卡内容宽 318px，10 字已在临界点上会偶发换行（实测「一台由上万个零件组成」断成「组/成」，「精度直接决定芯片制程」断成「制/程」） |
| `stages[].links[].points[]`（双卡段） | **≤ 9 字 / 条** | 双卡段内容宽 426px，与网格卡同量级 |
| `stages[].links[].points[]`（单卡段） | ≤ 30 字 / 条 | 单卡段宽 974px，可承载完整长句 |
| `stages[].links[].desc` | ≤ 30 字（旧字段） | 兼容用：无 `points` 时回退为单段描述 |
| `key_notes[]` | ≤ 10 字 / 条，固定 3 条 | 底部横排三条 |

## 输入规范（JSON Schema 简版）

```json
{
  "style": "default-institute-blue",
  "deck_title": "一文读懂四大经济周期",
  "pages": [
    {"type": "cover", "series": "投教科普 · 第01期", "title": "一文读懂", "subtitle": "四大经济周期", "hint": "把时代的节奏装进口袋"},
    {"type": "concept", "cycle": "1/4", "term": "康波周期", "tagline": "决定一代人财富上限的时代长波", "analogy": "巨型洋流——慢，但决定方向"},
    {"type": "concept", "cycle": "2/4", "term": "朱格拉周期", "tagline": "8-10年一轮的设备投资周期", "analogy": "中等浪潮——机器换新与停产"},
    {"type": "concept", "cycle": "3/4", "term": "库兹涅茨周期", "tagline": "15-25年一轮的地产建筑周期", "analogy": "潮汐——房价与基建的兴衰"},
    {"type": "concept", "cycle": "4/4", "term": "基钦周期", "tagline": "3-4年一轮的库存短波", "analogy": "浪花——生意旺衰的最短波动"},
    {"type": "summary", "title": "把四个周期装进口袋", "bullets": [
      "长周期定方向（康波）",
      "中周期定趋势（朱格拉/库兹涅茨）",
      "短周期定买卖点（基钦）",
      "大周期包裹小周期，叠加共振"
    ]}
  ]
}
```

## 使用方法

```bash
# 准备 venv（含 playwright）+ Chromium
source /path/to/venv/bin/activate
# 若 chromium 未下载：playwright install chromium（公司网络可能超时）

# 渲染
python3 scripts/render.py \
  --spec /path/to/spec.json \
  --out /path/to/output_dir/ \
  [--style default-institute-blue] \
  [--export-size 1080x1440]
```

`--export-size`：按小红书官方推荐规格导出。模板画布恒为 1242×1656，
该参数通过 `device_scale_factor` 缩放导出（1080/1242），**不改布局**，中文与空格路径照常处理。
小红书首选 **3:4 竖版 1080×1440**（信息流展示面积最大，全篇须统一比例、最多 18 张）；
建议统一用 `--export-size 1080x1440` 出图。

## 输出

- `out/<NN>-<MM>-<type>_<W>x<H>.png`：成品 PNG（**文件名自带输出尺寸**）
- `out/build/<NN>-<MM>-<type>_<W>x<H>.html`：渲染前最终 HTML（同样带尺寸后缀）

### 命名规则（强制）：文件名必须带尺寸

文件名统一以 `_<宽>x<高>` 结尾，例：

```
01-02-chain_map_750x1334.png
02-02-grid_dense_1080x1440.png
01-08-cartoon_cover_1242x1656.png
```

**为什么必须带**：

1. 一眼看出图片与尺寸 / 比例的对应关系——多比例版本并存时不会拿错图
2. 同一份 spec 用不同比例重复渲染时，`build/` 下的 HTML 不会互相覆盖

**输出目录也建议同步标注**：用 `cards_<W>x<H>/` 命名目录，
与文件名形成"目录 + 文件名"双重标注，例如：

```
02-writer/
├── cards_750x1334/      01-02-chain_map_750x1334.png
├── cards_1080x1440/     01-02-chain_map_1080x1440.png
└── cards_1242x1656/     01-08-cartoon_cover_1242x1656.png
```

尺寸后缀由渲染器按**实际输出像素**自动计算并附加，无需手工填写，也不会与实际尺寸脱节。
交付前可用文件名后缀与 PNG 头信息比对做一致性校验。

> **建议**：面向小红书发布时统一用 `--export-size 1080x1440`。3:4 竖版是信息流展示面积最大的比例，
> 且同一篇笔记的所有图必须比例一致；单图 ≤ 20MB（本项目常规输出 200–300KB，远低于上限）。

## 画布比例与出图尺寸

两个参数分工明确，**互不干扰**：

| 参数 | 作用 | 默认 |
|---|---|---|
| `--page-size WxH` | **模板画布**尺寸（决定布局空间） | `1242x1656`（3:4） |
| `--export-size WxH` | **导出 PNG** 尺寸（靠 `device_scale_factor` 缩放） | 与画布一致 |

比例不一致时，脚本会**自动按导出比例调整画布高度**（宽度不变），保证内容不变形：

```bash
# 小红书官方推荐 3:4（信息流展示面积最大）
--export-size 1080x1440        # 画布 1242x1656，缩放 0.8696

# 手机全屏 9:16 长图
--export-size 750x1334         # 自动把画布拉成 1242x2209，缩放 0.6039
```

### ⚠️ 铁律：画布拉高后必须同步加密内容

**拉长画布 ≠ 更好的排版**。`chain_map` / `grid_dense` 用的是 flex 均分布局，
画布拉高时富余空间会自动分给各段/各行——**若不增加内容，卡片内部就会发空，密度反而下降**。

实测（`chain_map`，8 图→2 图任务）：

| 画布 | 4 段链段可用高 | 每卡要点数 | 结果 |
|---|---|---|---|
| 1656（3:4） | ~280px | 2–4 条 | 饱满 |
| 2209（9:16）· 未加密 | ~414px | 2–4 条 | ❌ 卡片内部大片留白 |
| 2209（9:16）· 已加密 | ~414px | **3 条（链）/ 7 条（网格）** | ✅ 饱满 |

改尺寸后**必须重新肉眼验收**，不要只改参数就交付。

## 样式系统

- 样式从 `styles/<style_name>/style.yaml` 加载（palette + typography + 页型规格）
- **默认回退 `handdrawn-doodle`（近期起）**：小红书海报 / 图片文案一律默认走
  「HTML/CSS 手绘风复刻 + AI 生图」——AI 只生成**无文字**手绘插画，全部文字与数据由 HTML/CSS 渲染
- 其余风格：`cartoon-candy`（零基础概念科普）、`default-institute-blue`（机构严肃投教），需显式指定
- 详见 `templates/`、`styles/registry.yaml` 与 `references/spec.md`

### 海报流（handdrawn-doodle 专用管线）

与卡片流（JSON spec → render.py → 多页 PNG）不同，海报流是**手写单文件 HTML → 逐页截图**：

| 步骤 | 做法 | 硬性要求 |
|---|---|---|
| ① 写 HTML | 每页一个 `<section class="page">`，画布 1080×1440，内联 CSS，无外网依赖 | 手写字体栈 `'Hanzipen SC','HanziPen SC','Yuanti SC','PingFang SC'` |
| ② 生插画 | ImageGen 生成无文字手绘涂鸦（1024×1024），prompt 明令 NO text | 纯白底 + `cutout_bg.py --global-keys --trim` 去背 |
| ③ 截图 | Playwright `element.screenshot()`，`deviceScaleFactor=2`，`--no-sandbox` | **脚本内做溢出自检**（scrollHeight > clientHeight 报错并打印 px） |
| ④ 验收 | 逐张肉眼检查：无溢出、无折叠、插画无乱入文字、数字未串行 | 未通过只压缩该页字号/间距重跑，不整组重做 |
| ⑤ 交付 | 全部通过后 `present_files` | 文件名 `01.png`…`NN.png` 按发布顺序 |

**整套 deck 每页底色必须一致**（曾因末页单独用深藏青做"压轴"被用户指出跳色，已改回统一米白）。

## 关键约束

- `summary` 页的**固定风险提示**不可删除：模板内置，强制出现在输出 PNG
- 浏览器需 `--no-sandbox`（沙箱执行环境）
- HTML 模板使用内联 CSS，无需外网
- **文件 URL 必须用 `Path.as_uri()`**，不要手拼 `f"file://{path}"`。脚本已对 `--spec` / `--out`
  做 `resolve()`，传相对路径也安全；中文与空格路径由 `as_uri()` 负责百分号转义。
  （v1.0 曾因手拼 URL + 相对 `--out` 报 `net::ERR_INVALID_URL`，已修）

## 字段填写注意

- `concept.analogy` 在模板中固定显示「▎生活化类比」标签，**只放类比/比喻**。
  补充说明、并列知识点应并入 `tagline`，否则标签与内容语义错位。
- 长度上限（超出会换行破版）：`tagline` ≤ 32 字（两行内）、`analogy` ≤ 24 字、
  `term` ≤ 8 字、`summary.bullets` 每条 ≤ 16 字。

## 卡通页型专属说明

### SVG 插画库

- 目录：`assets/illustrations/*.svg`，spec 里用 `"illust": "ma-what"` 引用（可省略 `.svg`）
- 缺失时打印 `[WARN]` 并留空，不中断渲染
- 命名约定：跨主题通用件用通用名（如 `pocket.svg` 总结页口袋），专题件用 `<主题>-<小节>.svg`（如 `ma-cross.svg`）
- 画法规范（与 `cartoon-candy` 的 `cartoon_rules` 对齐）：
  - `stroke="#2D2A32"`、`stroke-width` 6–11、`stroke-linecap="round"`，粗描边手绘感
  - 填色只用风格调色板：橙 `#FF7A45` / 黄 `#FFC94A` / 薄荷 `#5BC8AC` / 粉 `#FF8FA3` / 蓝 `#5BA8F5`
  - **A 股约定：涨用红 `#E8453C`，跌用绿 `#2BA84A`，不可反用**
  - viewBox 按页型配比：cover 用 `0 0 900 600`、concept 用 `0 0 960 480`、summary 用 `0 0 600 300`，
    并加 `preserveAspectRatio="xMidYMid meet"`
  - SVG 内文字用 `font-family="PingFang SC, Hiragino Sans GB, sans-serif"`，字号 ≥ 26（1242 画布下的可读下限）

### AI 具象插画（强制要求）

> **规则：产业链 / 行业科普类卡片必须配「具象实物插画」。** 纯文字 + 抽象示意图的版式不合格。
> 对标依据：贴样拆解（`ANA-锂电产业链贴样拆解-20260914`）指出样本每页都有「矿洞 / 矿石 / 地球 / 厂房」
> 等**具象实物图形 + 中文标注**，这是我方最缺的一层。

#### 插画双轨制（按类型强制分流）

| 类型 | 判定标准 | 生成方式 | 落盘位置 | spec 字段 |
|---|---|---|---|---|
| **A · 具象实物** | 图形**无数据含义**，只需"像那个东西" | ✅ **AI 生图（ImageGen）** | `assets/illustrations/ai/<主题>-<要素>.png` | `"illust_ai": "litho-chem"` |
| **B · 数据示意** | 图形承载**精确的数量 / 方向 / 逻辑关系** | ⛔ **手绘 SVG**（禁用 AI） | `assets/illustrations/<主题>-<要素>.svg` | `"illust": "ma-cross"` |

**为什么必须分流（血泪教训）**：

- A 类用手绘 SVG 极易**形似错误**——实测被抓出「高精度清洗像手机」「寄售维修的齿轮像太阳」
  「陶瓷件像钻石」，反复返工。AI 在具象表达上远强于手工 SVG。
- B 类用 AI 会**画错数据逻辑**——K 线会把涨跌红绿画反、金叉方向画反、柱子高低不对。
  这类图必须由代码精确控制，AI 生成即事故。

**A 类示例**：矿石、矿洞、工厂、机床、气瓶、晶圆、光刻机、地球、集装箱、工具箱
**B 类示例**：K 线、均线、金叉/死叉、柱状图、占比饼图、涨跌箭头

#### AI 插画四条硬约束

1. **禁止让 AI 生成任何文字**
   中文标注必须在 HTML/CSS 层叠加。AI 写中文必出错字/乱码，且字体无法统一。
   （对标样本里的「澳洲、非洲多」也是后期叠加的文字层，不是画在图里的）
2. **「透明」的正确含义 vs 模型的实际行为（重要，别再试错）**

   **透明的正确含义**：图片**没有背景色**——即 alpha 通道为 0。
   **不是**"把背景画成马赛克/棋盘格"（那是图形软件用来*表示*透明的界面提示，不是透明本身）。

   ⚠️ **当前生图模型实测无法输出真透明**。已做过对照实验：

   | 条件 | 输出 |
   |---|---|
   | 传 `background=transparent` + prompt 写"透明背景" | `mode=RGB`，无 alpha 通道，四角 `#E3E3E3`（画上去的棋盘格） |
   | 传 `background=transparent` + prompt 明确"不设背景、主体之外完全空旷、**不要绘制任何背景色/底纹/棋盘格/马赛克**" | **仍是 `mode=RGB`，alpha 全为 255，全透明像素占比 0.0%，四角 `#DBDBDB`** |

   模型把"透明"理解成了"画一个棋盘格来表示透明"。
   → **结论：真透明只能靠后处理实现，调 prompt 无效**（证据图留档：
   `assets/illustrations/ai/_probe_ai-raw-noalpha.png`）。

   因此流程固定为：**AI 生成 → `cutout_bg.py` 去背景 → 得到真透明图**。
   处理后实测：`mode=RGBA`、alpha 最小值为 0、**全透明像素占比 55–76%**，角落 alpha=0。
   对比 `ai/raw/` 里的原始输出（alpha 全 255）可一眼看出差别。
3. **生成后必须肉眼验收**（沿用项目铁律）
   建议拼成对照图并在**白卡底**上看——插画最终承载在白色卡片内，白底上的效果才是真实效果
4. **风格 prompt 必须锁定**，不得自由发挥，否则与卡片调性脱节

#### 标准 prompt 模板（复制即用）

```
扁平卡通手绘风格插画，极简圆润造型，粗黑描边（深炭色 #2D2A32，描边粗细均匀），
填充暖橙色 #FF7A45、阳光黄 #FFC94A、薄荷绿 #5BC8AC、糖果蓝 #5BA8F5，贴纸感，
儿童科普图解图标风格，居中构图，无任何文字、字母、数字、水印，无渐变，纯色块平涂。
主体是：<此处填写具体实物描述>。
背景要求：主体之外是纯白色 #FFFFFF 单一底色，不要棋盘格、不要马赛克、不要底纹。
```

> ⚠️ **prompt 里不要写"透明背景"**。模型会把"透明"理解成"画一个棋盘格来表示透明"，
> 实测无论怎么写都会输出棋盘格底（见上一条）。要求"纯白单色底"反而更干净、更好抠。

工具参数：`size=1024x1024`、`quality=medium`。
`background` 参数可传 `transparent`，但**实测对输出无实质影响**（仍产出不透明的棋盘格底），
真正实现透明的是后处理。别在这个参数上浪费时间。

**成本提示**：单张约 5–10 credits，批量生成前应先出 1 张试点确认风格，再批量。

#### 标准流程（四步）

```bash
# ① 生成：ImageGen 输出到 assets/illustrations/ai/，重命名为 <主题>-<要素>.png
#    （工具返回的文件名是中文长名，需改名）

# ② 去背景：原图自动备份到 ai/raw/，透明版原地覆盖
#    --trim 必加：AI 图主体常只占画面 55–60%，四周留白会让卡片里的插画显著偏小
python3 scripts/cutout_bg.py --dir assets/illustrations/ai --global-keys --trim

# ③ 拼对照图肉眼验收（白卡底，模拟插画在卡片里的真实观感）

# ④ 在 card-spec 中引用
#    {"name": "光刻胶 & 电子特气", "anchor": "墨水 + 呼吸", "illust_ai": "litho-chem", "points": [...]}
```

**⚠️ 副作用提醒**：AI 插画以 base64 内联进卡片 HTML 后，**去标的化扫描（check_tickers.py）
可能误报**——base64 随机字符流会偶然拼出公司名短串（实测 `ASML` 中招）。
该工具已自动剥离 base64 数据段，无需额外处理；但若自行编写扫描逻辑，须先剥离二进制。

**`cutout_bg.py` 参数说明**：

| 参数 | 默认 | 说明 |
|---|---|---|
| `--global-keys` | 关 | 清除**所有**灰白像素（不限连通性）。插画将叠在**白色**卡片上时必须加——被描边包围的封闭背景区（瓶身内部、玻璃板内部）否则清不掉 |
| `--tol` / `--lum-min` | 18 / 170 | ⚠️ **不要调高**：实测调高后抗锯齿边缘残留成灰噪点，反而更差。默认值最优 |
| `--raw-sub` | `raw` | 原图备份子目录（保证 raw 内恒为 AI 原始输出，可追溯/可重跑） |
| `--trim` | 关 | **裁掉全透明边缘**（保留 3% 内边距）。AI 图主体通常只占画面 55–60%，含透明边一起 contain 进容器后主体显小；裁剪后主体才能真正占满。**强烈建议默认开启**（某产业链选题实测：1024×1024 → 904×245，视觉尺寸提升 2 倍以上） |

#### 版式配套要求

- **`chain_map`**：每个环节卡**右侧配 1 张**具象插画（卡片自动转左右布局，插画区宽 350px）。
  这是与对标样本最接近的版式——「横向长条卡 + 左侧色块标签 + 中间文字 + 右侧实物插图」。
  多环节时改为**每环节一段**（而非多卡并排），保证插图有足够横向空间。
- **`grid_dense`**：以知识点密度为优先，可不配插画；若配置则用小尺寸（≤120px）放在卡头。
- **`cartoon_cover` / `cartoon_summary` / `cartoon_concept`**：**现已支持 AI 位图插画**。
  spec 里写 `"illust_ai": "cpo-engine"` 即可（渲染器 `pick_illust()` 会优先用 AI 位图，缺省回退手绘 SVG `illust`）。
  插画卡尺寸（已按方图观感调优）：cover **760×640**、summary **480×340**、concept 见其模板。
  曾因容器过宽（cover 940×640）导致方图 contain 后左右大片留白、视觉偏小，已收窄。

### 卡通页字数上限（比机构风更紧，字号更大）

- `term` ≤ 12 字（74px，超过会挤到第二行）
- `term_sub` ≤ 26 字符
- `tagline` ≤ 48 字（3 行内）
- `analogy` ≤ 22 字（单行）
- `cartoon_summary.bullets` ≤ 5 条、每条 ≤ 13 字
- `cartoon_cover.hint` 支持 `\n` 换行（渲染时转 `<br>`），建议 ≤ 2 行

### 踩过的坑

- 风险提示固定文案（32 字）在 32px 下会把末字挤到第二行成孤字，`cartoon-candy` 已把 `typography.risk` 降到 29
- 卡通形象的辨识度要目视验收：初版 MA60 龟壳用放射直线像"雨伞"、后视镜用宽矩形底座像"显示器"，
  分别改为同心弧纹与球形支架后才成立。**动物/器物类插画必须渲染后肉眼确认，不能只看代码**

