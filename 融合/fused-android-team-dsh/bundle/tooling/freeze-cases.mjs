import { freezeCases } from '../runtime/setup.mjs';
import { args, readJSON, writeNewJSON } from './setup-cli.mjs';

try {
  const options = args(process.argv.slice(2), ['--input', '--environment', '--output']);
  if (!options['--input'] || !options['--environment'] || !options['--output']) throw new Error('Usage: node tooling/freeze-cases.mjs --input <draft.json> --environment <export-from-DSH.json> --output <new-config.json>');
  const frozen = freezeCases(readJSON(options['--input']), readJSON(options['--environment']));
  writeNewJSON(options['--output'], frozen);
  console.log(JSON.stringify({ output: options['--output'], cases: frozen.validationPolicy.cases.map(item => item.id), environmentSource: 'supplied-DSH-runtime-export' }));
} catch (error) { console.error(JSON.stringify({ code: error.code ?? 'FREEZE_ERROR', message: error.message, detail: error.detail })); process.exitCode = 1; }
