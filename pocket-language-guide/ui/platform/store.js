// Where personal things are kept, and why it is not simply `localStorage`.
//
// Everything this app knows about its reader is local: the phrases they wrote, the
// edits they made to a card, which languages they read, how they speak. There is no
// account and no server, which is the point — and it means losing the store is
// losing their work with no way to get it back.
//
// On the web `localStorage` is the right answer and this is a thin pass-through.
// Inside the native shell it is not: **a WKWebView's `localStorage` is evictable.**
// iOS may clear it when the device is short of space, and the user never asked for
// that. Capacitor's `Preferences` writes to `UserDefaults` / `SharedPreferences`,
// which is where a native app is expected to keep small durable values.
//
// The awkward part is that `Preferences` is asynchronous and every caller here reads
// synchronously — `readProfile()` returns a profile, `read()` returns the boards.
// Rewriting all of them to be async would be a large change for a platform detail,
// so instead the native store is **hydrated once at start-up into memory**, reads are
// served from that mirror, and writes go to the mirror immediately and to
// `Preferences` behind them. `ready()` is what a page awaits before it reads.
//
// The web path is unchanged and unconditional, so the behaviour this app has always
// had is the behaviour it still has.

import { settleWrites } from '../../core/settle.js';

/** Every key this app owns. Namespaced, so nothing else on the origin is touched. */
const PREFIX = 'plg.';

/** @type {Map<string,string>|null} the native mirror; null on the web */
let mirror = null;
/** @type {{get:Function, set:Function, remove:Function, keys:Function}|null} */
let prefs = null;
/** @type {Promise<void>|null} */ let hydrating = null;

/** The Capacitor Preferences plugin, or null off-device. */
function plugin() {
  const cap = /** @type {any} */ (globalThis).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.Preferences ?? null;
}

/**
 * Load the native store into memory, once.
 *
 * Resolves immediately on the web. Safe to call from every page: the second caller
 * gets the first one's promise rather than a second read.
 */
export function ready() {
  if (hydrating) return hydrating;
  prefs = plugin();
  if (!prefs) { hydrating = Promise.resolve(); return hydrating; }
  hydrating = (async () => {
    // **The first call a page makes is thrown away.** Capacitor 8's Android bridge
    // dispatches a call before it records which page to answer, so the first call from
    // a page that has just replaced another can be answered into the old page and never
    // resolve -- measured on the emulator as a board that stayed blank, one launch in
    // four, when a context was opened within a second or two of the app starting. Every
    // later call is dispatched after the page is recorded, so a throwaway first call
    // takes the slot, and this is every page's first call.
    prefs.keys().catch(() => {});
    const held = new Map();
    const { keys } = await prefs.keys();
    for (const key of keys) {
      if (!key.startsWith(PREFIX)) continue;
      const { value } = await prefs.get({ key });
      if (value !== null && value !== undefined) held.set(key, value);
    }
    // **Migration, and only in this direction.** A build that ran before this module
    // existed wrote to `localStorage`; the same install now reads `Preferences`. Copy
    // anything the native store does not already have, and *never* the other way —
    // the native store is authoritative once it holds a key, so a stale web copy
    // cannot overwrite an edit made after the upgrade.
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key?.startsWith(PREFIX) || held.has(key)) continue;
      const value = localStorage.getItem(key);
      if (value === null) continue;
      held.set(key, value);
      // Written through, not moved: the source copy stays until the destination is
      // known good, which on the next launch it will be, because it hydrates first.
      prefs.set({ key, value }).catch(() => {});
    }
    mirror = held;
  })();
  return hydrating;
}

/**
 * A stored value, or null. On the web a browser that blocks site data throws on any
 * touch of `localStorage`; the reader then starts with nothing kept, and every write
 * rejects, which is what tells them so.
 * @param {string} key @returns {string|null}
 */
export function get(key) {
  if (mirror) return mirror.get(key) ?? null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Write a value, and say when it has actually landed.
 *
 * The mirror is written first, so a read that follows sees the value at once and no
 * caller waits on a disk to draw. The promise is the durable write: it settles when
 * `Preferences` has taken the value, or rejects when it has not -- and on the web it
 * rejects the way `localStorage` throws when the quota is gone. A caller that tells
 * the reader "saved" awaits it before saying so; one that cannot show anything
 * catches it and says so where it can.
 * @param {string} key @param {string} value
 * @returns {Promise<void>}
 */
export function set(key, value) {
  if (mirror) {
    mirror.set(key, value);
    return prefs ? prefs.set({ key, value }) : Promise.resolve();
  }
  try {
    localStorage.setItem(key, value);
    return Promise.resolve();
  } catch (err) {
    return Promise.reject(err);
  }
}

/**
 * Every key this app owns that starts with `prefix`.
 *
 * Needed because the sheet edits are one entry per language pair rather than one
 * entry with the pairs inside it -- so gathering them for a portable copy, or
 * deleting them, means asking what is there. Namespaced by the caller, and this
 * never returns anything outside `plg.`: another origin's keys are not ours to
 * enumerate, let alone carry away.
 * @param {string} prefix @returns {string[]}
 */
export function keys(prefix) {
  const want = prefix.startsWith(PREFIX) ? prefix : PREFIX + prefix;
  if (mirror) return [...mirror.keys()].filter((k) => k.startsWith(want));
  /** @type {string[]} */ const out = [];
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(want)) out.push(key);
    }
  } catch {
    return []; // storage blocked: nothing is kept
  }
  return out;
}

/**
 * Delete a key, everywhere it is.
 *
 * On a device that means the web copy too. The migration in `ready()` copies forward
 * anything the durable store lacks, which is right for an upgrade and wrong for a
 * deletion: a key removed from the durable store alone was back on the next launch,
 * carried in from the `localStorage` it had been migrated out of. Deleted is deleted.
 * @param {string} key @returns {Promise<void>}
 */
export function remove(key) {
  try {
    localStorage.removeItem(key);
  } catch (err) {
    // On the web this was the only copy, so a refused delete is the caller's to report.
    if (!mirror) return Promise.reject(err);
  }
  if (mirror) {
    mirror.delete(key);
    return prefs ? prefs.remove({ key }) : Promise.resolve();
  }
  return Promise.resolve();
}

/**
 * Restore the exact keys a failed import touched. A portable export omits
 * empty stores and normalizes old records, so cannot serve as a snapshot.
 * @param {string[]} keys
 * @param {() => Promise<void>} write  settles after all writes, even on failure
 */
export async function withRollback(keys, write) {
  const before = keys.map(key => ({ key, value: get(key) }));
  try {
    await write();
  } catch (error) {
    try {
      // Release space first on quota-limited synchronous web storage.
      const changes = before.map(({ key, value }) => ({
        key, value, growth: (value?.length ?? 0) - (get(key)?.length ?? 0),
      }));
      changes.sort((a, b) => a.growth - b.growth);
      await settleWrites(changes.map(({ key, value }) => value === null ? remove(key) : set(key, value)));
    } catch (rollback) {
      throw new AggregateError([error, rollback], 'Restore failed and the previous data could not be fully restored');
    }
    throw error;
  }
}
