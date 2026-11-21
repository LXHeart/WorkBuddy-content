---
name: fused-team-console
description: 融合团队控制台。查看与调整四个融合团(fused-mp-req/dev/test-team 与 fused-android-team)各席位子agent的模型与思考档,查看席位使用量(token/调用/耗时/错误)与派发流转时间线,并按合规管线应用变更(小程序三团:漂移合回→package-config→team_package --apply;安卓团:package-config→build_package→install_zcode --apply);跨团交接视图按使用记录发现项目并扫描①②③交接工件的状态与日期。触发词:/fused-team-console、团队面板、席位模型、子agent模型、专家团用量、额度切换、派发流转、跨团交接、交接视图、安卓团。
---

# 融合团队控制台

管理四个融合团(三个小程序团 + 安卓团)的席位模型配置与使用视图。**只读展示 + 确认式变更**,变更一律走合规管线,绝不手改 `~/.zcode/agents/` 安装件。

## 常量

- 真源(本技能):`/Users/LXH/claude/WorkBuddy-content/融合/fused-team-console/`(改动后须同步直装件并重生成插件快照,见第六节)
- 打包工具(小程序三团):`python3 /Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/team_package.py`(仓库根为 `/Users/LXH/claude/WorkBuddy-content`)
- package-config(小程序三团):`/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/package-config.json`
- 安卓团配置:`/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team/package-config.json`(roles[].zcode_frontmatter;席位键=android-*,安装件名 fused-android-*)
- 安卓团管线:`python3 融合/fused-android-team/tooling/build_package.py --build`(只出适配包评审件)→ `python3 融合/fused-android-team/tooling/install_zcode.py [--apply]`(守卫式安装:manifest 比对拒绝手改、备份到该团 docs/history/<时间戳>-zcode-sync/、同步 ~/.zcode 与移植zcode/ 快照;其 manifest 为 files 映射 schema)
- unlock_drift.py 只覆盖小程序三团;安卓团席位被手改时由 install_zcode 拒绝,按该团《移植zcode/ZCode移植说明》后续同步流程处理
- 思考档档位:逐模型只读 `~/.zcode/v2/config.json` 的 `provider.<pid>.models.<mid>.reasoning.variants`(含 defaultVariant,只读不改);面板「新思考档」下拉 options=该模型目录 variants 原样,按档位等级序排序展示(low<medium<high<xhigh<max,未知 id 排后原样显示),不并入回退档、不注入在用值;仅无目录条目(或目录无有效 variants)的模型回退固定档位,按家族区分——MiniMax 家族(provider/model 名含 minimax)回退 low/medium/high/xhigh/max 五档(对齐宿主 MiniMax 档位),其余无目录模型回退 high/xhigh(本机实测在用值);provider_config.json 无档位字段,不作为来源。「思考档」列显示安装值原样:目录内值用中文标签,目录外值显示原始 id 且不硬塞进「新思考档」选项。中文档位标签仅用于面板展示、对齐宿主文案:low=低、medium=中、high=高、xhigh=极高、max=最高,请求与写入仍用原始 id。「清除(默认)」已从面板下拉移除:协议 `thoughtLevel: null` 语义保留(应用时删除该键、回退宿主默认档),需要清档时口头说明即可、由会话按协议写入。未选模型时「新思考档」下拉禁用且为空;选定新模型即同时确定模型与思考档:档位未改时默认落该模型目录档位中等级最高的一档(按 low<medium<high<xhigh<max 取最大,未知 id 不作默认;GLM/MiniMax 目录含 max→最高,xhigh-only 模型→极高,无目录回退档→极高),该默认值即待应用值,改选档位即覆盖;整团批量切换的思考档同语义,「不指定」已移除(选批量模型=同时定模型与思考档)。首次给某席位写入目录新档位值(如 low/max)时,按第四节做生效验证。GLM 目录模型实测 low/high/max(默认 max),面板按等级序显示 低/高/最高。
- 本技能脚本:`scripts/collect.py`(只读采集)、`scripts/build_panel.py`(注入面板数据)、`scripts/unlock_drift.py`(一次性漂移解锁)
- 已验证的生效语义:**agent 注册表在会话启动时冻结**(新建 agent 在本会话不可见);变更落盘后对**新会话**生效;正在运行的子 agent 不受影响。如需当场验证见下文"生效验证"。

## 一、打开面板

1. 采集(一条命令,只读):
   ```sh
   python3 <本技能目录>/scripts/collect.py --out /tmp/ftc-data.json \
     --package-config /Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/package-config.json
   ```
