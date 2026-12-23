import { tutorial } from '../../shared/tutorial/tutorial.js';

tutorial({
  app: 'intuitions', page: 'trait-evolution', guided: true,
  steps: [
    {
      target: '#tree-time', title: 'Rewind the tree', reveal: ['#tree-phenogram'],
      text: '<p>Drag <b>Time</b> back towards the middle. Each dot marks a lineage alive at that moment. Follow two paths back to where they split.</p>',
      done: { on: 'input', when: () => {
        const time = /** @type {HTMLInputElement} */ (document.getElementById('tree-time'));
        return time.valueAsNumber > 0 && time.valueAsNumber < Number(time.max);
      } },
      reaction: 'The two lineages inherit the same value at the split.',
    },
    {
      target: '#tree-new-seed', title: 'Run history again',
      text: '<p>Choose <b>New draw</b> to simulate the trait again on the same tree.</p>',
      done: { on: 'click' },
      reaction: 'The splits stay in place but the trait follows new paths.',
    },
    {
      target: '#tree-phenogram', title: 'Read the spread',
      text: '<p>The shaded band covers the middle 95% of possible values for a single lineage at each time. Under Brownian motion it widens as random changes accumulate.</p>',
    },
  ],
});
