import { tutorial } from '../shared/tutorial/tutorial.js';

tutorial({
  app: 'intuitions', page: 'forecast-calibration', guided: true,
  steps: [
    {
      target: '.predictions thead', title: 'What came true?',
      text: '<p>Each row pairs a forecast probability with a yes or no outcome. Use the current table. If it’s empty, choose <b>Load example</b>. Complete any flagged rows to see the plot.</p>',
      done: { watch: '#result', when: () => !!document.querySelector('#result:not([hidden], [data-stale])') },
      reaction: 'Forecasts are grouped into bins so you can compare probabilities with the fraction that came true.',
    },
    {
      target: '#plot', title: 'Read one bin',
      text: '<p>Pick a point on the red line. Its horizontal position gives the forecast probability. Its height gives the share that came true. Above the diagonal, more happened than predicted.</p>',
    },
    {
      target: '#new-seed', title: 'Replay with fresh outcomes',
      text: '<p>Choose <b>New seed</b> to simulate another set of worlds. In each world every forecast comes true with its stated probability. Your rows stay fixed.</p>',
      done: { on: 'click', watch: '#result', when: () => {
        const seed = /** @type {HTMLInputElement} */ (document.getElementById('seed'));
        return /** @type {any} */ (window).ForecastCalibration.getResult()?.settings.seed === seed.valueAsNumber;
      } },
      reaction: 'The simulated worlds change while the observed frequencies stay put.',
    },
    {
      target: '#plot', title: 'How unusual is the gap?',
      text: '<p>The thin lines show how far even calibrated forecasts can wander by chance. A triangle marks a bin outside the chosen middle interval of simulated worlds.</p>',
    },
  ],
});
