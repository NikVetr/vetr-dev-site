import { tutorial } from '../../shared/tutorial/tutorial.js';

tutorial({
  app: 'intuitions', page: 'jacobian-adjustment', guided: true,
  steps: [
    {
      target: '#transform-transform label:has([value="sum"])', title: 'A prior on a sum',
      text: '<p>Select <b>c = a + b</b>. Stan samples a and b, but the model states priors for a and c. Does adding a to b change the width of an interval?</p>',
      done: { on: 'click' },
      reaction: 'For fixed a, addition shifts the interval and preserves its width.',
    },
    {
      target: '#transform-jacobian label:has([value="false"])', title: 'Leave out the adjustment', reveal: ['#transform-verdict'],
      text: '<p>Check that <b>The Jacobian term</b> is set to <b>Left out</b>. Read the verdict for the sum.</p>',
      done: { when: () => !!document.querySelector('#transform-jacobian [value="false"]:checked') },
      reaction: 'The Jacobian factor is 1, so the stated priors hold either way.',
    },
    {
      target: '#transform-transform label:has([value="product-lognormal"])', title: 'Try a product',
      text: '<p>Select <b>c = ab, a, b &gt; 0</b>. Multiplying by a stretches each interval by a factor of a. Does log a still have mean zero?</p>',
      done: { on: 'click' },
      reaction: 'An extra factor of 1/a gives more weight to small values. The mean of log a drops to −1.',
    },
    {
      target: '#transform-jacobian label:has([value="true"])', title: 'Include the adjustment', reveal: ['#transform-verdict'],
      text: '<p>Choose <b>Included</b> to add log a to the log density.</p>',
      done: { on: 'click' },
      reaction: 'Multiplying the density by a cancels the extra factor.',
    },
    {
      target: '#transform-quantities', title: 'Check each quantity',
      text: '<p>The distributions of a and c now match their stated priors. Compare them with b, whose distribution follows from those priors and the equation b = c/a.</p>',
    },
  ],
});
