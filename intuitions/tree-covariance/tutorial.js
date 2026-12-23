import { tutorial } from '../../shared/tutorial/tutorial.js';

// The symmetric matrix highlights both entries for a pair, one for a single tip.
const selectedCells = () => document.querySelectorAll('#covariance-matrix [aria-pressed="true"]').length;

tutorial({
  app: 'intuitions', page: 'tree-covariance', guided: true,
  steps: [
    {
      target: '#covariance-matrix', title: 'Follow one tip', reveal: ['#covariance-tree'],
      text: '<p>Select a number on the main diagonal of <b>The tips’ covariance</b>, where the row and column name the same tip.</p>',
      done: { on: 'click', at: '#covariance-matrix button', when: () => selectedCells() === 1 },
      reaction: 'The blue path runs all the way to that tip. Its length gives the trait variance here.',
    },
    {
      target: '#covariance-matrix', title: 'Pick two tips', reveal: ['#covariance-tree'],
      text: '<p>Choose an entry off the diagonal. Try B and C on the example tree.</p>',
      done: { on: 'click', at: '#covariance-matrix button', when: () => selectedCells() === 2 },
      reaction: 'Only shared branches count. A zero means the two tips share no branch length.',
    },
    {
      target: '#covariance-new-seed', title: 'Repeat the simulation', reveal: ['#covariance-readout'],
      text: '<p>Choose <b>New draw</b>. The tree stays fixed while the simulated changes along its branches vary.</p>',
      done: { on: 'click' },
      reaction: 'The covariance in the matrix stays the same.',
    },
    {
      target: '#covariance-scatter', title: 'One dot per run',
      text: '<p>Each dot pairs the two tips’ final values in one run. More shared history relative to the two path lengths makes a tighter upward tilt.</p>',
    },
  ],
});
