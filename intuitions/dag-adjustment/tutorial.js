import { tutorial } from '../../shared/tutorial/tutorial.js';

const collider = () => !!document.querySelector('#adjust-preset [value="collider"]:checked');
const example = {
  when: () => collider() && !!document.querySelector('#adjust-exposure option[value="X"]:checked') && !!document.querySelector('#adjust-outcome option[value="Y"]:checked'),
  target: () => document.querySelector(collider() ? '#adjust-reset' : '#adjust-preset label:has([value="collider"])'),
  text: '<p>This example follows X’s effect on Y. Select <b>Collider</b>, then use <b>Reset this graph</b> to restore its original exposure and outcome.</p>',
};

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
      target: '#adjust-set', requires: example, title: 'Condition on C', result: '#adjust-verdict',
      text: '<p>In <b>Collider</b>, check <b>C</b> under <b>Adjust for</b>. Compare the regression coefficient with the causal effect.</p>',
      done: { when: () => !!document.querySelector('#adjust-set [value="C"]:checked') },
      reaction: 'Holding their common effect fixed opens an extra path between X and Y.',
    },
    {
      target: '#adjust-set', requires: example, title: 'Leave C out', result: '#adjust-verdict',
      text: '<p>In <b>Collider</b>, uncheck <b>C</b>. What happens to the bias?</p>',
      done: { when: () => !!document.querySelector('#adjust-set [value="C"]:not(:checked)') },
      reaction: 'That path closes. In this graph, the unadjusted slope gives the causal effect.',
    },
    {
      target: '#adjust-sets', title: 'Compare the choices',
      text: '<p>This table compares adjustment sets side by side. Try the <b>Confounder</b> graph next. When the arrows point out of the third variable, which row has zero bias?</p>',
    },
  ],
});
