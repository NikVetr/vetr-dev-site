import { tutorial } from '../../shared/tutorial/tutorial.js';
import { redraw } from '../lib/tutorial.js';

tutorial({
  app: 'intuitions', page: 'samplers', guided: true,
  steps: [
    {
      target: '.panel-nav a[href="#hastings"]', title: 'More draws or a better rule?',
      text: '<p>A chain can run for a very long time and still give the wrong answer. The second experiment lets you change just one term in the rule for accepting a move.</p>',
    },
    {
      target: '#hastings-correction label:has([value="reversed"])', title: 'Reverse the Hastings ratio',
      text: '<p>Select <b>Reversed</b> under <b>The Hastings ratio</b>. This sampler proposes a move by multiplying each coordinate by a random factor.</p>',
      done: redraw('#hastings-figures'),
      reaction: 'A move and its reverse have different proposal densities. Turning the ratio upside down favours smaller values.',
    },
    {
      target: '#hastings-hist', title: 'Which curve fits?',
      text: '<p>Compare the histogram with the solid target and the dashed curve. The dashed curve is where this chain settles, even with unlimited draws.</p>',
    },
    {
      target: '#hastings-correction label:has([value="correct"])', title: 'Use the correct ratio',
      text: '<p>Select <b>Included</b> to account for the density of proposing the reverse move.</p>',
      done: redraw('#hastings-figures'),
      reaction: 'The corrected acceptance rule preserves the target distribution.',
    },
    {
      target: '#hastings-hist', title: 'Check the same histogram',
      text: '<p>The dashed alternative is gone. The draws should now follow the solid curve, with some variation from running a finite chain.</p>',
    },
  ],
});
