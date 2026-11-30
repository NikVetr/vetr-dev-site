// Where a guide may stand: never over visible text, a control, the step's target or the panel's own words and
// buttons. Tours and tutorials measure what is on screen (each line of text through a Range, and every control),
// then look for room: beside the target in an empty margin, gutter or blank stretch of a card, or failing that on the
// edge of the panel. When neither has room the guide hides; the panel carries the instructions anyway. Everything here
// is in viewport coordinates.

/** @typedef {{left: number, top: number, right: number, bottom: number}} Box */

/** @param {number} x @param {number} y @param {number} w @param {number} h @returns {Box} */
export const box = (x, y, w, h) => ({ left: x, top: y, right: x + w, bottom: y + h });
/** Whether two boxes overlap by more than a hairline. @param {Box} a @param {Box} b */
export const meets = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
/** @param {Box} a @param {number} d */
export const grow = (a, d) => ({ left: a.left - d, top: a.top - d, right: a.right + d, bottom: a.bottom + d });
/** @param {Box[]} boxes */
export const union = (boxes) => boxes.reduce((u, b) => ({ left: Math.min(u.left, b.left), top: Math.min(u.top, b.top), right: Math.max(u.right, b.right), bottom: Math.max(u.bottom, b.bottom) }),
  { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });

const CONTROLS = 'button, input, select, textarea, a[href], summary, [role="button"], [role="switch"], [role="tab"], [role="slider"], [contenteditable="true"]';

/**
 * Each visible line of text and each visible control inside `root`, outside `exclude`, that meets `region` (by
 * default the viewport).
 * @param {{root?: Element, exclude?: (Element | null | undefined)[], region?: Box}} [options]
 * @returns {{text: Box[], controls: Box[]}}
 */
export function obstacles({ root = document.body, exclude = [], region = box(0, 0, document.documentElement.clientWidth, innerHeight) } = {}) {
  const out = { text: /** @type {Box[]} */ ([]), controls: /** @type {Box[]} */ ([]) };
  const skip = (/** @type {Node} */ node) => exclude.some((e) => e && e.contains(node));
  const onScreen = (/** @type {DOMRect} */ r) => r.width > 0 && r.height > 0 && r.right > region.left && r.bottom > region.top && r.left < region.right && r.top < region.bottom;
  for (const el of root.querySelectorAll(CONTROLS)) {
    if (skip(el)) continue;
    for (const r of el.getClientRects()) if (onScreen(r)) out.controls.push(r);
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!/** @type {Text} */ (node).data.trim() || skip(node)) continue;
    const parent = node.parentElement;
    if (!parent || parent.closest('script, style, noscript, template, option')) continue;
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) if (onScreen(r)) out.text.push(r);
  }
  return out;
}

/** The first box from `candidates` (in order) that lies inside `bounds` and meets none of `blocked`. */
function firstFree(/** @type {Box[]} */ candidates, /** @type {Box[]} */ blocked, /** @type {Box} */ bounds) {
  return candidates.find((c) => c.left >= bounds.left && c.top >= bounds.top && c.right <= bounds.right && c.bottom <= bounds.bottom
    && !blocked.some((b) => meets(c, b))) ?? null;
}

/**
 * Room for a guide of `size` beside `target`: rings of positions around it, nearest first.
 * @param {Box} target @param {number} size @param {Box[]} blocked @param {Box} bounds
 */
export function spotBeside(target, size, blocked, bounds) {
  const near = blocked.filter((b) => meets(b, grow(target, 260 + size)));
  /** @type {(Box & {d: number})[]} */
  const candidates = [];
  const step = size / 3;
  for (const d of [6, 18, 36, 64, 100, 150, 210]) {
    for (let y = target.top - size + step; y <= target.bottom - step; y += step) {
      candidates.push({ ...box(target.right + d, y, size, size), d }, { ...box(target.left - d - size, y, size, size), d });
    }
    for (let x = target.left - size + step; x <= target.right - step; x += step) {
      candidates.push({ ...box(x, target.bottom + d, size, size), d }, { ...box(x, target.top - d - size, size, size), d });
    }
  }
  const cx = (target.left + target.right) / 2, cy = (target.top + target.bottom) / 2;
  const far = (/** @type {Box & {d: number}} */ c) => c.d * 4 + Math.hypot((c.left + c.right) / 2 - cx, (c.top + c.bottom) / 2 - cy);
  candidates.sort((a, b) => far(a) - far(b));
  return firstFree(candidates, near, bounds);
}

/**
 * Room for a guide of `size` on the panel's edge, its feet or head just over the panel's top or bottom border, where
 * the panel has no words or buttons. `inside` are the panel's own text and controls, relative to its top-left corner.
 * `prefer` (relative to the panel) is tried first, so the guide stays put from step to step.
 * @param {Box} panel @param {number} size @param {Box[]} blocked @param {Box[]} inside @param {Box} bounds
 * @param {{x: number, y: number} | null} [prefer]
 * @returns {{x: number, y: number} | null} relative to the panel's top-left corner
 */
