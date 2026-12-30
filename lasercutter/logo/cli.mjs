import { readFileSync } from 'node:fs';
import { submit } from './api.js';

try {
  if (process.argv.length > 3) throw Object.assign(new Error('Expected one JSON path or stdin.'), { code: 'usage' });
  const file = process.argv[2];
  const input = readFileSync(file && file !== '-' ? file : 0, 'utf8');
  console.log(JSON.stringify(submit(JSON.parse(input))));
} catch (err) {
  const code = err instanceof SyntaxError ? 'invalid_json' : err.code || 'studio_error';
  console.error(JSON.stringify({ code, message: err.message }));
  process.exitCode = code === 'studio_error' ? 1 : 2;
}
