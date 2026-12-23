import { tutorial } from '../shared/tutorial/tutorial.js';

/** @param {string} id */
function show(id) {
  const toggle = document.getElementById('toggle-' + id);
  if (toggle?.getAttribute('aria-pressed') === 'false') toggle.click();
}

tutorial({
  app: 'stan2r', guided: true,
  steps: [
    {
      title: 'Start with a Stan model', target: '#source', prepare: () => show('code'),
      text: '<p>The example loads automatically. Read the <b>model</b> block to see which distributions connect the parameters to the observations. After an edit, use <b>Load</b> to rebuild the graph.</p>',
    },
    {
      title: 'Follow a variable', prepare: () => show('spec'),
      target: () => document.querySelector('[data-equation-control="mu"]:enabled') || document.querySelector('.equation-line:enabled') || document.querySelector('#model-spec'),
      get text() { return document.querySelector('.equation-line:enabled')
        ? '<p>Under <b>Model specification</b>, select an equation by its line number. Try <b>mu</b> in the normal example. Its node opens in the graph.</p>'
        : '<p>Use <b>Load</b> after editing the source. Once the model is ready, select a line number in <b>Model specification</b> to see the variable in the graph.</p>'; },
      get done() { return document.querySelector('.equation-line:enabled')
        ? { on: /** @type {const} */ ('click'), at: '.model-equation:has(button:enabled)' } : undefined; },
      reaction: 'The same variable is selected in the graph.',
    },
    {
      title: 'Trace the dependencies', target: '#graph-view',
      text: '<p>Change <b>View</b>. The plate diagram groups repeated elements. Dependency flow lets you trace the arrows from inputs to predictions.</p>',
      done: { on: 'change' }, reaction: 'The view changed. The model stayed the same.',
    },
    {
      title: 'Simulate before fitting', target: '#simulation-draws',
      text: '<p>Change <b>Draws</b> to simulate again. The histograms show what the priors imply for parameters and observations before fitting to data.</p>',
      done: { on: 'change' }, reaction: 'More draws usually give smoother histograms.',
    },
    {
      title: 'Read the predictions', target: '#distribution-title',
      prepare: () => { if (document.getElementById('distribution-content')?.hidden) document.getElementById('toggle-distributions')?.click(); },
      text: '<p>Check whether the simulated observations look plausible. To try a different prior, expand a parameter in the graph and adjust a slider. The original distribution stays visible for comparison.</p>',
    },
    {
      title: 'Export your model', target: '.export-panel summary',
      text: '<p>Open <b>Export this model</b> to generate LaTeX equations, Python code or an R translation. Check the scope shown for each format before using it.</p>',
    },
  ],
});
