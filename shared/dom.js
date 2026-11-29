// Safe DOM building for text that comes from people, links or files. Strings become text
// nodes or attribute values and are never parsed as markup, so a name such as
// `<img src=x onerror=…>` shows exactly as typed. Where markup must stay a string (an SVG
// built in a core module, an exported file, a template a page already renders), `escapeHtml`
// makes the text inert.

/**
 * An element with attributes and children; strings and numbers among the children become text.
 * Attribute names belong to the caller; values are set with `setAttribute`, never parsed.
 * @param {string} tag
 * @param {Record<string, string | number>} [attrs]
 * @param {(Node | string | number)[]} [children]
 * @returns {HTMLElement}
 */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  node.append(...children.map((child) => (typeof child === 'number' ? String(child) : child)));
  return node;
}

/** @type {Record<string, string>} */
const ENTITY = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/**
 * Text written as HTML, SVG or XML that reads back as the same text, as element content or
 * inside a quoted attribute value. Null and undefined are written as nothing.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ENTITY[ch]);
}

const COLOR = /^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|[a-z]+|(?:rgb|hsl)a?\([0-9a-z.,%/\s+-]*\))$/i;

/**
 * Whether a value is a CSS colour written as hex, a colour name, or rgb()/hsl() with plain
 * arguments. Where the browser's CSS is at hand, it must also accept the value.
 * @param {unknown} value
 * @returns {value is string}
 */
export function isCssColor(value) {
  return typeof value === 'string' && COLOR.test(value)
    && (typeof CSS === 'undefined' || CSS.supports('color', value));
}
