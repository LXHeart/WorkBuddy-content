import path from 'node:path';
import { planSetupUpgrade, applySetupUpgrade, recoverSetupUpgrade } from '../runtime/setup.mjs';
import { args, readJSON } from './setup-cli.mjs';

try {
  const options = args(process.argv.slice(2), ['--workspace', '--config', '--mode', '--expected-hash', '--expected-revision', '--actor']);
  if (!options['--workspace']) throw new Error('Usage: node tooling/upgrade-setup.mjs --workspace <project> --config <next.json> --mode preview|apply|recover [--expected-hash <preview hash> --expected-revision <preview revision> --actor <trusted operator>]');
  const workspace = path.resolve(options['--workspace']), mode = options['--mode'] ?? 'preview';
  if (!['preview', 'apply', 'recover'].includes(mode)) throw new Error('Unknown mode');
  if (mode === 'recover') console.log(JSON.stringify(recoverSetupUpgrade(workspace), null, 2));
  else {
    if (!options['--config']) throw new Error('--config is required');
    const config = readJSON(options['--config']);
    const result = mode === 'preview' ? planSetupUpgrade(workspace, config) : applySetupUpgrade(workspace, config, { expectedHash: options['--expected-hash'], expectedRevision: Number(options['--expected-revision']), actorId: options['--actor'] });
    console.log(JSON.stringify(result, null, 2));
  }
} catch (error) { console.error(JSON.stringify({ code: error.code ?? 'SETUP_UPGRADE_ERROR', message: error.message, detail: error.detail })); process.exitCode = 1; }
