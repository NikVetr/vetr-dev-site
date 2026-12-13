// Where a tour's panel and its guide may go. The guide peeks from behind the panel and never covers visible text, a
// control, the step's target or what the step asks the reader to look at, nor the panel's own words and buttons; the
// panel keeps clear of the target and those regions. Tours and tutorials measure what is on screen (each line of text
// through a Range, and every control) and look for an edge of the panel with room; with none, the guide hides and the
// panel carries the instructions anyway. Everything here is in viewport coordinates unless it says otherwise.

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

/** @typedef {import('./peek.js').Spot} Spot */
/** @typedef {import('./peek.js').EdgeGeometry} EdgeGeometry */

const CORNER = 16;   // keep the visible head and paws clear of the panel's rounded corners

/** The panel's edges in the order a guide should try them: the one facing `toward` first, the opposite last. */
function edgesToward(/** @type {Box} */ panel, /** @type {{x: number, y: number}} */ toward) {
  const cx = (panel.left + panel.right) / 2, cy = (panel.top + panel.bottom) / 2;
  const dx = (toward.x - cx) / Math.max(1, (panel.right - panel.left) / 2), dy = (toward.y - cy) / Math.max(1, (panel.bottom - panel.top) / 2);
  const h = dx < 0 ? 'left' : 'right', v = dy < 0 ? 'top' : 'bottom';
  const flip = /** @type {Record<string, 'top' | 'right' | 'bottom' | 'left'>} */ ({ left: 'right', right: 'left', top: 'bottom', bottom: 'top' });
  return /** @type {('top' | 'right' | 'bottom' | 'left')[]} */ (Math.abs(dx) >= Math.abs(dy) ? [h, v, flip[v], flip[h]] : [v, h, flip[h], flip[v]]);
}

/**
 * Where the guide peeks from behind the panel: the edge facing the target first, at the place along it nearest the
 * target, where its head and paws past the edge cover no text, control, target or reveal region and stay on screen,
 * and its paws on the panel cover none of the panel's words or buttons. Other edges follow; null if none has room.
 * @param {{geometry: Record<string, EdgeGeometry>, panel: Box, target?: Box | null, reveal?: Box[], blocked: Box[],
 *   inside: Box[], bounds: Box, prefer?: Spot | null}} options panel, target, blocked and bounds on screen; inside:
 *   the panel's own words and buttons, relative to its corner; prefer: the last spot, kept while it still works
 * @returns {Spot | null} the scene canvas's corner, relative to the panel's
 */
