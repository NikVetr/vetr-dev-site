import { tutorial } from '../shared/tutorial/tutorial.js';

function histogram() {
  const tab = document.getElementById('chart-tab-histogram');
  if (tab?.ariaSelected === 'false') tab.click();
}

function quantiles() {
  histogram();
  const tab = document.getElementById('results-tab-quantiles');
  if (tab?.ariaSelected === 'false') tab.click();
}

tutorial({
  app: 'ceo-salary-benchmark', guided: true,
  steps: [
    { target: '#chart-tab-histogram', reveal: ['#chart-title'], title: 'Read the distribution',
      text: '<p>Choose <b>Histogram</b> for the role at the top. Check the axis label to see which measure the bars group together.</p>',
      done: { on: 'click' },
      reaction: 'The settings and selected records determine which observations count.' },
    { target: '#bin-count', prepare: histogram, title: 'Change the grouping',
      text: '<p>Move <b>Bars</b> to regroup the observations. Fewer bars give each one a wider range.</p>',
      done: { on: 'input' },
      reaction: 'The shape can change while the underlying values stay the same.' },
    { target: '#quantile-granularity', prepare: quantiles, title: 'Find the middle',
      text: '<p>Choose <b>Deciles</b> under <b>Quantiles</b> to see cutoffs in steps of ten percentage points.</p>',
      done: { when: () => !!document.querySelector('#quantile-granularity option[value="deciles"]:checked') },
      reaction: 'The 50th percentile is the median.' },
    { target: () => document.querySelector('#quantile-grid [aria-label^="50th percentile"]') ?? document.querySelector('#quantile-grid button'),
      prepare: quantiles, reveal: ['#quantile-basis'], title: 'Locate a cutoff',
      text: '<p>Select a cutoff such as the <b>50th percentile</b>. The note above tells you whether the estimates come from weighted records or a fitted curve.</p>',
      done: { on: 'click', at: '#quantile-grid button' },
      reaction: 'Each percentile describes the selected comparison group.' },
    { target: '#chart-tab-scatter', reveal: ['#chart-wrap'], title: 'Compare individual records',
      text: '<p>Switch to <b>Scatterplot</b> to see how two measures vary together. Check both axes before comparing points.</p>',
      done: { on: 'click' },
      reaction: 'Use the table to check which records contribute to the plot.' },
  ],
});
