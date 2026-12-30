// Control groups generate their ids from the active design's dimensions.
// Only form fields have these properties. Labels, notices and groups use
// the same lookup for the common HTMLElement fields.
/** @typedef {HTMLElement & Partial<Pick<HTMLInputElement,
 * 'checked' | 'disabled' | 'files' | 'max' | 'min' | 'step' | 'type' | 'value'>> &
 * Partial<Pick<HTMLDetailsElement, 'open'>>} StudioControl */

/** @param {string} id @returns {StudioControl | null} */
export function byId(id) {
  return /** @type {StudioControl | null} */ (document.getElementById(id));
}
