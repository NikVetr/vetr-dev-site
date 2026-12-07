import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NameTagsError, submit } from '../core/index.js';
import { entryKeys, keepUncheckedFits } from '../selected-fits.js';
import { BALANCED_STYLE } from '../presets.js';

const request = { names: ['Ada Lovelace', 'Alan Turing', 'Ada Lovelace'], cells: [1, 2, 1], style: BALANCED_STYLE };

test('fixed fits skip BFGS, keep their SVG and preserve the seeded stream across sheets', () => {
  const baseline = submit(request);
  const keys = entryKeys(baseline.tags.map(tag => tag.name));
  assert.notEqual(keys[0], keys[2]);
  const held = new Set(keys.slice(0, 2));
  const partial = keepUncheckedFits(request, request, baseline.tags, held);
  const fitted = new Set();
  assert.deepEqual(submit(partial, { onFitTrace: index => fitted.add(index) }), baseline);
  assert.deepEqual([...fitted], [2]);

  const changed = { ...partial, style: { ...BALANCED_STYLE, prop_dist: 0.3, degree_name_overlap: 0.4,
    optimizer: { ...BALANCED_STYLE.optimizer, mean_ntwists: 2.2, restarts: 8 } } };
  const mixed = submit(changed);
  const drawingCache = { context: '', cells: new Map() };
  const fitCache = new Map();
  assert.deepEqual(submit(request, { drawingCache, fitCache }), baseline);
  const heldCell = drawingCache.cells.get(0);
  assert.deepEqual(submit(changed, { drawingCache, fitCache }), mixed);
  assert.equal(drawingCache.cells.get(0), heldCell, 'the worker reuses the finished drawing');
  const corners = { ...changed, decoration: 'corners' };
  assert.deepEqual(submit(corners, { drawingCache, fitCache }), submit(corners));
  assert.notEqual(drawingCache.cells.get(0), heldCell, 'new artwork invalidates held drawings');
  assert.equal(mixed.sheets[0].svg, baseline.sheets[0].svg);
  assert.notEqual(mixed.sheets[1].svg, baseline.sheets[1].svg);
  assert.deepEqual(mixed.tags.slice(0, 2), baseline.tags.slice(0, 2));
  const allHeld = keepUncheckedFits({ ...request, style: changed.style }, changed, mixed.tags, new Set(keys));
  const replay = submit(JSON.parse(JSON.stringify(allHeld)), { onFitTrace: () => assert.fail('unchecked tag entered BFGS') });
  assert.deepEqual(replay, mixed);
  const broken = structuredClone(allHeld);
  broken.names[0].fixed_fit.h2 = -1;
  assert.throws(() => submit(broken), e => e instanceof NameTagsError && e.issues.some(issue => issue.path === 'names[0].fixed_fit.h2'));
});

test('manual starting height and twist aspect reach the numerical solver', () => {
  /** @type {Parameters<NonNullable<Parameters<typeof submit>[1]['onFitTrace']>>[1][]} */
  const runs = [];
  submit({ names: ['Ada Lovelace'], style: { optimizer: { start_h2: 0.45, mean_iar2f: 0.75, restarts: 3 } } },
    { onFitTrace: (_, trace) => runs.push(trace) });
  const first = runs[0];
  assert.equal(first.geometry.meanIar2f, 0.75);
  assert.equal(first.steps[0].par[2], 0.45 * first.geometry.totalHeight);
});
