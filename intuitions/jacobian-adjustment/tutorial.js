import { tutorial } from '../../shared/tutorial/tutorial.js';

const sum = '#transform-transform label:has([value="sum"])';
const product = '#transform-transform label:has([value="product-lognormal"])';
const excluded = '#transform-jacobian label:has([value="false"])';
const included = '#transform-jacobian label:has([value="true"])';
const selected = (/** @type {string} */ choice) => !!document.querySelector(choice + ' input:checked');

tutorial({
  app: 'intuitions', page: 'jacobian-adjustment', guided: true,
  steps: [
    {
      target: sum, title: 'A prior on a sum',
      text: '<p>Select <b>c = a + b</b>. Stan samples a and b, but the model states priors for a and c. Does adding a to b change the width of an interval?</p>',
      done: { when: () => selected(sum) },
      reaction: 'For fixed a, addition shifts the interval and preserves its width.',
    },
    {
      target: () => document.querySelector(selected(sum) ? excluded : sum), title: 'Leave out the adjustment', reveal: ['#transform-verdict'],
      text: '<p>Check that <b>The Jacobian term</b> is set to <b>Left out</b>. Read the verdict for the sum.</p>',
      done: { when: () => selected(sum) && selected(excluded) },
      reaction: 'The Jacobian factor is 1, so the stated priors hold either way.',
    },
    {
      target: () => document.querySelector(selected(product) ? excluded : product), title: 'Try a product', result: '#transform-verdict',
      text: '<p>Select <b>c = ab, a, b &gt; 0</b>. Set the Jacobian term to <b>Left out</b>. Multiplying by a scales each interval by a. Does log a still have mean zero?</p>',
      done: { when: () => selected(product) && selected(excluded) },
      reaction: 'An extra factor of 1/a gives more weight to small values. The mean of log a drops to −1.',
    },
    {
      target: () => document.querySelector(selected(product) ? included : product), title: 'Include the adjustment', reveal: ['#transform-verdict'],
      text: '<p>With <b>c = ab</b> selected, choose <b>Included</b> to add log a to the log density.</p>',
      done: { when: () => selected(product) && selected(included) },
      reaction: 'Multiplying the density by a cancels the extra factor.',
    },
    {
      target: '#transform-quantities', title: 'Check each quantity',
      text: '<p>For the product with the adjustment included, a and c follow their stated priors. Compare them with b, whose distribution follows from those priors and the equation b = c/a.</p>',
    },
  ],
});
