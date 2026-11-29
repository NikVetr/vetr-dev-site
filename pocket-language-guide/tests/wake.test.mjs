// The screen wake lock's lifecycle, against a fake platform lock.
import test from 'node:test';
import assert from 'node:assert/strict';

/** @type {(() => void)[]} */ const grants = [];
const locks = { requested: 0, released: 0 };
const globals = /** @type {any} */ (globalThis);
globals.document = { visibilityState: 'visible', addEventListener() {} };
Object.defineProperty(globals.navigator, 'wakeLock', { configurable: true, value: {
  request: () => {
    locks.requested += 1;
    return new Promise((resolve) => grants.push(() => resolve({
      release: async () => { locks.released += 1; },
      addEventListener() {},
    })));
  },
} });
const { keepAwake } = await import('../ui/platform/wake.js');

test('a lock granted after the message is dismissed is let go at once', async () => {
  // The grant used to be kept although nothing wanted it any more, so the screen
  // stayed on until the next message came and went.
  keepAwake(true);
  keepAwake(true);
  assert.equal(locks.requested, 1, 'one request while one is out');
  keepAwake(false);
  grants.shift()?.();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(locks.released, 1);
  // And the next message asks again, and keeps what it is given.
  keepAwake(true);
  assert.equal(locks.requested, 2);
  grants.shift()?.();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(locks.released, 1);
  keepAwake(false);
  assert.equal(locks.released, 2);
});
