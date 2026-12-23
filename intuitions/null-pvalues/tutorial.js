import { tutorial } from '../../shared/tutorial/tutorial.js';
import { setPair } from '../lib/tutorial.js';

tutorial({
  app: 'intuitions', page: 'null-pvalues', guided: true,
  steps: [
    {
      target: '.panel-nav a[href="#autocorrelation"]', title: 'What can create false alarms?',
      text: '<p>Each panel compares two tests on data where a null hypothesis holds. Try the fourth panel to see how an apparent relationship can arise when nearby observations resemble one another.</p>',
    },
    {
      target: '#autocorrelation-phi-range', title: 'Two unrelated series', reveal: ['#autocorrelation-readout'],
      text: '<p>Slide <b>Autocorrelation</b> to 0. Each observation is independent of the previous one. How often does a test find a relationship by chance?</p>',
      done: setPair('autocorrelation-phi', v => v === 0, '#autocorrelation-figure'),
      reaction: 'The false-positive rate should be close to the chosen threshold, α.',
    },
    {
      target: '#autocorrelation-phi-range', title: 'Give each series a memory', reveal: ['#autocorrelation-readout'],
      text: '<p>Raise <b>Autocorrelation</b> to 0.8 or more. The two series still have nothing to do with each other.</p>',
      done: setPair('autocorrelation-phi', v => v >= 0.8, '#autocorrelation-figure'),
      reaction: 'Neighbours now move together. Treating them as independent exaggerates the evidence for a correlation.',
    },
    {
      target: '#autocorrelation-rate', title: 'Count false alarms', reveal: ['#autocorrelation-legend'],
      text: '<p>Compare the marks at the vertical line with the dashed reference. A mark above it means the test reports too many small p-values. Which test gets closer?</p>',
    },
  ],
});
