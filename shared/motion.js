// The site's Animations setting, shared by the directory and Agent Bar and read by every page that moves: the landing
// previews, the tour panel and the tutorial guides. A saved 'on' or 'off' overrides the device's reduced-motion
// request (Windows sends one whenever its Animation effects setting is off); with nothing saved, motion follows
// the device.
import { localStore } from './storage.js';

const KEY = 'vetr-preview-motion';
export const deviceReducesMotion = matchMedia('(prefers-reduced-motion: reduce)');

export const motionChanges = new EventTarget();
const notify = () => motionChanges.dispatchEvent(new Event('change'));
deviceReducesMotion.addEventListener('change', notify);
window.addEventListener('storage', event => { if (event.key === KEY || event.key === null) notify(); });
/** @type {'on' | 'off' | null} Used for this page if browser storage is blocked. */
let fallback = null;

/** @returns {'on' | 'off' | null} */
export function motionChoice() {
  const saved = fallback ?? localStore.get(KEY);
  return saved === 'on' || saved === 'off' ? saved : null;
}

/** False when storage is blocked or full. @param {'on' | 'off'} choice */
export function setMotionChoice(choice) {
  const saved = localStore.set(KEY, choice);
  fallback = saved ? null : choice;
  notify();
  return saved;
}

export function motionEnabled() {
  const choice = motionChoice();
  return choice === null ? !deviceReducesMotion.matches : choice === 'on';
}

/** The guide rigs' `motion` option for the current setting. @returns {'full' | 'reduce' | 'auto'} */
export function rigMotion() {
  const choice = motionChoice();
  return choice === 'on' ? 'full' : choice === 'off' ? 'reduce' : 'auto';
}
