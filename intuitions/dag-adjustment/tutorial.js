import { tutorial } from '../../shared/tutorial/tutorial.js';

tutorial({
  app: 'intuitions', page: 'dag-adjustment', guided: true,
  steps: [
    {
      target: '#adjust-preset label:has([value="collider"])', title: 'A common effect',
      text: '<p>Select <b>Collider</b>. X affects Y, and both X and Y affect C. Should we control for C when estimating the effect of X on Y?</p>',
      done: { on: 'click', when: () => !!document.querySelector('#adjust-preset [value="collider"]:checked') },
      reaction: 'The two arrows into C meet head to head.',
    },
    {
      target: '#adjust-set', title: 'Condition on C', reveal: ['#adjust-verdict'],
      text: '<p>Check <b>C</b> under <b>Adjust for</b>. Compare the regression coefficient with the causal effect.</p>',
      done: { when: () => !!document.querySelector('#adjust-set [value="C"]:checked') },
      reaction: 'Holding their common effect fixed opens an extra path between X and Y.',
    },
    {
      target: '#adjust-set', title: 'Leave C out', reveal: ['#adjust-verdict'],
      text: '<p>Uncheck <b>C</b>. What happens to the bias?</p>',
      done: { when: () => !!document.querySelector('#adjust-set [value="C"]:not(:checked)') },
      reaction: 'That path closes. In this graph, the unadjusted slope gives the causal effect.',
    },
    {
      target: '#adjust-sets', title: 'Compare the choices',
      text: '<p>This table compares adjustment sets side by side. Try the <b>Confounder</b> graph next. When the arrows point out of the third variable, which row has zero bias?</p>',
    },
  ],
});
