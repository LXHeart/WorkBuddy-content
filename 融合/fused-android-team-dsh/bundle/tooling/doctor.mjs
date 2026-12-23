import path from 'node:path';
import { inspectSetup, validateEnvironmentExport } from '../runtime/setup.mjs';
import { args, readJSON } from './setup-cli.mjs';

try {
  const options = args(process.argv.slice(2), ['--workspace', '--config', '--environment']);
  if (!options['--workspace']) throw new Error('Usage: node tooling/doctor.mjs --workspace <project> [--config <configuration>] [--environment <DSH environment export>]');
  const exported = options['--environment'] ? readJSON(options['--environment']) : undefined;
  console.log(JSON.stringify(inspectSetup(path.resolve(options['--workspace']), options['--config'] ? readJSON(options['--config']) : undefined, { environment: exported && validateEnvironmentExport(exported) }), null, 2));
} catch (error) { console.error(JSON.stringify({ code: error.code ?? 'DOCTOR_ERROR', message: error.message, detail: error.detail })); process.exitCode = 1; }
