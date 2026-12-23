# 2026-11-29 大列表独立滚动

交付面板 0.2.3，Host 0.2.1 未改。用户要求模型、角色两个长列表固定高度，并询问渠道并发在哪里配置。

## 调整

- 两个列表使用独立 region，高度 240px，max-height 40vh，overflow-y:auto，overscroll-behavior-y:contain。
- flex:none 保持高度，列表项不因外层 flex 压缩；滚动条预留宽度。
- region 可键盘聚焦并使用方向键；角色搜索、列表提示与保存栏在列表外；搜索无结果有提示。
- 预览器新增 many 场景，32 个已授权模型、38 个角色，全部合成数据与临时项目。

## 验证

- `node --check model-pool-panel/client.js` 通过。
- 既有 React/jsdom + Host handler 交互回归 7/7 通过。
- 本地浏览器实际布局：模型/角色区域均 240px，clientHeight 238px；模型 scrollHeight 4814px，选模预览完成后角色 scrollHeight 4013px。
- 模型区域滚轮：scrollTop 4576 → 3856；外层保持 226，角色保持 0。
- 角色区域滚轮：scrollTop 3775 → 3055；外层保持 919.5，模型保持 3856。
- 可滚到最后一个模型/角色；中文“状态工程师”搜索正常；在角色区域选择 Extra model 30 并保存，临时项目返回成功。
- 浏览器无 error/warn；预览页已关闭，临时服务器退出并清理测试项目。
- 改动仅 UI/预览/文档，不涉及路由、授权或任务生命周期，未重复整包运行时测试。

Desktop 安装为本地 symlink，指向本面板源码；未重启实际 DSH。加载面板升级需空闲时重开一次，升级后的模型偏好保存不需重启。

## 并发问题核对

`bundle/runtime/scheduler.mjs` 默认两个工作区共享子执行槽；`adapter.mjs` 的业务、评估、固定对照生命周期使用这些槽位。槽位未按 provider/model/账号分组。

实际 Desktop ASAR 中 `dsh-client-ui-settings-subagent/src/client/locales.ts` 的字段为“子智能体并行数量上限”，帮助文字明确不含主 Agent。`dsh-subagent/src/index.ts` 的 `maxActiveSubagents` 为单一数值；`manager.ts` 按主控根建立池。故 DSH 现有设置能降低同一主控的子智能体总数，不能分别设置渠道 A=1、B=2，也不能保证主控与其他会话共用账号时不超渠道限额。

本轮未新增渠道限流或修改任何用户并发配置。真正实现该功能需按实际渠道/账号共享额度，在请求层覆盖主控、业务、评估、对照，并在额度占满时排队；其他应用共享账号时还需要渠道侧网关统一限流。模型/渠道映射不能只凭模型名字猜测。

修改前备份：`/var/folders/w7/xt5grzzn099dr8bk18wvfgh80000gp/T/android-panel-scroll-before-_6pe052o`。
