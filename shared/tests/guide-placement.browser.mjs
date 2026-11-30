// node --test shared/tests/guide-placement.browser.mjs   (BROWSER_ENGINE=webkit for WebKit; PLAYWRIGHT=<path>)
// For every step of the app tutorials and the Agent Bar and ROTA tours, at a desktop and a phone width: the guide,
// peeking from behind the panel, covers no visible text, no control, not the step's target nor its reveal regions with
// what shows past the panel's edge (text under the panel is hidden by it, so it does not count), and none of the
// panel's own words and buttons with its paws; and the panel covers neither the target nor the reveal regions. Where
// a phone leaves no way to keep the panel off the target, the step is named in EXCEPTIONS with the reason; a named
// exception that does not happen in this browser is reported, so the list can be pruned.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../../scripts/landing-art/browser.mjs';

const engine = /** @type {'chromium' | 'webkit'} */ (process.env.BROWSER_ENGINE ?? 'chromium');
const TOURS = [
  { name: 'travel-prompt', path: 'travel-prompt/?tutorial', layer: '.tutorial-layer', api: 'vetrTutorial' },
  { name: 'crossword', path: 'crossword/?tutorial', layer: '.tutorial-layer', api: 'vetrTutorial' },
  { name: 'intuitions', path: 'intuitions/zscore-outliers/?tutorial', layer: '.tutorial-layer', api: 'vetrTutorial' },
  { name: 'agent-bar', path: 'agent-bar/?tour', layer: '#tour', api: 'AgentBarDemo.tour' },
  { name: 'rota', path: 'rota/?tour=1', layer: '#guide', api: 'RotaDemo.tour' },
];
const SIZES = [{ width: 1280, height: 860 }, { width: 390, height: 844 }];

/** Steps where the panel cannot keep off the target, by tour@width and step number, with the reason. */
const EXCEPTIONS = {
  'intuitions@390 step 2': 'the figure and the Mean difference slider below it are taller together than the screen above the panel',
  'rota@1280 step 19': 'the last step is about the whole "What\'s real here" section, taller than the screen',
  ...Object.fromEntries([1, 2, 4, 5, 6, 7, 8, 10, 11, 12, 14, 15, 17, 18, 19].map((n) => [`rota@390 step ${n}`,
    'on a phone each ROTA window fills the screen below its tabs, so the panel has to lie over the window it is about'])),
};

for (const tour of TOURS) {
  for (const size of SIZES) {
    test(`${tour.name} at ${size.width} px: the guide covers nothing it should not, the panel keeps off the target`, async () => {
      const app = await openPage(tour.path, { engine, ...size, touch: size.width < 600 });
      const { page } = app;
      try {
        await page.locator(`${tour.layer} .tour-panel`).waitFor({ state: 'visible' });
        const total = await page.evaluate(async (api) => {
          const t = api.split('.').reduce((o, k) => o[k], /** @type {any} */ (window));
          const s = await t.state?.();
          return s?.total ?? t.length ?? 12;
        }, tour.api);
        /** @type {string[]} */
        const problems = [];
        const edges = new Set();
        for (let i = 0; i < total; i++) {
          await page.evaluate(([api, step]) => { const t = api.split('.').reduce((o, k) => o[k], /** @type {any} */ (window)); return t.go(step); }, /** @type {[string, number]} */ ([tour.api, i]));
          await page.waitForTimeout(450);
          // The panel has landed and the guide has stopped moving (ducked, come out and turned its eyes).
          await page.waitForFunction((layer) => !document.querySelector(layer).getAnimations({ subtree: true }).length
            && !(/** @type {any} */ (window).GuideRig?.scheduledPlayers), tour.layer, { timeout: 10000 });
          await page.waitForTimeout(250);
          const found = await page.evaluate(async ([api, layer]) => {
            const t = api.split('.').reduce((o, k) => o[k], /** @type {any} */ (window));
            const { obstacles, meets } = await import('/shared/tutorial/placement.js');
            const g = await t.geometry();
            const root = document.querySelector(layer);
            const panelEl = root.querySelector('.tour-panel');
            const { text, controls } = obstacles({ exclude: [root] });
            const own = obstacles({ root: panelEl, region: panelEl.getBoundingClientRect() });
            const cut = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
            const under = (a) => a.left >= g.panel.left - 0.5 && a.right <= g.panel.right + 0.5 && a.top >= g.panel.top - 0.5 && a.bottom <= g.panel.bottom + 0.5;
            const shows = (box) => (o) => meets(o, box) && !under(cut(o, box));   // the panel hides what is under it
            const out = [];
            const hosts = root.querySelectorAll('.tour-peek:not([hidden])');
            if (hosts.length !== Number(!!g.guide)) out.push('visible guide count disagrees with geometry');
            if (g.guide) {
              const edge = hosts[0]?.dataset.edge;
              const gap = { top: g.panel.top - g.guide.out.bottom, bottom: g.guide.out.top - g.panel.bottom,
                left: g.panel.left - g.guide.out.right, right: g.guide.out.left - g.panel.right }[edge];
              if (Math.abs(gap) > 2) out.push(`guide detached from the ${edge} edge by ${gap}px`);
              const past = g.guide.out, over = g.guide.over;
              if (text.some(shows(past))) out.push('guide over text');
              if (controls.some(shows(past))) out.push('guide over a control');
              if (g.target && shows(past)(g.target)) out.push('guide over the target');
              if (g.reveal.some(shows(past))) out.push('guide over a reveal region');
              if (over.right > over.left && [...own.text, ...own.controls].some((o) => meets(o, over))) out.push('guide over the panel’s words');
            }
            if (g.target && meets(g.panel, g.target)) out.push('panel over the target');
            if (g.reveal.some((r) => meets(g.panel, r))) out.push('panel over a reveal region');
            return { out, edge: hosts[0]?.dataset.edge };
          }, /** @type {[string, string]} */ ([tour.api, tour.layer]));
          const key = `${tour.name}@${size.width} step ${i + 1}`;
          const named = EXCEPTIONS[key];
          if (found.out.length && !named) problems.push(`${key}: ${found.out.join(', ')}`);
          if (!found.out.length && named) console.log(`# ${key}: named as an exception but fine in ${engine}`);
          if (found.out.length && named) console.log(`# ${key}: ${found.out.join(', ')} (named: ${named})`);
          if (found.edge) edges.add(found.edge);
          console.log(`# ${key}: guide ${found.edge ? 'peeks from the ' + found.edge + ' edge' : 'hidden'}`);
        }
        if (tour.name === 'agent-bar' && size.width === 1280) {
          assert.ok(edges.has('left') && edges.has('right'), 'Monte uses both side edges during the desktop tour');
        }
        assert.deepEqual(problems, []);
        assert.deepEqual(app.errors, []);
      } finally { await app.close(); }
    });
  }
}
