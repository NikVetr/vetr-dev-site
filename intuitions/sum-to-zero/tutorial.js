import { tutorial } from '../../shared/tutorial/tutorial.js';

tutorial({
  app: 'intuitions', page: 'sum-to-zero', guided: true,
  steps: [
    {
      target: '#diagram', title: 'Start with the figure',
      text: '<p>Read the question above the figure. Before you try the experiment, predict which marks will move. Select the figure for a larger view.</p>',
    },
    {
      target: '#controls', title: 'Test your prediction', reveal: ['#caption'],
      text: '<p>Change a value or select a different option. The explanation below the figure follows the numbers. Reset brings back the original example.</p>',
    },
    {
      target: '#answer summary', title: 'Check your reasoning',
      text: '<p>After the derivation, think through the question and open the answer to compare.</p>',
      done: { when: () => document.getElementById('answer').hasAttribute('open') },
      reaction: 'The next lesson continues the argument from here.',
    },
    {
      target: '#open-guide', title: 'Find a proof',
      text: '<p>All lessons &amp; papers includes a notation guide. Search by topic or section to find the related experiments.</p>',
    },
  ],
});
