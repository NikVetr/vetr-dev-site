import { tutorial } from '../../shared/tutorial/tutorial.js';
import { models } from './compute.js';

// A visitor can start on any lesson, or switch lessons without reloading the tour.
/** @returns {ReturnType<import('./compute.js').resolveParams>} */
const experiment = () => /** @type {any} */ (window).Intuitions.getRequest().params;

function triedExample() {
  if (document.querySelector('#controls [aria-invalid=true]')) return false;
  const params = experiment();
  if (params.lesson === 'sweep') return params.shift === 0 && Number(params.pupils) > 40;
  return Object.entries(models[params.lesson].controls).some(([key, spec]) => params[key] !== spec.value);
}

tutorial({
  app: 'intuitions', page: 'sum-to-zero', guided: true,
  steps: [
    {
      target: '#diagram', title: 'Start with the figure', reveal: ['#prompt'],
      text: '<p>Choose an example above the figure. Look below it for a way to change the plot directly. <b>Compare</b> lets you try two settings together.</p>',
    },
    {
      title: 'Test your prediction', reveal: ['#controls', '#caption', '#issues'],
      target() {
        const invalid = document.querySelector('#controls [aria-invalid=true]');
        if (invalid) return invalid.closest('.control');
        const params = experiment();
        if (params.lesson !== 'sweep') return document.getElementById('controls');
        const key = params.shift === 0 ? 'pupils' : 'shift';
        return document.getElementById(`param-${key}-number`).closest('.control');
      },
      get text() {
        return experiment().lesson === 'sweep'
          ? '<p>Set <b>Mean deviation</b> to 0. Then raise <b>Pupils in school E</b> above 40. Which average changes?</p>'
          : '<p>Change a value or option from its original setting. Compare the new explanation with your prediction.</p>';
      },
      done: { when: triedExample, watch: '#caption' },
      get reaction() {
        return experiment().lesson === 'sweep'
          ? 'The pupil-weighted average rises. The school average stays at 73.'
          : 'Reset restores the original example.';
      },
    },
    {
      target: '#answer summary', title: 'Check your reasoning', reveal: ['#challenge', '#choices', '#feedback'], result: '#answer',
      text: '<p>Pick a prediction for a hint or explanation. You can also select <b>Show answer</b>.</p>',
      done: { when: () => document.getElementById('answer').hasAttribute('open'), watch: '#answer' },
      reaction: 'Compare the explanation with your prediction.',
    },
    {
      target: '#open-guide', title: 'Find a related lesson',
      text: '<p>Open <b>All lessons &amp; papers</b>. Search for a topic like <b>Jacobian</b> or a paper section like <b>F.2</b> to find another experiment.</p>',
    },
  ],
});