2. 注入并写入会话可视化目录(Desktop 会话会提供专用目录;若无则写 /tmp 并以普通文件链接交付):
   ```sh
   python3 <本技能目录>/scripts/build_panel.py --data /tmp/ftc-data.json --out <可视化目录>/fused-team-console.html
   ```
3. 按 visualize 规范在最终回复中以 `::visualize{"path":"<绝对路径>"}` 引用。面板四个 tab:席位与模型(需求团/开发团/测试团/安卓团四页签,一次只显示一团;整团批量切换区与待应用清单常驻页签外,整团行四控件同一行,选目标模型后思考档默认最高档、选模型即定模型与思考档;各席「新思考档」旁有『还原』按钮,只清除该席待应用项;『清除选择』仍为全清)/使用情况(时间窗·项目筛·错误下钻)/派发流转(会话内甘特时间线)/跨团交接(按使用记录自动发现项目,扫描 docs/ 下①②③交接工件,给状态与日期;安卓团不在①②③交接链,本 tab 不涉及其工件)。面板引用后回复保持简短:不另写『当前状态要点』等文字摘要(要点由面板自身承载),不附『需要我做哪项操作』类菜单;用户提问才展开。

面板数据是快照;用户要求刷新时重跑 1-2 步。面板 HTML 可在浏览器(Edge)直接打开查看与操作:选择与复制原生可用(复制按钮降级链路自带);变更应用仍按第二节协议把请求交回会话执行,独立打开不产生任何写入。面板图标为 lucide 占位(`<i data-lucide>`),裸环境(无 lucide 运行时,如直接以文件打开)不渲染图标、按钮仅剩文字标签,属预期视觉降级,不影响任何功能。

## 二、应用协议(收到面板回传或用户口头的变更请求)

变更请求格式(面板自动生成,口头的自行规范化):`【fused-team-console 变更请求 v1】变更: {"fused-mp-dev-qa": {"model": "provider/model", "thoughtLevel": "max"}, ...}`,`thoughtLevel: null` 表示清除该字段。(该选项已从面板下拉移除,口头请求仍按协议处理)

**漂移修复请求 v1**(面板「生成漂移修复请求」按钮产出,或用户口头提出):内容为漂移席位清单,不含任何 model/thoughtLevel 变更。收到后**跳过本节第 1-2 步,直入第三节「一次性漂移解锁」**全流程:unlock 预览→用户确认→`--apply`→检查兜底→刷新 manifest;修复全程不夹带任何模型/思考档变更请求(解锁自身的合回语义见第三节纪律行)。修复完成后如仍有模型变更请求,回到本节按正常协议执行。

**前置**:跑 `collect.py --drift`,席位数字以其实时输出为准、不锚定任何历史值。闸门口径=**`edited_seats > 0`**(安装件 sha256≠package-manifest 记录,确有手改;与 team_package/install_zcode「Local installation edited」同口径):**手改席位属于小程序三团时**,先执行第三节"一次性漂移解锁"并经用户确认,完成后回到这里;**属于安卓团时不走第三节**(unlock_drift 仅覆盖三小程序团),install_zcode 会拒绝同步,按该团《移植zcode/ZCode移植说明》后续同步流程处理后再回来。仅 `drift_seats > 0` 而 `edited_seats = 0` 时是「config/源已更新、`--apply` 未跑」的**待应用**状态:跳过解锁,直接走本节第 3 步 `--apply`(`manifest_unknown_seats`>0 表示 manifest 缺失/无条目无法判定,如实向用户报告再处置)。

按序执行,**两处确认闸门不可跳过**;**目标席位含安卓团(agent 名 `fused-android-*`)时,第 2-3 步改走下方安卓团分支,其余步骤同理;混合请求先按团拆分、各走各的管线**:

