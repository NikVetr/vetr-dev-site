const { test, expect } = require('@playwright/test');
test.setTimeout(60000);

test.beforeEach(async ({ page }) => { await page.goto('./'); await page.waitForSelector('#panels canvas'); });

test('worker execution matches direct execution for every search strategy', async ({ page }) => {
  const comparisons = await page.evaluate(async () => {
    const { optimizePalette } = await import('./optimizer/optimizePalette.js');
    const { optimizePaletteInWorker } = await import('./optimizer/workerClient.js');
    const base = { colorSpace: 'oklab', cvdModel: 'machado2009', nColsToAdd: 2,
      gamutPreset: 'srgb', clipToGamutOpt: true, colorblindSafe: true,
      colorblindWeights: { none: 0.25, deutan: 0.25, protan: 0.25, tritan: 0.25 },
      constrain: true, widths: [0.65, 0, 0], constraintMode: { l: 'hard', a: 'hard', b: 'hard' },
      constraintTopology: 'contiguous', nOptimRuns: 4, nmIterations: 80, seed: 181, maxEvaluationsPerRun: 160 };
    const out = [];
    for (const searchStrategy of ['random', 'adaptive', 'hybrid', 'population']) {
      const config = { ...base, searchStrategy };
      const directEvents = [], workerEvents = [];
      const direct = await optimizePalette(['#4477AA'], config, { onProgress: p => directEvents.push(p) });
      const worker = await optimizePaletteInWorker(['#4477AA'], config, { onProgress: p => workerEvents.push(p) });
      out.push({ direct, worker, directEvents, workerEvents });
    }
    return out;
  });
  for (const { direct, worker, directEvents, workerEvents } of comparisons) {
    expect(worker).toEqual(direct);
    expect(workerEvents).toEqual(directEvents);
  }
});

test('aborting a worker retains its last completed checkpoint and allows no late callbacks', async ({ page }) => {
  const data = await page.evaluate(async () => {
    const { optimizePaletteInWorker } = await import('./optimizer/workerClient.js');
    const controller = new AbortController();
    let checkpoint, callbacks = 0;
    const result = await optimizePaletteInWorker(['#4477AA'], { colorSpace: 'oklab', nColsToAdd: 3,
      gamutPreset: 'srgb', clipToGamutOpt: true, colorblindSafe: false, colorblindWeights: { none: 1 },
      widths: [0.65, 0, 0], constrain: true, nOptimRuns: 100, nmIterations: 100, seed: 10 }, {
      signal: controller.signal, onVerbose: () => callbacks++, onProgress: progress => {
        checkpoint = progress.checkpoint;
        controller.abort();
      },
    });
    const before = callbacks;
    await new Promise(resolve => setTimeout(resolve, 50));
    return { result, checkpoint, before, after: callbacks };
  });
  expect(data.result.cancelled).toBe(true);
  expect(data.result.value).toBe(data.checkpoint.value);
  expect(data.result.newHex).toEqual(data.checkpoint.newHex);
  expect(data.after).toBe(data.before);
});

test('worker errors are explicit and a new search can succeed afterwards', async ({ page }) => {
  const errors = await page.evaluate(async () => {
    const { optimizePaletteInWorker } = await import('./optimizer/workerClient.js');
    const config = { colorSpace: 'oklab', nColsToAdd: 1, nOptimRuns: 1, nmIterations: 10,
      colorblindSafe: false, colorblindWeights: { none: 1 }, seed: 10 };
    let error;
    try { await optimizePaletteInWorker([], { ...config, searchStrategy: 'missing' }); } catch (e) { error = e.message; }
    const result = await optimizePaletteInWorker([], config);
    const aborted = new AbortController(); aborted.abort();
    const cancelled = await optimizePaletteInWorker([], config, { signal: aborted.signal });
    return { error, score: result.value, cancelled: cancelled.cancelled };
  });
  expect(errors.error).toContain('Unknown search strategy');
  expect(Number.isFinite(errors.score)).toBe(true);
  expect(errors.cancelled).toBe(true);
});

test('Hybrid is the default, the page says so, and population search supports history and reset', async ({ page }) => {
  await expect(page.locator('#search-strategy')).toHaveValue('hybrid');
  await expect(page.locator('#search-strategy-note')).toContainText('Hybrid is the default');
  await expect(page.locator('#search-strategy-note')).toContainText('choose Classic to repeat them');
  await page.selectOption('#search-strategy', 'population');
  await page.click('#undo-btn');
  await expect(page.locator('#search-strategy')).toHaveValue('hybrid');
  await page.click('#redo-btn');
  await expect(page.locator('#search-strategy')).toHaveValue('population');
  await page.click('#reset-btn');
  await expect(page.locator('#search-strategy')).toHaveValue('hybrid');
});
