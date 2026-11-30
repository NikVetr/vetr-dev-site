// The site's Animations setting, switched on the landing page and read by every page that moves: the landing
// previews, the tour panel and the tutorial guides. A saved 'on' or 'off' overrides the device's reduced-motion
// request (Windows sends one whenever its Animation effects setting is off); with nothing saved, motion follows
// the device.
import { localStore } from './storage.js';

const KEY = 'vetr-preview-motion';
export const deviceReducesMotion = matchMedia('(prefers-reduced-motion: reduce)');

/** @returns {'on' | 'off' | null} */
export function motionChoice() {
  const saved = localStore.get(KEY);
  return saved === 'on' || saved === 'off' ? saved : null;
}

/** False when storage is blocked or full. @param {'on' | 'off'} choice */
export const setMotionChoice = (choice) => localStore.set(KEY, choice);

export function motionEnabled() {
  const choice = motionChoice();
  return choice === null ? !deviceReducesMotion.matches : choice === 'on';
}

/** The guide rigs' `motion` option for the current setting. @returns {'full' | 'reduce' | 'auto'} */
export function rigMotion() {
  const choice = motionChoice();
  return choice === 'on' ? 'full' : choice === 'off' ? 'reduce' : 'auto';
}
