import test from 'node:test';
import assert from 'node:assert/strict';
import { createRunGuard } from '../run-guard.js';

/** A promise and the function that resolves it, so a test can finish runs in any order. */
const deferred = () => {
  /** @type {(value?: unknown) => void} */ let resolve = () => {};
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
};

test('a newer start or a cancel supersedes a run', () => {
  const guard = createRunGuard();
  const a = guard.start();
  assert.equal(a.current, true);
  const b = guard.start();
  assert.equal(a.current, false);
  assert.equal(b.current, true);
  guard.cancel();
  assert.equal(b.current, false);
  assert.equal(guard.start().current, true);
});

test('changed lists only the parts touched since the run started, oldest edit first', () => {
  const guard = createRunGuard();
  guard.touch('text');
  const run = guard.start();
  assert.deepEqual(run.changed(), []);
  guard.touch('settings');
  guard.touch('image');
  guard.touch('settings');
  assert.deepEqual(run.changed(), ['image', 'settings']);
  assert.deepEqual(guard.start().changed(), []);
  guard.touch();
  assert.deepEqual(run.changed(), ['image', 'settings', 'input']);
});

test('two interleaved runs: only the later one may write, and it sees edits made while it worked', async () => {
  const guard = createRunGuard();
  /** @type {string[]} */
  const shown = [];
  /** @type {string[][]} */
  const staleParts = [];
  const run = async (/** @type {string} */ name, /** @type {Promise<unknown>} */ work) => {
    const token = guard.start();
    await work;
    if (!token.current) return;
    shown.push(name);
    staleParts.push(token.changed());
  };
  const first = deferred();
  const second = deferred();
  const a = run('a', first.promise);
  const b = run('b', second.promise);
  guard.touch('settings');
  second.resolve();
  await b;
  first.resolve();
  await a;
  assert.deepEqual(shown, ['b']);
  assert.deepEqual(staleParts, [['settings']]);
});
