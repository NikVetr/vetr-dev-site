// Travel Prompt's tutorial, with Pipsqueak (the Everyday tools' guide): choose a request, say where, add a budget,
// set how many recommendations, then copy the brief. The format is in shared/tutorial/README.md.
import { tutorial } from '../shared/tutorial/tutorial.js';

const filled = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (document.getElementById(id)).value.trim() !== '';

tutorial({
  app: 'travel-prompt',
  steps: [
    {
      target: '.modes [data-mode="restaurant"]', title: 'Choose a request',
      text: '<p>Travel Prompt writes a brief for your AI assistant. Choose what you need: a table, a menu, lodging or an outing. This tutorial uses <b>Find a table</b>.</p>',
      done: { when: () => document.querySelector('.modes [data-mode="restaurant"]')?.getAttribute('aria-current') === 'page' },
      reaction: 'Find a table is selected.',
    },
    {
      target: '#place', title: 'Where?',
      text: '<p>Type a city, neighbourhood, landmark or address, for example <b>Lisbon, Alfama</b>.</p>',
      done: { on: 'input', when: () => filled('place') },
      reaction: 'The place is in your brief.',
    },
    {
      target: '#budget', title: 'Add a preference',
      text: '<p>Give a budget per person, such as <b>30 EUR</b>. The other fields work the same way: fill in only what matters to you.</p>',
      done: { on: 'input', when: () => filled('budget') },
      reaction: 'Added.',
    },
    {
      target: '#results', title: 'Your brief', reveal: ['#prompt'],
      text: '<p>Everything you enter is written into this brief as you type. Move the <b>Results</b> slider above it to ask for more or fewer recommendations.</p>',
      done: { on: 'input', at: '#results' },
      reaction: 'The brief now asks for that many.',
    },
    {
      target: '#copy', title: 'Send it to your assistant',
      text: '<p>Click <b>Copy prompt</b> and paste the brief into ChatGPT, Claude, Gemini or another assistant. On a phone, <b>Share…</b> sends it straight to an app.</p>',
      done: { on: 'click', at: '#copy, #share', watch: '#output-status',
        when: () => Boolean(document.getElementById('output-status').dataset.transfer) },
      get reaction() {
        const result = document.getElementById('output-status').dataset.transfer === 'shared' ? 'Shared.' : 'Copied.';
        return result + ' Saved profiles, in Travelers & preferences, keep your preferences for next time.';
      },
    },
  ],
});
