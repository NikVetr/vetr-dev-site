import { el, text as label } from '../lib/plot.js';

// One coordinate system for the diagram, direct labels and accessible description.
/** @param {number} height @param {string} alt @param {string} inner */
export function svg(height, alt, inner) {
  return el('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: `0 0 480 ${height}`,
    role: 'img', 'aria-label': alt, class: 'sum-diagram' }, inner);
}

/** @param {number} x @param {number} y @param {string | number} str */
export function text(x, y, str, anchor = 'start', color = 'var(--ink)', size = 14, weight = 500) {
  return label(x, y, String(str).replace(/^-(?=\d)/, '−'), { 'text-anchor': anchor, fill: color, 'font-size': size, 'font-weight': weight });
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

// The form provides a labeled keyboard equivalent for each of these SVG targets.
/** @param {string} key @param {string|number} value @param {string} marks */
export function pick(key, value, marks) {
  return el('g', { 'data-pick': key, 'data-value': value }, marks);
}

/**
 * Keep the value and screen endpoints together. Y and reversed axes use the same
 * interpolation as X, even when the axis is logarithmic.
 * @param {string} axis @param {string} key @param {number} min @param {number} max
 * @param {number} x @param {number} y @param {number} radius @param {string} scale
 */
function handle(axis, key, min, max, x, y, radius, scale) {
  const arrows = 'M-8 -3l-3 3 3 3M8 -3l3 3-3 3';
  return el('g', { 'data-drag': key, 'data-axis': axis, 'data-min': min, 'data-max': max,
    'data-scale': scale, transform: `translate(${x} ${y}) rotate(${axis === 'y' ? 90 : 0})` },
  dot(0, 0, radius, 'transparent') + path(arrows, 'var(--surface)', 4) + path(arrows, 'var(--ink)', 1.7));
}

/** @param {string} key @param {number} min @param {number} max @param {number} x @param {number} y */
export function dragX(key, min, max, x, y, radius = 15, scale = 'linear') {
  return handle('x', key, min, max, x, y, radius, scale);
}

/** @param {string} key @param {number} min @param {number} max @param {number} x @param {number} y */
export function dragY(key, min, max, x, y, radius = 15, scale = 'linear') {
  return handle('y', key, min, max, x, y, radius, scale);
}
