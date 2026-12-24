import { tutorial } from '../../shared/tutorial/tutorial.js';
import { setPair } from '../lib/tutorial.js';

tutorial({
  app: 'intuitions', page: 'backpack-fallacy', guided: true,
  steps: [
    {
      target: '.panel-nav a[href="#at"]', title: 'Which study found the bigger effect?',
      text: '<p>Imagine a small study and a large one reporting the same p-value. In the second panel you can compare the true differences that could have produced those results.</p>',
    },
    {
      target: '[data-at="1.30103"]', title: 'A tie at 0.05', result: '#at-readout',
      text: '<p>Choose <b>0.05</b> for both studies. If the smaller one had a harder time reaching that p-value, is its true effect probably larger?</p>',
      done: setPair('at-at', v => v === 1.301, '#at-figures'),
      reaction: 'Read the chance for each comparison. Above 50% favours the smaller study.',
    },
    {
      target: '#at-plot', title: 'Look past the estimate',
      text: '<p>Each row shows plausible true effects for one study size. The marker is the median and the thick bar spans the middle half. Which row leaves the most uncertainty?</p>',
    },
    {
      target: '[data-at="7.30103"]', title: 'A much smaller p-value', result: '#at-readout',
      text: '<p>Now choose <b>5 × 10⁻⁸</b>. Check the chances against 50% again. Correct any flagged group sizes first.</p>',
      done: setPair('at-at', v => v === 7.301, '#at-figures'),
      reaction: 'A surprising estimate can come from a large true effect or a lucky sample. The answer depends on how common large effects are.',
    },
    {
      target: '#at-table', title: 'Compare the medians',
      text: '<p>Compare the medians. Then switch <b>True group means drawn from</b> above from Cauchy to a normal distribution. At the same p-value, does the smaller study still look more likely to have the larger effect?</p>',
    },
  ],
});
