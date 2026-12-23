import { tutorial } from '../../shared/tutorial/tutorial.js';
import { redraw, setPair } from '../lib/tutorial.js';

tutorial({
  app: 'intuitions', page: 'probability-puzzles', guided: true,
  steps: [
    {
      target: '.panel-nav a[href="#coins"]', title: 'Does a streak predict the next flip?',
      text: '<p>In the fourth puzzle, one coin comes out of a bag. Some coins have heads on both sides. How much can a run of heads tell you about which coin you drew?</p>',
    },
    {
      target: '#coins-heads-range', title: 'Before the first flip', reveal: ['#coins-readout'],
      text: '<p>Draw a coin from a bag of fair and two-headed coins. Set <b>Heads in a row</b> to 0. What is the chance of heads on the next flip?</p>',
      done: setPair('coins-heads', v => v === 0, '#coins-figures'),
      reaction: 'With no flips to go on, the chance of a two-headed coin is its share of the bag.',
    },
    {
      target: '#coins-heads-range', title: 'A streak of heads', reveal: ['#coins-readout'],
      text: '<p>Raise <b>Heads in a row</b> to 5. Would you bet on heads again?</p>',
      done: setPair('coins-heads', v => v === 5, '#coins-figures'),
      reaction: 'A fair coin gives five heads only once in 32 tries. A two-headed coin does it every time.',
    },
    {
      target: '#coins-new-seed', title: 'Try another sample',
      text: '<p>Choose <b>Draw again</b>. The simulation keeps draws that start with the requested streak, then flips once more.</p>',
      done: redraw('#coins-figures'),
      reaction: 'The sample can change. The exact probabilities stay fixed.',
    },
    {
      target: '#coins-curve', title: 'Check the prediction',
      text: '<p>Compare the hollow squares from the simulation with the exact curves. A streak changes what we know about which coin we drew. A fair coin still gives heads half the time.</p>',
    },
  ],
});