export function spotOnPanel(panel, size, blocked, inside, bounds, prefer = null) {
  const w = panel.right - panel.left, h = panel.bottom - panel.top;
  /** @type {{x: number, y: number}[]} */
  const offsets = prefer ? [prefer] : [];
  for (const overlap of [22, 12]) {
    for (let x = w - size - 10; x >= 10; x -= 16) offsets.push({ x, y: overlap - size }, { x, y: h - overlap });
  }
  const own = inside.map((b) => ({ left: b.left + panel.left, top: b.top + panel.top, right: b.right + panel.left, bottom: b.bottom + panel.top }));
  // Over the panel the guide may cover only blank panel; past its edge, nothing on the page.
  return offsets.find((o) => {
    const b = box(panel.left + o.x, panel.top + o.y, size, size);
    const past = o.y < 0 ? { ...b, bottom: Math.min(b.bottom, panel.top) } : { ...b, top: Math.max(b.top, panel.bottom) };
    return b.left >= bounds.left && b.top >= bounds.top && b.right <= bounds.right && b.bottom <= bounds.bottom
      && !own.some((x) => meets(b, x)) && !blocked.some((x) => meets(past, x));
  }) ?? null;
}

/** The panel's own words and buttons, relative to its top-left corner. @param {HTMLElement} panel */
export function panelContents(panel) {
  const p = panel.getBoundingClientRect();
  const { text, controls } = obstacles({ root: panel, region: p });
  return [...text, ...controls].map((r) => ({ left: r.left - p.left, top: r.top - p.top, right: r.right - p.left, bottom: r.bottom - p.top }));
}

/** Which of the rig's eight directions points from `from` towards `to`. @param {Box} from @param {Box} to */
export function directionTo(from, to) {
  const dx = (to.left + to.right) / 2 - (from.left + from.right) / 2, dy = (to.top + to.bottom) / 2 - (from.top + from.bottom) * 0.5;
  return ['right', 'down-right', 'down', 'down-left', 'left', 'up-left', 'up', 'up-right'][(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8];
}

/**
 * A place for a tour's panel beside its target, clear of the target and of `reveal`, with the guide on the panel's
 * edge where it covers nothing: below, right, above or left of the target, aligned three ways, the first with room
 * for the guide; failing that the first clear of the target, without the guide; failing that, the nearest.
 * @param {{target: Box | null, reveal?: Box[], w: number, h: number, size: number, blocked: Box[], inside: Box[],
 *   bounds: Box, prefer?: {x: number, y: number} | null, gap?: number,
 *   previous?: {panel: Box, perch: {x: number, y: number} | null} | null}} options blocked: page text and controls;
 *   previous: the last arrangement, kept while it still works, so the unit does not hop as the page changes
 * @returns {{panel: Box, perch: {x: number, y: number} | null}}
 */
export function arrangeBeside({ target, reveal = [], w, h, size, blocked, inside, bounds, prefer = null, gap = 12, previous = null }) {
  const fit = (/** @type {number} */ x, /** @type {number} */ y) => box(
    Math.max(bounds.left + 8, Math.min(x, bounds.right - 8 - w)), Math.max(bounds.top + 8, Math.min(y, bounds.bottom - 8 - h)), w, h);
  if (!target) {
    const panel = fit(bounds.left + 16, bounds.bottom - h - 16);
    return { panel, perch: spotOnPanel(panel, size, blocked, inside, bounds, prefer) };
  }
  const keep = union([target, ...reveal]);
  const lift = size - 12;   // room above a panel for the guide on its edge
  if (previous?.perch) {
    const p = box(previous.panel.left, previous.panel.top, w, h);
    const inBounds = p.left >= bounds.left && p.top >= bounds.top && p.right <= bounds.right && p.bottom <= bounds.bottom;
    if (inBounds && !meets(p, keep) && meets(grow(keep, lift + 3 * gap), p)) {
      const perch = spotOnPanel(p, size, [...blocked, target], inside, bounds, previous.perch);
      if (perch && perch.x === previous.perch.x && perch.y === previous.perch.y) return { panel: p, perch };
    }
  }
  const xs = [keep.left, (keep.left + keep.right - w) / 2, keep.right - w];
  const ys = [keep.top, (keep.top + keep.bottom - h) / 2, keep.bottom - h];
  const panels = [
    ...xs.flatMap((x) => [fit(x, keep.bottom + gap + lift), fit(x, keep.bottom + gap)]),
    ...ys.flatMap((y) => [fit(keep.right + gap, y), fit(keep.right + gap, y + lift)]),
    ...xs.flatMap((x) => [fit(x, keep.top - gap - h)]),
    ...ys.flatMap((y) => [fit(keep.left - gap - w, y), fit(keep.left - gap - w, y + lift)]),
  ];
  const clear = panels.filter((p) => !meets(p, keep));
  const withTarget = [...blocked, target];
  for (const panel of clear) {
    const perch = spotOnPanel(panel, size, withTarget, inside, bounds, prefer);
    if (perch) return { panel, perch };
  }
  return { panel: clear[0] ?? panels[0], perch: null };
}
