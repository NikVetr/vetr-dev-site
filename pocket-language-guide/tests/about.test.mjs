// The reader's own details, as stored.
import test from 'node:test';
import assert from 'node:assert/strict';

const disk = new Map();
/** @type {any} */ (globalThis).localStorage = {
  getItem: (/** @type {string} */ k) => disk.get(k) ?? null,
  setItem: (/** @type {string} */ k, /** @type {string} */ v) => { disk.set(k, v); },
  removeItem: (/** @type {string} */ k) => { disk.delete(k); },
  key: (/** @type {number} */ i) => [...disk.keys()][i] ?? null,
  get length() { return disk.size; },
};
const { readAbout, setDetail, writeAbout } = await import('../ui/about.js');

test('a changed name drops the sounds built for the old one, and the same name keeps them', async () => {
  // The sounds were kept through a rename, so the listener heard and read "Nikolai"
  // for a reader whose name now said "Alice".
  await writeAbout({ name: 'Nikolai', name_ipa: 'nɪkəlaɪ' });
  await setDetail('name', ' Nikolai ');
  assert.deepEqual(readAbout(), { name: 'Nikolai', name_ipa: 'nɪkəlaɪ' });
  await setDetail('name', 'Alice');
  assert.deepEqual(readAbout(), { name: 'Alice' });
  // The sounds dialog saves the name, then the sounds it shows, so the pair is new.
  await setDetail('name_ipa', 'ælɪs');
  assert.deepEqual(readAbout(), { name: 'Alice', name_ipa: 'ælɪs' });
  await setDetail('name', '');
  assert.deepEqual(readAbout(), {});
});
