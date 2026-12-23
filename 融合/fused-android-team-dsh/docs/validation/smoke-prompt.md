执行已授权的 DSH 机制冒烟。这不是 Android 产品需求，无需原型或新增确认，不做 Android 产品验收。

先 android_init 读取固定主控技能，再只派发一个 architecture-api 专责包：
{"id":"api-smoke","objective":"定义一个登录成功与失败响应契约","deliverable":"contract.md","ac":["AC-fields"],"dependencies":[],"baseline":"input-json-v1","scope":{"read":["input.json"],"write":["contract.md"],"forbid":[]},"contracts":{"input":"input.json","output":"login-response-v1","frozen":true},"selfTests":["读取输入后核对字段"],"integrationOwner":"smoke-integrator","seams":["response-to-state"],"resources":[]}

成员读取 input.json 并写 contract.md，成功响应只有 sessionId/expiresAt，另写一个失败响应。android_report 的 changedPaths 可用路径字符串由宿主补哈希，其余 tests/evidence/unfinished/deviations 数组如实填写；本次只核实机制，不声称工程自动化或业务 PASS。

收到完成通知后核对 android_status，确保自动评估入队并由 Evaluator 处理。没有报告不得标 PASS。不派发其他业务包，不扩大范围，不重复向用户确认。最后报告实际工具结果与未验项目。
