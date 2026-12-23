import { tutorial } from '../../shared/tutorial/tutorial.js';
import { setPair } from '../lib/tutorial.js';

tutorial({
  app: 'intuitions', page: 'correlation-geometry', guided: true,
  steps: [
    {
      target: '#cosine-scene', title: 'Three arrows, three correlations',
      text: '<p>Each arrow represents a variable. The smaller the angle between two arrows, the higher their correlation. Can A and C point apart if both point close to B?</p>',
    },
    {
      target: '#cos-phi-range', title: 'Bring C around', reveal: ['#cosine-readout'],
      text: '<p>Move <b>C’s position around B’s cone</b> to 0°. Leave the other two correlations fixed.</p>',
      done: setPair('cos-phi', v => v === 0),
      reaction: 'A and C are as close as the two fixed angles allow.',
    },
    {
      target: '#cos-phi-range', title: 'Turn halfway around', reveal: ['#cosine-readout'],
      text: '<p>Now move the same slider to about 180° (within 10°). The number box works too.</p>',
      done: setPair('cos-phi', v => Math.abs(v - 180) <= 10),
      reaction: 'The correlation of A and C is near its lower limit.',
    },
    {
      target: '#cosine-interval', title: 'Could it be negative?', reveal: ['#cosine-readout'],
      text: '<p>Check the lower end of the interval. With the original correlations of 0.8 and 0.7, even the widest angle leaves A and C positively correlated.</p>',
    },
  ],
});
