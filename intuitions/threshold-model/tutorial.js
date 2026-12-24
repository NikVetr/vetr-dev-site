import { tutorial } from '../../shared/tutorial/tutorial.js';
import { setPair } from '../lib/tutorial.js';

const oneTrait = () => document.getElementById('tab-one')?.click();

tutorial({
  app: 'intuitions', page: 'threshold-model', guided: true,
  steps: [
    {
      target: '#liability-plot', prepare: oneTrait, title: 'Where do the categories come from?',
      text: '<p>Imagine a continuous trait that you can only record in categories. The numbered thresholds divide the curve into pieces. Each piece’s area is the chance of that category.</p>',
    },
    {
      target: '#one-mean-range', prepare: oneTrait, title: 'Shift the population left',
      text: '<p>Move <b>Mean liability</b> to −1 or lower. Keep the thresholds in place.</p>',
      done: setPair('one-mean', v => v <= -1),
      reaction: 'More of the curve sits below the first threshold.',
    },
    {
      target: '#one-mean-range', prepare: oneTrait, title: 'Shift it right',
      text: '<p>Now raise <b>Mean liability</b> to 1 or higher. Which category gains at the far end?</p>',
      done: setPair('one-mean', v => v >= 1),
      reaction: 'The last category grows as the curve moves to the right.',
    },
    {
      target: '#bars-plot', reveal: ['#liability-plot'], prepare: oneTrait, title: 'Read the bars',
      text: '<p>Each bar shows the share in one category. Try dragging a numbered threshold next. The shares can change even when the underlying population stays put.</p>',
    },
  ],
});
