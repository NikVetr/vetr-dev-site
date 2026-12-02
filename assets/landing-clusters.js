import { groupSeparations, traceCellContours, roundedContourPath } from './cluster-contours.js';

/** Grid track boundaries halfway through each gutter. @param {string} tracks @param {number} gap @param {number} offset */
function boundaries(tracks, gap, offset) {
  return tracks.split(' ').map(Number.parseFloat).reduce((at, size) => [...at, at[at.length - 1] + size + gap], [offset - gap / 2]);
}

/** Move each unit edge of a lattice loop to its right, into its own cells, by that cell's
 * distance for the side; collinear edges at different distances meet in a step.
 * @param {[number, number][]} loop @param {number[]} xs @param {number[]} ys
 * @param {(x: number, y: number, side: 'top' | 'right' | 'bottom' | 'left') => number} distance
 * @returns {[number, number][]}
 */
function offsetLoop(loop, xs, ys, distance) {
  const edges = loop.flatMap(([x0, y0], i) => {
    const [x1, y1] = loop[(i + 1) % loop.length];
    const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0);
    const side = dx > 0 ? 'top' : dy > 0 ? 'right' : dx < 0 ? 'bottom' : 'left';
    return Array.from({ length: Math.abs(x1 - x0 + y1 - y0) }, (_, step) => {
      const x = x0 + step * dx, y = y0 + step * dy;
      return { x, y, dx, dy, d: distance(dx < 0 || dy > 0 ? x - 1 : x, dx < 0 || dy < 0 ? y - 1 : y, side) };
    });
  });
  return edges.flatMap((edge, i) => {
    const previous = edges[(i + edges.length - 1) % edges.length];
    const x = xs[edge.x], y = ys[edge.y];
    if (previous.dx !== edge.dx || previous.dy !== edge.dy) return [[x - previous.d * previous.dy - edge.d * edge.dy, y + previous.d * previous.dx + edge.d * edge.dx]];
    return previous.d === edge.d ? [] : [[x - previous.d * edge.dy, y + previous.d * edge.dx], [x - edge.d * edge.dy, y + edge.d * edge.dx]];
  });
}

/** Space categories apart, then outline the actual placed cells; outlines never affect placement.
 * Cards of different categories stand three grid gaps apart and cards of one category one gap,
 * through each card's margins (style.css), so packing and arrangements stay as placed.
 * @param {HTMLElement} wall
 */
export function drawClusters(wall) {
  const frame = wall.parentElement;
  const svg = frame?.querySelector('.cluster-outlines');
  const labels = frame?.querySelector('.cluster-labels');
  if (!frame || !svg || !labels) throw new Error('Missing landing cluster layers');
  const cards = [...wall.querySelectorAll(':scope > li')].map(card => {
    const element = /** @type {HTMLElement} */ (card);
    const group = element.dataset.category;
    if (!group) throw new Error('Landing card has no category');
    const css = getComputedStyle(element);
    const column = parseInt(css.gridColumnStart) - 1, row = parseInt(css.gridRowStart) - 1;
    const width = Number(css.getPropertyValue('--w')) || 1, height = Number(css.getPropertyValue('--h')) || 1;
    if (!Number.isInteger(column) || !Number.isInteger(row)) throw new Error('Cluster outlines require placed grid cards');
    return { element, group, column, row, width, height };
  });
  const separations = groupSeparations(cards);
  cards.forEach(({ element }, i) => {
    for (const [side, gaps] of Object.entries(separations[i])) {
      if (element.style.getPropertyValue(`--separation-${side}`) !== String(gaps)) element.style.setProperty(`--separation-${side}`, String(gaps));
    }
  });
  const origin = frame.getBoundingClientRect();
  const grid = wall.getBoundingClientRect();
  const style = getComputedStyle(wall);
  const columnGap = parseFloat(style.columnGap), rowGap = parseFloat(style.rowGap);
  const xs = boundaries(style.gridTemplateColumns, columnGap, grid.left - origin.left);
  const ys = boundaries(style.gridTemplateRows, rowGap, grid.top - origin.top);
  svg.setAttribute('viewBox', `0 0 ${origin.width} ${origin.height}`);
  svg.replaceChildren();
  labels.replaceChildren();
  /** @type {Map<string, number>} */
  const owner = new Map();
  /** @type {Map<string, [number, number][]>} */
  const groups = new Map();
  cards.forEach(({ group, column, row, width, height }, i) => {
    const cells = groups.get(group) ?? [];
    groups.set(group, cells);
    for (let y = row; y < row + height; y++) for (let x = column; x < column + width; x++) {
      cells.push([x, y]);
      owner.set(`${x},${y}`, i);
    }
  });
  // Each outline keeps 2 px inside the middle of an ordinary gutter, plus its card's extra margin.
  const distance = (/** @type {number} */ x, /** @type {number} */ y, /** @type {'top' | 'right' | 'bottom' | 'left'} */ side) =>
    2 + separations[/** @type {number} */ (owner.get(`${x},${y}`))][side] * (side === 'left' || side === 'right' ? columnGap : rowGap);
  const perches = new Map();
  for (const [category, cells] of groups) {
    const name = document.getElementById(`category-${category}`)?.textContent?.trim();
    if (!name) throw new Error(`Missing category label: ${category}`);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.dataset.category = category;
    path.setAttribute('fill-rule', 'evenodd');
    const paths = [];
    for (const loop of traceCellContours(cells)) {
      const points = offsetLoop(loop, xs, ys, distance);
      paths.push(roundedContourPath(points, 7));
      // A clockwise loop encloses a component; counterclockwise loops enclose holes.
      const area = points.reduce((sum, [x, y], i) => {
        const next = points[(i + 1) % points.length];
        return sum + x * next[1] - y * next[0];
      }, 0);
      if (area < 0) continue;
      const segments = perches.get(category) ?? [];
      perches.set(category, segments);
      for (const [i, [x, y]] of points.entries()) {
        const [endX, endY] = points[(i + 1) % points.length];
        const edge = endX > x ? 'top' : endY > y ? 'right' : endX < x ? 'bottom' : 'left';
        segments.push({ edge, x, y, endX, endY });
      }
      const label = document.createElement('span');
      label.className = 'cluster-label';
      label.dataset.category = category;
      label.textContent = name;
      labels.append(label);
      const edges = points.flatMap(([x, y], i) => {
        const next = points[(i + 1) % points.length];
        return next[1] === y && next[0] - x >= label.offsetWidth + 16 ? [{ x, y }] : [];
      }).sort((a, b) => a.y - b.y || a.x - b.x);
      if (!edges.length) throw new Error(`No room for category label: ${category}`);
      label.style.left = `${edges[0].x + 8}px`;
      label.style.top = `${edges[0].y}px`;
    }
    path.setAttribute('d', paths.join(' '));
    svg.append(path);
  }
  return perches;
}
