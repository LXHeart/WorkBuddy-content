const text = { type: 'string', minLength: 1 };
const identifier = { ...text, pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,180}$' };
const hash = { type: 'string', pattern: '^[a-f0-9]{64}$' };
const strings = { type: 'array', items: text, uniqueItems: true };
const object = (properties, required = [], allOf) => ({ type: 'object', properties, required, additionalProperties: false, ...(allOf ? { allOf } : {}) });
const evidence = { type: 'array', items: {} };
const route = object({ provider: text, model: text, reasoningEffort: text, routeId: text }, ['provider', 'model']);

export const taskSchema = object({
  id: identifier, objective: text, deliverable: text,
  ac: { type:'array', minItems:1, items:{anyOf:[identifier,object({id:identifier,text},['id','text'])]}, description:'稳定断言 ID，推荐 {id:"AC-01",text:"可验收行为"}；不能把自然语言句子当 ID。' }, baseline: text,
  dependencies: strings,
  riskLevel: { enum: ['low', 'normal', 'high'], description: '任务风险，默认 normal。只有明确 low 且符合 Host 快车道约束的少量页面/状态切片可选择 fast。身份/权限、支付、持久化/迁移、安全隐私、破坏性操作和跨模块契约必须 high 或 normal。' },
  deliveryMode: { enum: ['strict', 'fast'], description: 'strict 保持逐 attempt 独立评估/验收门；fast 仅表示低风险实现可在完整自测后供下游集成，不代表独立 QA 通过。' },
  dependencyMode: { enum: ['accepted', 'integration'], description: 'accepted 要求依赖独立验收通过；integration 仅允许 fast 低风险任务依赖已验收或 integration_ready 的实现。使用 integration_ready 会保留最终聚合及独立验收门。' },
  contracts: object({ frozen: { const: true }, input: text, output: text }, ['frozen', 'input', 'output']),
  scope: object({ read: {...strings,description:'字面相对路径；包含需求/审查输入及需要读取的依赖。'}, write: {...strings,description:'实际写入路径；审查角色必须为空。只读输入不需要放入 forbid。'}, forbid: {...strings,description:'仅字面相对路径；禁止放自然语言或 glob，同时禁止读取和写入，不能遮住命名输入；行为约束写 contracts。'} }, ['read', 'write', 'forbid']),
  selfTests: { ...strings, minItems: 1 }, integrationOwner: text, seams: { ...strings, minItems: 1 },
  resources: {type:'array',items:identifier,uniqueItems:true,description:'真实独占资源的稳定 ID，如 device:serial。普通文档/源码路径不是资源；无独占资源时 []。'}, evidenceAttempts: strings,
  testRunIds: {...strings,description:'授权工程/QA/审查读取同一主控的已有 android_test / android_device_result 结果；优先读取失败清单，避免重复跑全量。'},
}, ['id', 'objective', 'deliverable', 'ac', 'baseline', 'contracts', 'scope', 'selfTests', 'integrationOwner', 'seams'], [
  { if: { properties: { deliveryMode: { const: 'fast' } }, required: ['deliveryMode'] }, then: { properties: { riskLevel: { const: 'low' } }, required: ['riskLevel'] } },
  { if: { properties: { dependencyMode: { const: 'integration' } }, required: ['dependencyMode'] }, then: { properties: { riskLevel: { const: 'low' }, deliveryMode: { const: 'fast' } }, required: ['riskLevel', 'deliveryMode'] } },
]);

export const reportSchema = object({
  changedPaths: { type: 'array', items: { anyOf: [text,
    object({ path: text, hash }, ['path', 'hash']),
    object({ path: text, operation: { enum: ['add', 'modify', 'delete'] }, beforeHash: { anyOf: [hash, { type: 'null' }] }, afterHash: { anyOf: [hash, { type: 'null' }] }, hash: { anyOf: [hash, { type: 'null' }] } }, ['path', 'operation']),
  ] } },
  tests: evidence, evidence, unfinished: strings, deviations: evidence,
  acceptance: object({ status: { enum: ['passed', 'failed', 'pending', 'blocked'] }, assertions: { type: 'object', additionalProperties: { type: 'boolean' } }, evidence }, ['status', 'assertions']),
}, ['changedPaths', 'tests', 'evidence', 'unfinished', 'deviations']);

export const candidateSchema = object({
  roleId: identifier, version: identifier, parentHash: hash, reason: text,
  files: object({ 'SKILL.md': text }, ['SKILL.md']),
}, ['roleId', 'version', 'parentHash', 'reason', 'files']);

const command = object({ id: identifier, argv: { type: 'array', minItems: 1, items: { type: 'string' } }, roles: { ...strings, minItems: 1 }, validation: { type: 'boolean' }, writableRoots: strings, timeoutMs: { type: 'integer', minimum: 1, maximum: 300000 } }, ['id', 'argv', 'roles']);
const assertion = { anyOf: [
  object({ id: identifier, checkId: identifier, operator: { const: 'exit-code' }, expected: { type: 'integer' } }, ['id', 'checkId', 'operator', 'expected']),
  object({ id: identifier, checkId: identifier, operator: { const: 'json-equals' }, path: { type: 'array', items: text }, expected: {} }, ['id', 'checkId', 'operator', 'path', 'expected']),
] };
const fixedCase = object({
  id: identifier, kind: { enum: ['mechanism', 'android'] }, repetitions: { type: 'integer', minimum: 1 },
  input: object({ files: { type: 'object', minProperties: 1, additionalProperties: { type: 'string' } }, prompt: text, readPaths: strings, writePaths: strings }, ['files']),
  inputHash: hash, assertionSpec: { type: 'array', minItems: 1, items: assertion }, assertionsHash: hash,
  assertions: { ...strings, minItems: 1 }, checkIds: { ...strings, minItems: 1 }, route,
  environment: { type: 'object', additionalProperties: true }, environmentHash: hash,
  toolConfig: { type: 'object', additionalProperties: true }, toolsHash: hash,
}, ['id', 'kind', 'repetitions', 'input', 'inputHash', 'assertionSpec', 'assertionsHash', 'assertions', 'checkIds', 'route', 'environment', 'environmentHash', 'toolsHash']);

export const setupSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Frozen Android team project configuration',
  ...object({
    schemaVersion: { const: 1 }, baselineVersion: { enum: ['v0001', 'v0002', 'v0003'] },
    commands: { type: 'array', items: command },
    validationPolicy: object({ version: text, cases: { type: 'array', items: fixedCase } }, ['version', 'cases']),
    qaWriteRoots: strings,
    routing: object({ allowCurrentSessionFallback: { type: 'boolean' }, routes: { type: 'array', items: { type: 'object', additionalProperties: true } } }),
  }),
};