1. **解析**:得到目标席位与字段的 old→new 清单,向用户复述确认(席位名、模型限定名、思考档)。
2. **改 package-config**:用 python3 对 JSON 做有序更新(`json.load`→改→`json.dump(indent=2, ensure_ascii=False)`),只动目标席位的 `zcode_frontmatter`:`model`/`thoughtLevel` 设为请求值;请求值为 null 时**删除该键**。小程序三团改 fused-mp-tooling 的 package-config(改前 `cp` 到 `/tmp/package-config.bak.json`);安卓团改本团 package-config 的 `roles[].zcode_frontmatter`(改前 `cp` 到 `/tmp/android-package-config.bak.json`)。
3. **打包检查【确认闸门②】**:
   - 小程序三团:
   ```sh
   cd /Users/LXH/claude/WorkBuddy-content && python3 融合/fused-mp-tooling/team_package.py --target zcode
   ```
   只读模式输出计划差异;向用户摘要(哪些安装件/快照将变),确认后执行:
   ```sh
   cd /Users/LXH/claude/WorkBuddy-content && python3 融合/fused-mp-tooling/team_package.py --target zcode --apply
   ```
   `--apply` 自动备份到各团 `history/snapshots`(滚动保留最近 3 份,`--keep-snapshots` 可调;仅清理生成器 `*-package-sync` 目录,手工备份不受影响,同步被拒/中断不清理)并同步 `~/.zcode/agents/` 与 `移植zcode/` 快照。被"Local installation edited"拒绝说明安装件确被手改(≠manifest 且≠渲染结果),回第三节,不强行覆盖。存量清理可单独跑 `--prune-snapshots`(不做校验与同步)。
   - 安卓团席位:
   ```sh
   cd /Users/LXH/claude/WorkBuddy-content && python3 融合/fused-android-team/tooling/build_package.py --build && python3 融合/fused-android-team/tooling/install_zcode.py
   ```
   `build_package.py` 只重生成适配包评审件;`install_zcode.py` 默认只读,输出 planned_changes(检查模式不列文件清单,需细看时读其 plan 输出)。向用户摘要,确认后执行:
   ```sh
   cd /Users/LXH/claude/WorkBuddy-content && python3 融合/fused-android-team/tooling/install_zcode.py --apply
   ```
   `--apply` 备份变更前字节到该团 `docs/history/<时间戳>-zcode-sync/{installed,snapshot}/`,原子写 `~/.zcode/agents|skills` 与 `移植zcode/` 快照,写后自动复核。被"Local installation edited"拒绝说明安装件确被手改,按该团《移植zcode/ZCode移植说明》后续同步流程处理,不强行覆盖。
4. **复核**:对每个变更席位 `grep -E "^(model|thoughtLevel):" ~/.zcode/agents/<agent>.md` 核对生成件;跑 `python3 -m unittest discover -s 融合/fused-mp-tooling -p 'test_*.py'`,安卓团席位变更时另跑 `python3 -m unittest discover -s 融合/fused-android-team/tooling -p 'test_*.py'`,确认工具回归不破。
5. **变更报告**:逐席位 old→new(限定名含 provider);生效语义(新会话生效,已打开会话内该席位仍用旧模型,进行中子 agent 不受影响);同 provider 换档位提醒"不解决额度耗尽,需跨 provider/账号";提示可重开面板查看新状态。

## 三、一次性漂移解锁(仅小程序三团 edited_seats>0 时;确认闸门①;安卓团不走本节)

背景:席位安装件被单独改过且格式偏离生成器字节风格(YAML 列表 tools、无引号等)。同步守卫在「安装件≠manifest 且 安装件≠渲染结果」时拒绝一切 `--apply`,**仅把值录回 config 不够**,frontmatter 必须恢复生成器字节风格。解锁由脚本完成,已沙箱验证:

1. **预览【需用户确认】**:
   ```sh
   python3 <本技能目录>/scripts/unlock_drift.py \
     --package-config /Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/package-config.json
   ```
   脚本先读各团 `skills/fused-mp-<团>-team/package-manifest.json` 区分成因:**安装件与 manifest 逐字节一致的席位并非手改**(属"待应用"状态),一律拒绝解锁并提示直接 `team_package --apply`;确为手改的席位才列入计划。预览列出:席位、原因(值未录回/frontmatter 字节≠生成器风格)、将以安装件现值覆盖的 config 键值,并**单列「将被删除的 config-only 键」**(config 有而安装件缺失的漂移键)。
2. **执行**(--apply):自动备份安装件与 config 到 `融合/fused-mp-tooling/history/<时间戳>-before-drift-unlock/`,合回 config(安装件存在的漂移键以安装件现值**覆盖** config 同名键),重写漂移安装件 frontmatter 为生成器风格(body 字节不动,临时文件+原子替换)。**遇 config-only 键默认硬失败退出、绝不静默删键**;用户显式确认后加 `--drop-missing`,仅删预览列出的键并逐键打印。
3. **检查兜底**:跑第二节第 3 步的 team_package 检查;漂移席位应不再出现在 out-of-sync。**仍出现时按「安装件 sha256 vs package-manifest 记录」二分归因:一致→源提示词设计稿在安装后已更新(或 body 为 CRLF 且未手改),属正常前移,继续第 4 步 `--apply` 即可;不一致→body 确被手改(或 CRLF body 残留,apply 会被守卫拒绝),停止,向用户展示该文件 diff,由用户决策,绝不继续 apply。**(package-manifest.json 自身列为待刷新属预期,apply 后对齐。)
4. **刷新 manifest**:检查干净后 `--apply`(此次基本零字节变更,仅 manifest 对齐)。此后常规协议畅通,本节无需再执行。

