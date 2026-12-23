import { tutorial } from '../shared/tutorial/tutorial.js';

tutorial({
  app: 'intuitions', guided: true,
  steps: [
    {
      target: '[data-mosaic-key="correlation-geometry"]', title: 'Start with a question',
      text: '<p>Can two variables both track a third closely yet move in opposite directions? <b>The geometry of correlation</b> lets you try it with three arrows. Each card opens a different experiment.</p>',
    },
    {
      target: '#tool-help summary', title: 'Repeat an experiment',
      text: '<p>Open <b>Using Statistical Intuitions</b> for a tip on reproducing a simulation.</p>',
      done: { when: () => !!document.querySelector('#tool-help[open]') },
      reaction: 'Keep the seed fixed while changing a parameter. Change the seed to see how much luck matters.',
    },
    {
      target: '[data-mosaic-key="probability-puzzles"]', title: 'Try a puzzle',
      text: '<p>After <b>Done</b>, open <b>Probability puzzles</b> to compare a simulation with an exact answer. Each entry has its own tour. Use the path at the top to return here.</p>',
    },
  ],
});
