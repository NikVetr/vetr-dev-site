import { tutorial } from '../shared/tutorial/tutorial.js';

/** @param {string} id */
function show(id) {
  const toggle = document.getElementById('toggle-' + id);
  if (toggle?.getAttribute('aria-pressed') === 'false') toggle.click();
}

const model = {
  target: '#build-model', watch: '#build-model, #model-spec, #explore-stale, #explore-error',
  when: () => !!document.querySelector('#build-model:enabled') && !!document.querySelector('.equation-line:enabled')
    && !document.querySelector('#explore-error:not([hidden]), #explore-stale:not([hidden])'),
  text: '<p>Wait for the model to load. If it fails, fix the flagged source or data and choose <b>Load</b>. Choosing an example such as <b>Normal observations</b> replaces your edits.</p>',
};
const predictions = {
  ...model, watch: model.watch + ', #marginals',
  when: () => model.when() && !!document.querySelector('#marginals:not(.is-stale) [data-marginal] svg'),
  text: '<p>Wait for the histograms. If the inputs changed or simulation failed, correct the model or data and choose <b>Load</b> again.</p>',
};

tutorial({
  app: 'stan2r', guided: true,
  steps: [
    {
      title: 'Start with a Stan model', target: '#source', prepare: () => show('code'),
      text: '<p>The example loads automatically. Read the <b>model</b> block to see which distributions connect the parameters to the observations. After an edit, use <b>Load</b> to rebuild the graph.</p>',
    },
    {
      title: 'Follow a variable', requires: model, prepare: () => show('spec'),
      target: () => document.querySelector('[data-equation-control="mu"]:enabled') || document.querySelector('.equation-line:enabled') || document.querySelector('#model-spec'),
      text: '<p>Under <b>Model specification</b>, select an equation by its line number. Try <b>mu</b> in the normal example. Its node opens in the graph.</p>',
      done: { on: 'click', at: '.model-equation:has(button:enabled)' },
      reaction: 'The same variable is selected in the graph.',
    },
    {
      title: 'Trace the dependencies', requires: model, target: '#graph-view',
      text: '<p>Change <b>View</b>. The plate diagram groups repeated elements. Dependency flow lets you trace the arrows from inputs to predictions.</p>',
      done: { on: 'change' }, reaction: 'The view changed. The model stayed the same.',
    },
    {
      title: 'Simulate before fitting', requires: model, target: '#simulation-draws',
      text: '<p>Change <b>Draws</b> to simulate again. The histograms show what the priors imply for parameters and observations before fitting to data.</p>',
      done: { on: 'change', watch: '#marginals', when: predictions.when }, reaction: 'More draws usually give smoother histograms.',
    },
    {
      title: 'Read the predictions', requires: predictions,
      target: () => document.querySelector('[data-marginal="y"]:has(svg)') ?? document.querySelector('[data-marginal]:has(svg)'),
      prepare: () => { if (document.getElementById('distribution-content')?.hidden) document.getElementById('toggle-distributions')?.click(); },
      text: '<p>Check whether the simulated observations look plausible. To try a different prior, expand a parameter in the graph and adjust a slider. The original distribution stays visible for comparison.</p>',
    },
    {
      title: 'Export your model', requires: predictions, target: '.export-panel summary',
      text: '<p>Open <b>Export this model</b> to generate LaTeX equations, Python code or an R translation. Check the scope shown for each format before using it.</p>',
    },
  ],
});
