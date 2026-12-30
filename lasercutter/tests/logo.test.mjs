import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { submit } from '../logo/api.js';

test('the two studio presets expose the same part counts as the stock planner', () => {
  for (const [logo, wood] of [
    ['rp', 8],
    ['motrpac', 10],
  ]) {
    const result = submit({ logo: /** @type {'rp'|'motrpac'} */ (logo) });
    assert.equal(result.units, 'mm');
    assert.equal(result.summary.woodParts, wood);
    assert.equal(result.summary.metalParts, 1);
    assert.ok(result.parts.every((p) => p.closed && p.outlineLoops.length && p.areaMm2 > 0));
  }
});

test('an edited setup can be read from stdin and the insert omitted', () => {
  const { state } = submit({ logo: 'rp' });
  const setup = { format: 'logo-workshop-setup', version: 1, state: { ...state, width: 185 } };
  const request = { setup, includeMetal: false };
  const cli = spawnSync(process.execPath, [fileURLToPath(new URL('../logo/cli.mjs', import.meta.url))], {
    input: JSON.stringify(request),
    encoding: 'utf8',
  });
  assert.equal(cli.status, 0, cli.stderr);
  const result = JSON.parse(cli.stdout);
  assert.equal(result.state.width, 185);
  assert.equal(result.summary.metalParts, 0);
  assert.deepEqual(result.parts, JSON.parse(JSON.stringify(submit(request).parts)));
  for (const invalid of [
    null,
    {},
    { logo: 'bad' },
    { setup, logo: 'rp' },
    { setup: { state } },
    { logo: 'rp', includeMetal: 'false' },
  ]) {
    assert.throws(() => submit(/** @type {any} */ (invalid)), { code: 'invalid_request' });
  }
});
