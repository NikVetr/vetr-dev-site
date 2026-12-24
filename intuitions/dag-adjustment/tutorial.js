import { tutorial } from '../../shared/tutorial/tutorial.js';

const collider = () => !!document.querySelector('#adjust-preset [value="collider"]:checked');
const variable = () => document.querySelector(collider() ? '#adjust-set' : '#adjust-preset label:has([value="collider"])');

tutorial({
  app: 'intuitions', page: 'dag-adjustment', guided: true,
  steps: [
    {
      target: '#adjust-preset label:has([value="collider"])', title: 'A common effect',
      text: '<p>Select <b>Collider</b>. X affects Y, and both X and Y affect C. Should we control for C when estimating the effect of X on Y?</p>',
      done: { when: collider },
      reaction: 'The two arrows into C meet head to head.',
    },
    {
      target: variable, title: 'Condition on C', result: '#adjust-verdict',
      text: '<p>In <b>Collider</b>, check <b>C</b> under <b>Adjust for</b>. Compare the regression coefficient with the causal effect.</p>',
      done: { when: () => collider() && !!document.querySelector('#adjust-set [value="C"]:checked') },
      reaction: 'Holding their common effect fixed opens an extra path between X and Y.',
    },
    {
      target: variable, title: 'Leave C out', result: '#adjust-verdict',
      text: '<p>In <b>Collider</b>, uncheck <b>C</b>. What happens to the bias?</p>',
      done: { when: () => collider() && !!document.querySelector('#adjust-set [value="C"]:not(:checked)') },
      reaction: 'That path closes. In this graph, the unadjusted slope gives the causal effect.',
    },
    {
      target: '#adjust-sets', title: 'Compare the choices',
      text: '<p>This table compares adjustment sets side by side. Try the <b>Confounder</b> graph next. When the arrows point out of the third variable, which row has zero bias?</p>',
    },
  ],
});
