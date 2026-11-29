// Browser storage that never throws. With site data blocked, any access to localStorage or
// sessionStorage throws a SecurityError; with the quota full, a write throws. These calls catch
// both and report the failure to the caller instead, so a page keeps working from its
// in-memory state and can say plainly that its work is not being saved.

const PROBE = 'vetr:storage-probe';

/** @param {'localStorage' | 'sessionStorage'} name */
function storageArea(name) {
  // Reading the property is itself what throws when site data is blocked.
  const storage = () => /** @type {Storage} */ (globalThis[name]);
  /**
   * The stored string, or null when the key is absent or storage cannot be read.
   * @param {string} key
   * @returns {string | null}
   */
  const get = (key) => {
    try { return storage().getItem(key); } catch { return null; }
  };
  /**
   * Stores a string. False when storage is blocked or full; nothing is thrown.
   * @param {string} key
   * @param {string} value
   */
  const set = (key, value) => {
    try { storage().setItem(key, value); return true; } catch { return false; }
  };
  /**
   * Removes a key. False when storage is blocked.
   * @param {string} key
   */
  const remove = (key) => {
    try { storage().removeItem(key); return true; } catch { return false; }
  };
  /** Whether this browser keeps what the page stores: a test write and its removal both succeed. */
  const available = () => set(PROBE, '1') && remove(PROBE);
  return { get, set, remove, available };
}

/** `localStorage`, kept across visits. */
export const localStore = storageArea('localStorage');
/** `sessionStorage`, kept for this tab only. */
export const sessionStore = storageArea('sessionStorage');
