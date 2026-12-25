import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createSheetContext, buildSheet } from '../core/sheet.js';
import { generateSheet } from '../core/sheet-api.js';
import { makeSheetSpec } from '../core/sheet-spec.js';

const root = new URL('../', import.meta.url);
const ctx = await createSheetContext({
  loadText: rel => readFile(new URL(rel, root), 'utf8'),
  loadBytes: rel => readFile(new URL(rel, root)),
});

test('sheet defaults use the reader accent and the target region, with explicit choices taking precedence', async () => {
  const presets = JSON.parse(await ctx.loadText('data/presets.json'));
  const pair = { source: 'es', target: 'zh-Hans' };
  const spec = makeSheetSpec(ctx, presets, pair);
  assert.equal(spec.accent, 'es-419');
  assert.equal(spec.region, 'CN');
  assert.equal(spec.romanization, 'pinyin');
  const chosen = makeSheetSpec(ctx, presets, { ...pair, region: 'SG', paper: 'laser-a4-plain' });
  assert.equal(chosen.region, 'SG');
  assert.equal(chosen.paper.presetId, 'laser-a4-plain');
  assert.equal(makeSheetSpec(ctx, presets, { ...pair, target: 'qya' }).region, '');
  assert.throws(() => makeSheetSpec(ctx, presets, { ...pair, geometry: 'missing' }), /no geometry preset/);
});

test('the request API resolves registry defaults and uses the studio solver', async () => {
  const request = { source: 'en', target: 'es', settings: { inkMode: 'mono' } };
  const { spec, plan } = await generateSheet(ctx, request);
  assert.equal(spec.inkMode, 'mono');
  assert.ok(plan.faces.length > 0);
  assert.deepEqual(plan, (await buildSheet(ctx, spec)).plan);
  await assert.rejects(generateSheet(ctx, { ...request, settings: { themeId: 'missing' } }), { code: 'invalid_request' });
});

test('the API names invalid fields and rejects combinations with no drawable area', async () => {
  const extra = { conceptId: 'new', sectionId: 'unknown', template: 'entry', weight: 1, values: { script: 'Hola' } };
  const valid = { ...extra, sectionId: 'social-basics' };
  /** @type {[object, string][]} */
  const cases = [
    [{ target: 'missing' }, 'target'],
    [{ unknown: true }, 'unknown'],
    [{ settings: { scale: Number.NaN } }, ''],
    [{ source: 'morse' }, 'source'],
    [{ settings: { source: 'fr' } }, 'settings'],
    [{ settings: { paper: { presetId: 'missing' } } }, 'settings.paper.presetId'],
    [{ settings: { accent: 'unknown' } }, 'settings.accent'],
    [{ settings: { region: 'XXX' } }, 'settings.region'],
    [{ settings: { fieldSet: [] } }, 'settings.fieldSet'],
    [{ settings: { geometry: { pageW: 10 } } }, 'settings.geometry'],
    [{ settings: { geometry: { columnGap: 200 } } }, 'settings.geometry'],
    [{ settings: { geometry: { reserve: { top: 0.6, bottom: 0.4 } } } }, 'settings.geometry'],
    [{ settings: { autoFaces: false, geometry: { faces: 0 } } }, 'settings.geometry.faces'],
    [{ settings: { selection: { items: {}, sections: { missing: false } } } }, 'settings.selection.sections.missing'],
    [{ settings: { selection: { items: { missing: true }, sections: {} } } }, 'settings.selection.items.missing'],
    [{ edits: { extras: [extra] } }, 'edits.extras[0].sectionId'],
    [{ edits: { extras: [valid, valid] } }, 'edits.extras[1].conceptId'],
    [{ edits: { extras: [{ ...valid, conceptId: 'social-basics.hello' }] } }, 'edits.extras[0].conceptId'],
    [{ edits: { extras: 'invalid' } }, 'edits'],
    [{ edits: { overrides: { missing: { include: false } } } }, 'edits.overrides.missing'],
  ];
  for (const [patch, path] of cases) {
    await assert.rejects(generateSheet(ctx, { target: 'es', source: 'en', ...patch }),
      (/** @type {any} */ err) => err.code === 'invalid_request' && err.issues[0].path === path, path);
  }
  await assert.rejects(generateSheet(ctx, null), { code: 'invalid_request' });
});

test('paper overrides keep the other values from the requested printer preset', async () => {
  const sections = Object.fromEntries(ctx.corpus.sections.map(s => [s.section_id, s.section_id === 'social-basics']));
  const { spec } = await generateSheet(ctx, { target: 'es', source: 'en', settings: {
    paper: { presetId: 'laser-a4-plain', nonprintablePt: 16 },
    selection: { sections, items: {} },
  } });
  assert.equal(spec.paper.nonprintablePt, 16);
  assert.equal(spec.paper.minSizeDelta, Number(ctx.corpus.paper['laser-a4-plain'].min_size_delta));
  assert.equal(spec.paper.minRulePt, Number(ctx.corpus.paper['laser-a4-plain'].min_rule_pt));
});

test('a custom concept can be selected and edited by ID in the same request', async () => {
  const sections = Object.fromEntries(ctx.corpus.sections.map(s => [s.section_id, s.section_id === 'social-basics']));
  const { plan } = await generateSheet(ctx, {
    target: 'es', source: 'en',
    settings: { selection: { sections, items: { custom: true } } },
    edits: {
      extras: [{ conceptId: 'custom', sectionId: 'social-basics', template: 'entry',
        weight: 1, values: { script: 'Gracias', gloss: 'Thanks' } }],
      overrides: { custom: { values: { script: 'Mil gracias' } } },
    },
  });
  assert.ok(plan.faces.some(face => face.hits.some(hit => hit.conceptId === 'custom')));
  assert.ok(plan.faces.some(face => face.runs.map(run => run.text).join(' ').includes('Mil gracias')));
});

test('an inclusion-only override preserves the original text of a note', async () => {
  const id = 'numbers-money.number-and-classifier-notes';
  const sections = Object.fromEntries(ctx.corpus.sections.map((s) => [s.section_id, s.section_id === 'numbers-money']));
  const request = { target: 'zh-Hans', source: 'en', settings: { selection: { sections, items: {} } } };
  const { spec, plan } = await generateSheet(ctx, { ...request, edits: { overrides: { [id]: { include: true } } } });
  const original = await buildSheet(ctx, spec);
  assert.ok(original.blocks.some((b) => b.kind === 'note' && b.conceptId === id && b.text));
  assert.deepEqual(plan, original.plan);
});

test('the API exposes fitting errors with the solver warnings', async () => {
  await assert.rejects(generateSheet(ctx, { target: 'es', source: 'en',
    settings: { geometry: { faces: 1 }, autoFaces: false, scale: 1 } }),
    (/** @type {any} */ err) => err.code === 'layout_failed'
      && err.issues.some((/** @type {any} */ w) => w.severity === 'error'));
});
