import assert from 'node:assert/strict';
import test from 'node:test';
import { localStore, sessionStore } from '../storage.js';

/** A Storage stand-in; `quota` is how many keys it will hold. */
function memoryStorage(quota = Infinity) {
  const items = new Map();
  return {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => {
      if (!items.has(key) && items.size >= quota) throw new DOMException('full', 'QuotaExceededError');
      items.set(key, String(value));
    },
    removeItem: (key) => { items.delete(key); },
  };
}

/** @param {string} name @param {object | (() => never)} storage */
function install(name, storage) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    get: typeof storage === 'function' ? storage : () => storage,
  });
}

const blocked = () => { throw new DOMException('Access is denied', 'SecurityError'); };

test('working storage round-trips, and local and session storage stay apart', () => {
  install('localStorage', memoryStorage());
  install('sessionStorage', memoryStorage());
  assert.equal(localStore.set('k', 'v'), true);
  assert.equal(localStore.get('k'), 'v');
  assert.equal(sessionStore.get('k'), null);
  assert.equal(localStore.available(), true);
  assert.equal(localStore.remove('k'), true);
  assert.equal(localStore.get('k'), null);
});

test('blocked storage reads as empty and reports every write as failed, without throwing', () => {
  install('localStorage', blocked);
  assert.equal(localStore.get('k'), null);
  assert.equal(localStore.set('k', 'v'), false);
  assert.equal(localStore.remove('k'), false);
  assert.equal(localStore.available(), false);
});

test('full storage keeps what it holds and reports the write that did not fit', () => {
  const full = memoryStorage(1);
  full.setItem('held', 'yes');
  install('localStorage', full);
  assert.equal(localStore.set('new', 'v'), false);
  assert.equal(localStore.get('held'), 'yes');
  assert.equal(localStore.available(), false);
});

test('without any storage, as in Node, nothing is kept and nothing throws', () => {
  install('sessionStorage', () => undefined);
  assert.equal(sessionStore.get('k'), null);
  assert.equal(sessionStore.set('k', 'v'), false);
});
