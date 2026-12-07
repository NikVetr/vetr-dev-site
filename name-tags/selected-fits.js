import { DEFAULT_STYLE } from './core/request.js';

/** Name and occurrence distinguish two copies of the same tag across sheets.
 * @param {string[]} names */
export function entryKeys(names) {
  const counts = new Map();
  return names.map(name => {
    const count = counts.get(name) ?? 0;
    counts.set(name, count + 1);
    return JSON.stringify([name, count]);
  });
}

/** Changes to the text metrics or the tray require new box measurements.
 * @param {Record<string,any>} request */
export function measurementKey(request) {
  const { optimizer, prop_dist, degree_name_overlap, ...metrics } = request.style ?? {};
  return JSON.stringify([request.names, request.tray, request.cells, request.font, request.decoration, metrics]);
}

/** Keep the solved dimensions and the seeded random starts already consumed by a tag.
 * @param {Record<string,any>} tag @param {Record<string,any>} request @param {number} index
 * @returns {import('./core/request.js').FixedFit} */
function savedFit(tag, request, index) {
  const previous = request.names[index].fixed_fit;
  if (previous) return previous;
  const { w1, w2, h2, objective, ntwists, restarts } = tag.fit;
  const style = request.style ?? {};
  const opt = { ...DEFAULT_STYLE.optimizer, ...style.optimizer };
  let draws = 0;
  if (opt.two_stage_iar2f) {
    // Retries double the number of starts. Each random start takes three draws.
    for (let starts = opt.restarts; starts <= restarts; starts *= 2) draws += 3 * (starts - 1);
  }
  return { w1, w2, h2, objective, ntwists, restarts, random_draws: draws,
    prop_dist: style.prop_dist ?? DEFAULT_STYLE.prop_dist,
    degree_name_overlap: style.degree_name_overlap ?? DEFAULT_STYLE.degree_name_overlap };
}

/** @param {Record<string,any>} request @param {Record<string,any>} previous
 * @param {Record<string,any>[]} tags @param {Set<string>} unchecked */
export function keepUncheckedFits(request, previous, tags, unchecked) {
  if (!unchecked.size) return request;
  const keys = entryKeys(tags.map(tag => tag.name));
  const names = request.names.map((/** @type {any} */ entry, /** @type {number} */ i) => {
    if (!tags[i].fit || !unchecked.has(keys[i])) return entry;
    return { ...(typeof entry === 'string' ? { name: entry } : entry), fixed_fit: savedFit(tags[i], previous, i) };
  });
  return { ...request, names };
}
