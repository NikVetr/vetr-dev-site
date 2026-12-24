// The outlier-removal entry's tutorial, with Monte (the Academic tools' guide): pull the groups apart, make one group
// small, read what pooling removes, sweep a parameter and reset. The format is in shared/tutorial/README.md.
import { tutorial } from '../../shared/tutorial/tutorial.js';
import { setPair } from '../lib/tutorial.js';

tutorial({
  app: 'intuitions',
  page: 'zscore-outliers', guided: true,
  steps: [
    {
      target: '#density-plot', title: 'Two groups, two rules',
      text: '<p>Groups A and B are pooled, then every value more than <var>z</var> standard deviations from the pooled mean is removed. Darker fill is what gets removed. Solid lines are the pooled cutoffs; dashed lines are each group’s own.</p>',
    },
    {
      target: '.control:has(#meanDifference-range)', title: 'Pull the groups apart', result: '#density-plot',
      text: '<p>Drag <b>Mean difference</b> to between 3 and 6 SD, or type it in the box beside its name.</p>',
      done: setPair('meanDifference', v => v >= 3),
      reaction: 'The gap between the groups widens the pooled SD, so the pooled cutoffs move out.',
    },
    {
      target: '#table-body', title: 'What pooling removes',
      text: '<p>Compare A and B in <b>Share removed, by group</b>. Stratifying removes the same share of every group; pooling does not.</p>',
    },
    {
      target: '.control:has(#proportionA-range)', title: 'Make B a small group', result: '#table-body',
      text: '<p>Set <b>Share of the data in A</b> to 95%. That leaves B with 5% of the sample. What share of all removals comes from B?</p>',
      done: setPair('proportionA', v => v === 95),
      reaction: 'Compare the B column in “Share of pooled removals” and “Pooled removes”. The first counts B among removals. The second counts removals within B.',
    },
    {
      target: '#sweep', title: 'Across a range', reveal: ['#sweep-plot'],
      text: '<p>The chart below repeats the comparison across a range of one parameter. Choose <b>cutoffs</b>, then try dragging across the chart.</p>',
      done: { when: () => !!document.querySelector('#sweep option[value="z"]:checked') },
      reaction: 'Compare A and B with the pooled total and the stratified reference.',
    },
    {
      target: '#reset', title: 'Start again',
      text: '<p><b>Reset</b> restores the example parameters. Zoom and log scale keep your settings. The notes below the figures explain the method.</p>',
      done: { on: 'click', at: '#reset' },
      reaction: 'Back to the start.',
    },
  ],
});
