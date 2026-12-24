import { tutorial } from '../../shared/tutorial/tutorial.js';
import { redraw, setPair } from '../lib/tutorial.js';

tutorial({
  app: 'intuitions', page: 'marchenko-pastur', guided: true,
  steps: [
    {
      target: '#noise-heading', title: 'Can noise look like signal?',
      text: '<p>These variables are independent and equally noisy. Each sample eigenvalue measures variance along one principal direction. How far above the common variance can the largest one get?</p>',
    },
    {
      target: '.control:has(#noise-p-range)', title: 'Measure more variables', result: '#noise-readout',
      text: '<p>Move <b>Variables</b> to between 40 and 60 or type 50. Keep observations fixed. Wait for the simulations to finish.</p>',
      done: setPair('noise-p', v => v >= 40 && v <= 60, '#noise-figures'),
      reaction: 'With more variables per observation, the range predicted for pure noise widens.',
    },
    {
      target: '#noise-new-seed', title: 'Draw fresh samples', reveal: ['#noise-readout'],
      text: '<p>Choose <b>New seed</b> to repeat the simulation at the same dimensions.</p>',
      done: redraw('#noise-figures'),
      reaction: 'The simulated eigenvalues change. The theoretical edges stay fixed.',
    },
    {
      target: '#noise-spectrum', title: 'Read the upper edge',
      text: '<p>The dashed lines mark the limiting edges. In finite samples even pure noise can put an eigenvalue beyond the upper edge.</p>',
    },
  ],
});
