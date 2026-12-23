> 2026-11-29 更新：模型偏好现由独立 `.android-models.json` 管理，兼容读取旧 routing；面板保存不再使用本文的工程配置迁移或历史阻断条件，见[模型配置](model-pool-panel.md)。以下工程冻结/迁移规则继续适用于检查、验收和方法基线。

# 项目配置、诊断与显式升级

`.android-team.json` 由可信工程人员准备，模型只读。第一次 `android_init` 将其规范化并冻结到受保护状态；缺少文件时仍可派发，但 `setup.configuration/checks/candidate` 明确显示未配置，不能把它当作检查或候选验收就绪。

配置 schema 在 [tooling/.android-team.schema.json](../../bundle/tooling/.android-team.schema.json)，共享工具参数在 [input-schemas.mjs](../../bundle/runtime/input-schemas.mjs)。示例：[项目检查](../../bundle/tooling/project-setup.example.json)、[固定案例草稿](../../bundle/tooling/fixed-case.draft.example.json)。这些示例是机制演示，需要按项目修改，不能直接称为 Android 验收。

| 字段 | 用途 |
| --- | --- |
| `commands` | 固定检查 ID、argv、允许角色、超时、限定 build/cache 写目录；成员只给 checkId |
| `validationPolicy` | 固定案例、输入、可执行断言、重复次数、路由、工具和环境哈希 |
| `routing` | 配置路由偏好与 `allowCurrentSessionFallback`；显式 routeId 不静默替换 |
| `qaWriteRoots` | 测试/夹具目录，如 `app/src/test/`、`app/src/androidTest/`；仍须同时在工作包写域内 |
| `baselineVersion` | 首次缺失角色的基线版本，默认 v0003；不改已有 active 指针 |

`routing.routes` 省略时保留包内偏好；`allowCurrentSessionFallback` 默认 true。回退只使用当前会话实际已授权模型；已登记的 disabled 或角色排除不绕过。无匹配时返回可观察缺口，不使用授权列表第一项碰运气。候选对照固定路由绝不中途替换。

## 面板配置模型池

可安装配套的 [Android 模型池面板](model-pool-panel.md)，在会话输入框上方选择当前会话已授权模型、优先级和角色范围，不必手写 routing。未初始化项目直接保存源配置；已初始化项目走新增的 routing-only 安全迁移，仍受在途工作、资源与候选/比较历史门禁限制。普通空配置升级的限制不变。已初始化项目保存后需重载 Android 团队插件或重启 DSH，再调用 android_init；不热切换既有工作包或候选对照。

## 从实际 DSH 冻结案例

1. 在实际 DSH Android 主控调用 `android_status({details:true})`，把返回的完整 `environmentExport` 对象保存到工程审核目录。它包含实际 Electron/Node、libuv、平台与约束后端身份。
2. 根据固定案例草稿填写输入、断言、check IDs、路由及工具策略。
3. 运行生成器生成新文件，原文件存在时拒绝覆盖：

```sh
node bundle/tooling/freeze-cases.mjs --input /absolute/review/draft.json --environment /absolute/review/dsh-environment.json --output /absolute/review/frozen.json
node bundle/tooling/doctor.mjs --workspace /absolute/project --config /absolute/review/frozen.json --environment /absolute/review/dsh-environment.json
```

生成器计算 input/assertions/tools/environment 哈希，使用所给 DSH 环境描述，不采集运行 CLI 的 Node 环境。导出描述不是执行证明；运行检查仍会复核实际环境及隔离能力。GUI collector/verifier 尚未接入，配置 Android 类型案例也不能绕过缺失的 GUI 证据。

## 补齐首次空配置

暖运行和冷启动都拒绝配置漂移。仅首次空 commands/cases 支持下面的显式升级；修改已使用的固定命令/案例、已有候选或比较历史、路由或 baseline 变化需要后续专门工程迁移，不清空账本重来。

```sh
node bundle/tooling/upgrade-setup.mjs --workspace /absolute/project --config /absolute/review/frozen.json --mode preview
node bundle/tooling/upgrade-setup.mjs --workspace /absolute/project --config /absolute/review/frozen.json --mode apply --expected-hash <preview.expectedHash> --expected-revision <preview.expectedRevision> --actor engineering-review
```

先处理 preview 的所有 blockers。共享执行槽、未停检查、文件/设备租约、未完成评估、候选或对照历史均会阻止不安全迁移。`apply` 复核预览 CAS 后落持久 journal，按 controller → evolution → validation 顺序锁定；只更新尚未使用的配置/策略指针，旧版本、attempt、证据和策略快照保留。

应用后，将审核过的新配置同步为项目 `.android-team.json`（已有旧文件须人工核对替换），然后重新加载插件或重启 DSH、建立新会话初始化。暖运行实例会拒绝继续使用旧配置。若中途失败，保留 journal，运行：

```sh
node bundle/tooling/upgrade-setup.mjs --workspace /absolute/project --mode recover
```

冷初始化也可恢复已经授权的未完成 journal；遇到第三方内容漂移则拒绝，不猜测覆盖。`doctor` 只读，不创建状态、不增加 revision。此流程不能释放未知资源，也不能冒充进程已停止。