export function peekSpot({ geometry, panel, target = null, reveal = [], blocked, inside, bounds, prefer = null }) {
  const w = panel.right - panel.left, h = panel.bottom - panel.top;
  const toward = target ? { x: (target.left + target.right) / 2, y: (target.top + target.bottom) / 2 } : { x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2 };
  const avoid = [...blocked, ...(target ? [grow(target, 4)] : []), ...reveal];
  const works = (/** @type {Spot} */ s, /** @type {{out: Box, over: Box}} */ g = geometry[s.edge]) => {
    const out = { left: panel.left + s.x + g.out.left, top: panel.top + s.y + g.out.top, right: panel.left + s.x + g.out.right, bottom: panel.top + s.y + g.out.bottom };
    const over = { left: s.x + g.over.left, top: s.y + g.over.top, right: s.x + g.over.right, bottom: s.y + g.over.bottom };
    return out.left >= bounds.left && out.top >= bounds.top && out.right <= bounds.right && out.bottom <= bounds.bottom
      // A pixel to spare: the panel lands on whole pixels.
      && !avoid.some((b) => meets(grow(out, 1), b)) && !inside.some((b) => meets(grow(over, 1), b));
  };
  const withPoint = (/** @type {Spot} */ s) => {
    const g = geometry[s.edge];
    // A safe peek may have too little clearance to climb out when tapped.
    s.canEmerge = !!g.visit && works(s, g.visit);
    if (!target) return s;
    let best = -Infinity;
    for (const point of g.points) {
      // Intersect a ray starting at the extended wrist with the target on both axes.
      const x = panel.left + s.x + point.x, y = panel.top + s.y + point.y;
      let near = 0, far = Infinity;
      for (const [origin, direction, lo, hi] of [[x, point.dx, target.left, target.right], [y, point.dy, target.top, target.bottom]]) {
        if (Math.abs(direction) < .0001) {
          if (origin < lo || origin > hi) far = -1;
        } else {
          const a = (lo - origin) / direction, b = (hi - origin) / direction;
          near = Math.max(near, Math.min(a, b));
          far = Math.min(far, Math.max(a, b));
        }
      }
      if (far < near) continue;
      const dx = toward.x - x, dy = toward.y - y;
      const alignment = (dx * point.dx + dy * point.dy) / Math.max(1, Math.hypot(dx, dy));
      if (alignment > best && works(s, point)) { s.point = point.action; best = alignment; }
    }
    return s;
  };
  const order = edgesToward(panel, toward);
  let fallback = null;
  for (const edge of order) {
    if (fallback && edge !== order[1]) return fallback;
    const g = geometry[edge];
    const horizontal = edge === 'top' || edge === 'bottom';
    // Fit the visible artwork along the edge. The rig's transparent scenery can extend past either corner.
    const lo = horizontal ? 'left' : 'top', hi = horizontal ? 'right' : 'bottom';
    const start = CORNER - Math.min(g.out[lo], g.over[lo]);
    const end = (horizontal ? w : h) - CORNER - Math.max(g.out[hi], g.over[hi]);
    if (start > end) continue;
    const normal = { top: -g.panel.top, bottom: h - g.panel.bottom, left: -g.panel.left, right: w - g.panel.right }[edge];
    const at = (/** @type {number} */ offset) => ({ edge, x: horizontal ? offset : normal, y: horizontal ? normal : offset });
    if (!fallback && prefer?.edge === edge) {
      const offset = horizontal ? prefer.x : prefer.y;
      const anchored = at(offset);
      if (offset >= start && offset <= end && works(anchored)) return withPoint(anchored);
    }
    const spots = [at(end)];
    for (let offset = start; offset < end; offset += 8) spots.push(at(offset));
    // Nearest the target along the edge first.
    const head = (/** @type {Spot} */ s) => ({ x: panel.left + s.x + (g.out.left + g.out.right) / 2, y: panel.top + s.y + (g.out.top + g.out.bottom) / 2 });
    spots.sort((a, b) => Math.hypot(head(a).x - toward.x, head(a).y - toward.y) - Math.hypot(head(b).x - toward.x, head(b).y - toward.y));
    let nearest = null, visit = null;
    for (const spot of spots) {
      if (nearest && Math.hypot(spot.x - nearest.x, spot.y - nearest.y) > 80) continue;
      if (!works(spot)) continue;
      withPoint(spot);
      if (spot.point) return spot;
      nearest ??= spot;
      if (spot.canEmerge) visit ??= spot;
    }
    fallback ??= visit ?? nearest;
    // The neighbouring edge can give a clear shot when the first edge only allows a peek.
    // Keep the facing peek in preference to reaching around the far side of the panel.
    if (fallback && (!target || edge !== order[0])) return fallback;
  }
  return fallback;
}

/** The panel's own words and buttons, relative to its top-left corner. @param {HTMLElement} panel */
export function panelContents(panel) {
  const p = panel.getBoundingClientRect();
  const { text, controls } = obstacles({ root: panel, region: p });
  return [...text, ...controls].map((r) => ({ left: r.left - p.left, top: r.top - p.top, right: r.right - p.left, bottom: r.bottom - p.top }));
}

/**
 * A place for a tour's panel beside its target, clear of the target and of `reveal`, with room for the guide to peek
 * from behind it. Prefer a target-facing edge, then the head position nearest the target. If the guide has no
 * room or its geometry is still loading, use the first clear panel position when available.
 * @param {{target: Box | null, reveal?: Box[], w: number, h: number, geometry: Record<string, EdgeGeometry> | null,
 *   blocked: Box[], inside: Box[], bounds: Box, gap?: number, previous?: {panel: Box, spot: Spot | null} | null}} options
 *   blocked: page text and controls; previous: the last arrangement, kept while it still works, so the unit does not
 *   hop as the page changes
 * @returns {{panel: Box, spot: Spot | null}}
 */
