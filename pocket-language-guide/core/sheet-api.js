import { checkShape, plain, validEdits, validSpecSettings } from './import-validation.js';
import { makeSheetSpec, THEME_IDS } from './sheet-spec.js';
import { paperSpec } from './pack.js';
import { buildSheet } from './sheet.js';

/** @param {string} path @param {string} message @returns {never} */
function invalid(path, message) {
  throw Object.assign(new Error(message), { code: 'invalid_request', issues: [{ code: 'invalid_value', path, message }] });
}

/** @param {import('./sheet.js').SheetContext} ctx @param {unknown} request */
export async function generateSheet(ctx, request) {
  if (!plain(request)) invalid('', 'Expected a sheet request object.');
  const problems = /** @type {string[]} */ ([]);
  checkShape(request, 0, 'request', problems);
  if (problems.length) invalid('', problems.join(', '));
  for (const key of Object.keys(request)) {
    if (!['target', 'source', 'settings', 'edits'].includes(key)) invalid(key, 'Unknown request field.');
  }
  const { target, source, settings = {}, edits } = request;
  for (const [key, value] of Object.entries({ target, source })) {
    if (typeof value !== 'string' || !Object.hasOwn(ctx.corpus.languages, value)) invalid(key, 'Unknown registry language.');
  }
  if (!validSpecSettings(settings) || 'target' in settings || 'source' in settings) invalid('settings', 'Expected sheet settings; specify target and source at the top level.');
  if (settings.themeId !== undefined && !THEME_IDS.includes(settings.themeId)) invalid('settings.themeId', 'Unknown sheet theme.');
  if (edits !== undefined && !validEdits(edits)) invalid('edits', 'Invalid phrase edits.');
  const { corpus } = ctx;
  if (!corpus.languages[source].speak_label) invalid('source', 'Choose a reader language.');
  if (settings.fieldSet?.length === 0) invalid('settings.fieldSet', 'Choose at least one field.');
  if (settings.accent && !corpus.respellRules.has(`${source}__${settings.accent}`)) {
    invalid('settings.accent', 'Unknown accent for this reader language.');
  }
  if (settings.region && !Object.hasOwn(corpus.regions, settings.region)) invalid('settings.region', 'Unknown region.');
  const extraIds = new Set();
  for (const [i, extra] of (edits?.extras ?? []).entries()) {
    if (!Object.hasOwn(corpus.sectionById, extra.sectionId)) invalid(`edits.extras[${i}].sectionId`, 'Unknown section.');
    if (Object.hasOwn(corpus.concepts, extra.conceptId) || extraIds.has(extra.conceptId)) {
      invalid(`edits.extras[${i}].conceptId`, 'Duplicate concept.');
    }
    extraIds.add(extra.conceptId);
  }
  for (const key of Object.keys(settings.selection?.sections ?? {})) {
    if (!Object.hasOwn(corpus.sectionById, key)) invalid(`settings.selection.sections.${key}`, 'Unknown section.');
  }
  for (const [path, values] of [['settings.selection.items', settings.selection?.items], ['edits.overrides', edits?.overrides]]) {
    for (const key of Object.keys(values ?? {})) {
      if (!Object.hasOwn(corpus.concepts, key) && !extraIds.has(key)) invalid(`${path}.${key}`, 'Unknown concept.');
    }
  }
  const presets = JSON.parse(await ctx.loadText('data/presets.json'));
  const base = makeSheetSpec(ctx, presets, { target, source });
  const presetId = settings.paper?.presetId;
  if (presetId !== undefined && !Object.hasOwn(ctx.corpus.paper, presetId)) invalid('settings.paper.presetId', 'Unknown paper preset.');
  const paper = presetId === undefined ? base.paper : paperSpec(ctx.corpus, presetId);
  const spec = { ...base, ...settings,
    geometry: { ...base.geometry, ...settings.geometry },
    paper: { ...paper, ...settings.paper },
  };
  if (!spec.autoFaces && !spec.geometry.faces) invalid('settings.geometry.faces', 'Choose a positive fixed face count.');
  const { plan } = await buildSheet(ctx, spec, edits);
  if (!plan.faces.length || plan.warnings.some((w) => w.severity === 'error')) {
    throw Object.assign(new Error('The requested content does not fit.'), { code: 'layout_failed', issues: plan.warnings });
  }
  return { spec, plan };
}
