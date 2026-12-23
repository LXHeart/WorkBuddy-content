import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

// A release gate must fail instead of silently skipping its Host integration.
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
try {
  if (!process.env.DSH_PACKAGE_ROOT) throw new Error('Set DSH_PACKAGE_ROOT to the installed @deepseek-ai/dsh package; for Desktop use its Electron executable with ELECTRON_RUN_AS_NODE=1.');
  const packageRoot = path.resolve(process.env.DSH_PACKAGE_ROOT);
  const require = createRequire(path.join(packageRoot, 'package.json'));
  const metadata = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json')));
  if (!['@deepseek-ai/dsh','@deepseek-ai/dsh-desktop-runtime'].includes(metadata.name)) throw new Error('DSH_PACKAGE_ROOT must identify an installed DSH CLI or Desktop runtime package.');
  require.resolve('@deepseek-ai/dsh-agent-preset-registry');
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap',
    'test/preset-mount-host.test.mjs', 'test/preset-lifecycle.test.mjs', 'test/context-host.test.mjs',
    'test/host-contract.test.mjs', 'test/project-tests.test.mjs', 'test/project-test-recovery.test.mjs', 'test/workspace-tools.test.mjs',
    'test/model-health.test.mjs', 'test/model-config-runtime.test.mjs', 'test/parallel-evaluation.test.mjs',
    'test/model-catalog.test.mjs',
    'test/runtime-quota-review.test.mjs','test/devices.test.mjs'],
  { cwd: root, env: { ...process.env, DSH_PACKAGE_ROOT: packageRoot }, stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