export function arrangeBeside({ target, reveal = [], w, h, geometry, blocked, inside, bounds, gap = 12, previous = null }) {
  const fit = (/** @type {number} */ x, /** @type {number} */ y) => box(
    Math.max(bounds.left + 8, Math.min(x, bounds.right - 8 - w)), Math.max(bounds.top + 8, Math.min(y, bounds.bottom - 8 - h)), w, h);
  const spotFor = (/** @type {Box} */ panel, /** @type {Spot | null} */ prefer = null) => (geometry ? peekSpot({ geometry, panel, target, reveal, blocked, inside, bounds, prefer }) : null);
  if (!target) {
    const panel = fit(bounds.left + 16, bounds.bottom - h - 16);
    return { panel, spot: spotFor(panel, previous?.spot) };
  }
  const keep = union([target, ...reveal]);
  // Keep the panel close to a single control. When a second region must also
  // stay visible and the panel can only stack below it, leave room to stand.
  const stacked = reveal.length && keep.right - keep.left + w + gap > bounds.right - bounds.left;
  const room = stacked ? 96 : 64;
  if (previous?.spot) {
    const p = box(previous.panel.left, previous.panel.top, w, h);
    const inBounds = p.left >= bounds.left && p.top >= bounds.top && p.right <= bounds.right && p.bottom <= bounds.bottom;
    if (inBounds && !meets(p, keep) && meets(grow(keep, room + 3 * gap), p)) {
      const spot = spotFor(p, previous.spot);
      if (spot && spot.edge === previous.spot.edge && spot.x === previous.spot.x && spot.y === previous.spot.y) return { panel: p, spot };
    }
  }
  const xs = [keep.left, (keep.left + keep.right - w) / 2, keep.right - w];
  const ys = [keep.top, (keep.top + keep.bottom - h) / 2, keep.bottom - h];
  const panels = [
    ...xs.flatMap((x) => [fit(x, keep.bottom + gap), fit(x, keep.bottom + gap + room)]),
    ...ys.flatMap((y) => [fit(keep.right + gap, y), fit(keep.right + gap + room, y)]),
    ...xs.flatMap((x) => [fit(x, keep.top - gap - h), fit(x, keep.top - gap - room - h)]),
    ...ys.flatMap((y) => [fit(keep.left - gap - w, y), fit(keep.left - gap - room - w, y)]),
  ];
  const clear = panels.filter((p) => !meets(p, keep));
  if (geometry) {
    const toward = { x: (target.left + target.right) / 2, y: (target.top + target.bottom) / 2 };
    let best = null, bestScore = Infinity;
    for (const panel of clear) {
      const spot = spotFor(panel);
      if (!spot) continue;
      const head = geometry[spot.edge].out;
      const x = panel.left + spot.x + (head.left + head.right) / 2;
      const y = panel.top + spot.y + (head.top + head.bottom) / 2;
      const distance = Math.hypot(Math.max(target.left - x, 0, x - target.right), Math.max(target.top - y, 0, y - target.bottom));
      // Use proximity to break ties between clear placements, so a side peek beside a control can win.
      const facing = spot.edge === edgesToward(panel, toward)[0];
      const dx = toward.x - x, dy = toward.y - y;
      const outward = { left: -dx, right: dx, top: -dy, bottom: dy }[spot.edge];
      // Prefer a guide that can look out toward the control over one looking back through the panel.
      // An upside-down point is harder to read. Use it when it brings the paw appreciably closer.
      const upsideDown = spot.edge === 'bottom' ? (head.bottom - head.top) / 2 : 0;
      const score = distance + upsideDown + 40 * (1 - outward / Math.max(1, Math.hypot(dx, dy)));
      const canPoint = Boolean(spot.point), bestCanPoint = Boolean(best?.spot.point);
      if (!best || (facing && !best.facing) || (facing === best.facing &&
          ((canPoint && !bestCanPoint) || (canPoint === bestCanPoint && score < bestScore)))) {
        best = { panel, spot, facing };
        bestScore = score;
      }
    }
    if (best) return { panel: best.panel, spot: best.spot };
  }
  return { panel: clear[0] ?? panels[0], spot: null };
}
