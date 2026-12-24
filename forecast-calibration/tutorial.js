import { tutorial } from '../shared/tutorial/tutorial.js';

const fresh = () => !!document.querySelector('#result:not([hidden], [data-stale])');
const invalid = () => document.querySelector('[aria-invalid="true"]');

const forecasts = {
  when: fresh, watch: '#result, #rows',
  target: () => invalid() || document.querySelector('#load-example'),
  text: '<p>Correct any flagged rows or settings and wait for the plot to update. For an empty table, choose <b>Load example</b>.</p>',
};

tutorial({
  app: 'intuitions', page: 'forecast-calibration', guided: true,
  steps: [
    {
      target: () => invalid() || document.querySelector(document.querySelector('#rows tr') ? '.predictions thead' : '#load-example'), title: 'What came true?',
      text: '<p>Each row pairs a forecast probability with a yes or no outcome. Use the current table. If it’s empty, choose <b>Load example</b>. Correct any flagged rows or settings to see the plot.</p>',
      done: { watch: '#rows, #result', when: fresh },
      reaction: 'Forecasts are grouped into bins so you can compare probabilities with the fraction that came true.',
    },
    {
      target: '#plot', requires: forecasts, title: 'Read one bin',
      text: '<p>Choose a red point. In the example, try the 50% bin. Its horizontal position gives the forecast probability. Its height gives the share that came true. Above the diagonal, more happened than predicted.</p>',
    },
    {
      target: () => invalid() ?? document.getElementById('new-seed'), title: 'Replay with fresh outcomes',
      text: '<p>Correct any flagged inputs, then choose <b>New seed</b> to simulate another set of worlds. These simulations treat outcomes as independent. Related events may move together in real life. Your rows stay fixed.</p>',
      done: { on: 'click', at: '#new-seed', watch: '#result', when: () => {
        const seed = /** @type {HTMLInputElement} */ (document.getElementById('seed'));
        return fresh() && /** @type {any} */ (window).ForecastCalibration.getResult()?.settings.seed === seed.valueAsNumber;
      } },
      reaction: 'The simulated worlds change while the observed frequencies stay put.',
    },
    {
      target: '.bins thead', requires: forecasts, reveal: ['#bins tr:first-child'], title: 'How unusual is the gap?',
      text: '<p>In the first row, compare <b>Happened</b> with the middle interval of simulated worlds in the same row. With several bins and simulated worlds visible, thin lines show possible outcomes. A triangle marks a bin outside the chosen middle interval of simulated worlds.</p>',
    },
  ],
});
