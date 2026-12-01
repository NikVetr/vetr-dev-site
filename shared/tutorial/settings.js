// The visitor's Tutorials setting, one for every page, and which apps have already offered their tutorial. On by
// default: each app offers its tutorial once, with its guide's head peeking in from the edge of the screen. Turning
// Tutorials off stops the offers; turning it on again forgets which apps have offered, so each offers once more. An
// app's own Tutorial button works either way. Kept in this browser's storage, which never throws (../storage.js).
import { localStore } from '../storage.js';

const SETTING = 'vetr:tutorials';            // 'on' or 'off'; absent means on
const OFFERED = 'vetr:tutorials-offered';    // JSON list of app keys

/** @type {boolean | null} A choice for this page if the browser cannot save it. */
let fallback = null;

/** Whether apps offer their tutorials. */
export const tutorialsOn = () => fallback ?? (localStore.get(SETTING) !== 'off');

/** Whether this page may offer its tutorial now. Under automation (tests, the directory's picture builder) only an
 * explicit 'on' counts, so an offer never lands on a page that a script is driving. */
export const offersAllowed = () => (navigator.webdriver ? localStore.get(SETTING) === 'on' : tutorialsOn());

export const tutorialChanges = new EventTarget();
window.addEventListener('storage', e => {
  if (e.key === SETTING || e.key === null) tutorialChanges.dispatchEvent(new Event('change'));
});

/** @param {boolean} on */
export function setTutorials(on) {
  if (on) localStore.remove(OFFERED);
  fallback = localStore.set(SETTING, on ? 'on' : 'off') ? null : on;
  tutorialChanges.dispatchEvent(new Event('change'));
}

/** @returns {string[]} */
function offeredApps() {
  try {
    const list = JSON.parse(localStore.get(OFFERED) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}
/** @param {string} app */
export const offered = (app) => offeredApps().includes(app);
/** @param {string} app */
export function markOffered(app) {
  if (!offered(app)) localStore.set(OFFERED, JSON.stringify([...offeredApps(), app]));
}
