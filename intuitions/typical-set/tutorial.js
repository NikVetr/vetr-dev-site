import { tutorial } from '../../shared/tutorial/tutorial.js';
import { setPair } from '../lib/tutorial.js';

tutorial({
  app: 'intuitions', page: 'typical-set', guided: true,
  steps: [
    {
      target: '#shell-k-range', title: 'Start on a line', reveal: ['#shell-readout'],
      text: '<p>Set <b>Dimensions</b> to 1 at the far left. For this normal distribution, where is a draw most likely to land?</p>',
      done: setPair('shell-k', v => v === 1),
      reaction: 'The mass per unit of distance peaks at the centre.',
    },
    {
      target: '#shell-k-range', title: 'Add dimensions', reveal: ['#shell-readout'],
      text: '<p>Move <b>Dimensions</b> to 100 or more. Look for the two radii that bound the shaded shell.</p>',
      done: setPair('shell-k', v => v >= 100),
      reaction: 'The shell moves away from the centre, even though density still peaks there.',
    },
    {
      target: '#shell-plot', title: 'Why a shell?',
      text: '<p>At larger radii there’s much more room for a draw to land. Multiply the falling density by the growing volume per unit radius to get the mass curve. Its peak is near the square root of the dimension.</p>',
    },
  ],
});