纪律:解锁=以安装件现值覆盖 config 对应键并恢复"安装件==生成器期望字节",**会改 config 的值、不是"不改值"**;config-only 键默认不删,`--drop-missing` 才删且仅删列出的键。这是铁律"安装件不可手改"的一次性修复——重写结果与生成器输出逐字节一致并有备份与检查兜底。

## 四、生效验证(可选,用户要求时)

派发目标席位一个最小任务(提示词:"只回复 ok"),完成后:
```sh
python3 <本技能目录>/scripts/collect.py --last-call <席位agent名>
```
显示新模型→本会话即时生效(推翻会话冻结预期);显示旧模型→符合冻结预期,新会话生效。如实报告,不粉饰。

## 五、边界与纪律

- 只管四个融合团的席位;主理人技能本身跑在主会话,模型由用户在 ZCode 选择,不归本面板管。
- `collect.py` 只读(sqlite mode=ro),不输出 provider_config 中任何凭据字段;全程无网络、无服务,脚本即起即退(本机资源铁律)。
- 修改安装件的唯一合法路径是本协议的 team_package 管线;面板与 collect/build 脚本绝不直接写 `~/.zcode/agents/`——唯一例外是第三节 unlock_drift 的 frontmatter 重写(有备份与检查兜底)。
- 仓库铁律:`原版提示词/`与两总档案永不修改;本技能只动两份 package-config.json(小程序三团 fused-mp-tooling、安卓团 fused-android-team)与自身的面板产物。

## 六、分发与同步(双渠道;当前活跃=插件)

真源=本目录(`融合/fused-team-console/`)。两条分发渠道共用此真源,**同一时刻只允许一条活跃**,防止遮蔽(技能发现顺序:用户级 `~/.zcode/skills` 第2层 > 已启用插件第6层,高层永久遮蔽低层)。

- **插件(当前活跃)**:打包快照在仓库 `融合/plugins/fused-team-console/`(本地测试市场 `融合/plugins/marketplace.json`,市场名 `dev-workbuddy-fusion`,版本以 plugin.json 与 marketplace.json 为准)。改真源后须重生成快照:scripts 五文件(四个 .py + panel-template.html;排除 make_harness.py)逐字节复制 + SKILL.md 按插件形态适配(真源引用、技能目录解析措辞)+ 递增 plugin.json 与 marketplace.json 条目的 version,再由用户在插件市场「市场源」刷新后于「个人」更新。
- **直装(备用;插件活跃期间禁止重建)**:回切直装时同步安装件:
  ```sh
  rsync -a --delete --exclude 'make_harness.py' --exclude '__pycache__' --exclude 'preview' \
    /Users/LXH/claude/WorkBuddy-content/融合/fused-team-console/ \
    ~/.zcode/skills/fused-team-console/
  ```
  **守卫**:rsync 前检查 `~/.zcode/cli/plugins/installed_plugins.json` 无 `fused-team-console@` 条目;已有(插件已装)则**禁止 rsync**——直装件会遮蔽插件,新版静默不生效。
- **渠道切换(顺序不可乱)**:切插件=①删直装件 `~/.zcode/skills/fused-team-console/`(存在即遮蔽插件);②ZCode 插件市场添加市场源,路径指向 `/Users/LXH/claude/WorkBuddy-content/融合/plugins`;③安装并启用 fused-team-console;④在下方登记。回切直装=①卸载/禁用插件(installed_plugins.json 无本插件条目)→ ②按上方直装流程 rsync → ③登记。切换后更新义务见当前活跃渠道的 SKILL 第六节。
- 对 `~/.zcode/agents/` 席位安装件的变更仍只走第二节的 team_package 管线,与技能分发渠道互不相干,该纪律不变。
- 反向(改了任何安装件)必须先合回真源,不允许单边漂移。

渠道登记:2026-11-04 直装活跃;2026-11-06 起切换插件活跃(直装件已移除,版本以 plugin.json/marketplace.json 为准)。
