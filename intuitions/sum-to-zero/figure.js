import { el, text as label } from '../lib/plot.js';

// One coordinate system for the diagram, direct labels and accessible description.
/** @param {number} height @param {string} alt @param {string} inner */
export function svg(height, alt, inner) {
  return el('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: `0 0 480 ${height}`,
    role: 'img', 'aria-label': alt, class: 'sum-diagram' }, inner);
}

/** @param {number} x @param {number} y @param {string | number} str */
export function text(x, y, str, anchor = 'start', color = 'var(--ink)', size = 14, weight = 500) {
  return label(x, y, String(str), { 'text-anchor': anchor, fill: color, 'font-size': size, 'font-weight': weight });
}

/** @param {number} x1 @param {number} y1 @param {number} x2 @param {number} y2 */
export function line(x1, y1, x2, y2, color = 'var(--border)', width = 1, dash = '') {
  return el('line', { x1, y1, x2, y2, stroke: color, 'stroke-width': width, 'stroke-dasharray': dash || null });
}

/** @param {number} cx @param {number} cy @param {number} r @param {string} fill */
export function dot(cx, cy, r, fill) {
  return el('circle', { cx, cy, r, fill });
}

/** @param {number} x @param {number} y @param {number} width @param {number} height @param {string} fill */
export function rect(x, y, width, height, fill, radius = 0) {
  return el('rect', { x, y, width, height, fill, rx: radius });
}

/** @param {string} d @param {string} color */
export function path(d, color, width = 2, fill = 'none', dash = '') {
  return el('path', { d, stroke: color, 'stroke-width': width, fill, 'stroke-linejoin': 'round', 'stroke-dasharray': dash || null });
}

/** @param {number} number */
export function fmt(number, digits = 2) {
  const str = number.toFixed(digits);
  return Number(str) === 0 ? (0).toFixed(digits) : str.replace('-', '−');
}
