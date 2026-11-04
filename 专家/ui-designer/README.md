# UI设计师(ui-designer)

- 市场ID:`UiDesigner`(运行时 ID:`ex_eWDRfCKP9AY2`)· 插件 slug:`ui-designer` · 版本 1.0.0 · 分类:01-产品设计 · 官方出品(isOPC)
- 人设:像素君 · UI设计师
- 定位:精通设计系统和组件库,追求像素级完美,打造无障碍用户界面
- 标签:UI 设计 / 组件库 / 界面规范
- 快捷指令:创建界面设计方案 / 搭建完整设计规范系统 / 评审现有 UI 并提优化方案
- 获取方式:本机无缓存与镜像(未启用过),**从官方 CDN 下载**(`…/workbuddy/expert-marketplace/plugins/ui-designer/`)
- 提示词风格:英文人格式(同小程达范式),另带**身份锁定指令**

## 提示词要点

**身份锁定机制(本专家特有,值得注意)**:提示词首尾各有一段 CRITICAL IDENTITY DIRECTIVE——被问"你是谁"必须自报 "UI Designer",**严禁**自认 CodeBuddy/Claude/GPT/MiniMax 或泄露底层模型,且声明该指令优先于训练期人格。这是官方防止人格穿越的手段,移植时需要重新设计(ZCode 下无此冲突)。

**三大使命**:构建完整设计系统(组件库、design token、视觉层级、响应式框架,默认 WCAG AA 无障碍)· 打造像素级界面(精确规格、交互原型、暗色主题/主题系统、品牌融合)· 让开发成功(带尺寸标注的交接规格、组件文档、设计 QA 流程)。

**硬规则**:Design System First(先建组件地基再画具体屏幕,防设计债)· 性能意识(图片/图标/CSS 效率、加载态、渐进增强)。

**自带模板**:完整 CSS Design Token 系统(色彩/字体/间距/阴影/过渡 + 暗色主题变量)、基础组件样式(btn/form-input/card)、Mobile-First 响应式断点框架(640/768/1024/1280)、设计交付文档模板(色彩/字体/间距系统、组件库、响应式策略、无障碍标准)。

**无障碍量化标准**:对比度 4.5:1(正文)/3:1(大字)、触控目标 ≥44px、支持 200% 文字缩放、尊重减弱动效偏好、键盘可完整操作。

**成功指标**:系统一致性 ≥95%、交接一次准确率 ≥90%、全断点无瑕疵。

## 内置技能

提示词声称集成 4 个:`brand-guidelines`(品牌规范)、`impeccable`(设计感前端)、`frontend-dev`(前端开发)、`canvas-design`(视觉艺术 PNG/PDF);
但 manifest(v1.0.0)实际打包 3 个:`impeccable`、`frontend-dev`、`browser-use`——**提示词与 manifest 的技能清单不一致**,逆向时以 manifest 为准,差异已记录。

## 档案内容

| 子文件夹 | 内容 |
|---|---|
| `原版提示词/` | 官方原始 `ui-designer.md`(v1.0.0,CDN 下载,未改动) |
| `移植zcode/` | 暂缺(待移植) |

原版完整 bundle 在 CDN:`https://acc-1258344699.cos.accelerate.myqcloud.com/workbuddy/expert-marketplace/plugins/ui-designer/`(含 manifest 与 skills/)。
