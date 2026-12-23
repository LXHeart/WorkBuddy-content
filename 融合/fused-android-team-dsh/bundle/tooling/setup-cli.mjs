import fs from 'node:fs';
import path from 'node:path';

export function args(argv, allowed) {
  const result = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (!allowed.includes(key) || result[key] !== undefined || !argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(`Expected ${allowed.join(', ')} with one value each`);
    result[key] = argv[++i];
  }
  return result;
}
export const readJSON = file => JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
export function writeNewJSON(file, value) {
  fs.writeFileSync(path.resolve(file), JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
}
