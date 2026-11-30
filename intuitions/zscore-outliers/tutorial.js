// The outlier-removal entry's tutorial, with Monte (the Academic tools' guide): pull the groups apart, make one group
// small, read what pooling removes, sweep a parameter and reset. The format is in shared/tutorial/README.md.
import { tutorial } from '../../shared/tutorial/tutorial.js';

const value = (/** @type {string} */ id) => Number(/** @type {HTMLInputElement} */ (document.getElementById(id)).value);

tutorial({
  app: 'intuitions',
  page: 'zscore-outliers',
  steps: [
    {
      target: '#density-plot', title: 'Two groups, two rules',
      text: '<p>Groups A and B are pooled, then every value more than <var>z</var> standard deviations from the pooled mean is removed. Darker fill is what gets removed. Solid lines are the pooled cutoffs; dashed lines are each group’s own.</p>',
      action: 'present',
    },
    {
      target: '#meanDifference-range', title: 'Pull the groups apart', reveal: ['#density-plot'],
      text: '<p>Drag <b>Mean difference</b> to 3 SD or more, or type it in the box beside its name.</p>',
      action: 'drag',
      done: { on: 'input', at: '#meanDifference-range, #meanDifference-number', when: () => value('meanDifference-number') >= 3 },
      reaction: 'The gap between the groups widens the pooled SD, so the pooled cutoffs move out.',
    },
    {
      target: '#readout', title: 'What pooling removes', reveal: ['#table-body'],
      text: '<p>This line and the table below it compare the two rules. Stratifying removes the same share of every group; pooling does not.</p>',
    },
    {
      target: '#proportionA-range', title: 'Make B a small group', reveal: ['#readout'],
      text: '<p>Set <b>Share of the data in A</b> to 95%. Then read the line above again.</p>',
      action: 'drag',
      done: { on: 'input', at: '#proportionA-range, #proportionA-number', when: () => value('proportionA-number') >= 95 },
      reaction: 'A small group far from the majority loses several times its share to the pooled cutoff.',
    },
    {
      target: '#sweep', title: 'Across a range', reveal: ['#sweep-plot'],
      text: '<p>The chart below repeats the comparison across a range of one parameter. Choose <b>cutoffs</b> here, or drag across the chart to set the value.</p>',
      done: { on: 'change', at: '#sweep' },
      reaction: 'Each line is one group’s share removed by pooling.',
    },
    {
      target: '#reset', title: 'Start again',
      text: '<p><b>Reset</b> returns every control to its first value. The notes below the figures explain the method.</p>',
      action: 'tap',
      done: { on: 'click', at: '#reset' },
      reaction: 'Back to the start.',
    },
  ],
});
