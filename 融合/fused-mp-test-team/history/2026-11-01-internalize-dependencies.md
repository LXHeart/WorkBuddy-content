# 2026-11-01 外部技能与视觉角色内置

用户要求：将 fullstack-e2e/wechatide 指南/qa/视觉 agent 整合到测试专家团，不依赖外部。

- fullstack-e2e的生命周期/恢复/澄清已在本团编排、文档和证据规范中内化；移除运行时外部入口与技能发现前置。
- qa方法整理到包内references/test-design.md；设计师直接引用，保留本团质量门与采信规则。
- references/wechatide.md根据2026-11-01本机官方wechatide-skill v0.3.11的根说明、automator、tools.yaml及异步规范核对；历史调用经验只作排障线索，当前参数仍核CLI帮助。未启动微信业务操作。
- 新增mp-test-visual-judge看得清，安装为fused-mp-test-visual-judge，Read/Bash只读边界；references/visual.md集中协议。原生图片通道未核验不判通过，不要求mmx或共享agent，不自动上传截图。
- ZCode适配、成员表、运行/派发/设计/执行/证据入口改为包内引用；runtime_capabilities记录真实工具而非外部技能路径。
- 外部共享agent、qa/fullstack-e2e保持原样；旧dependencies快照移至history/2026-11-01-retired-external-dependencies，仅供溯源。
- 本团运行入口的本地引用必须闭合在生成产物内，由维护工具校验；历史来源页仅供维护，不是业务运行输入。

验证：31项维护测试通过，隔离安装根中运行引用25份Markdown闭合；同步后ok=true、changed_files=[]，源侧367/安装侧254个本地链接可解析；技能格式校验通过；9个外部原件哈希未变。详细结果见本轮交付说明。安装与静态闭包不是实际角色派发或图像理解验证；runtime_verified保持false。微信CLI/开发者工具/浏览器/账号/权限/模型原生图片输入仍是必要运行能力，不把文档打包当成工具安装或离线承诺。

备份：history/snapshots/2026-11-01-before-internalization；覆盖安装前仍由生成器自动保存package-sync快照。源权限及用户转交、验收门禁均保留。
