// Travel Prompt's tutorial, with Pipsqueak (the Everyday tools' guide): choose a request, say where, add a budget,
// set how many recommendations, then copy the brief. The format is in shared/tutorial/README.md.
import { tutorial } from '../shared/tutorial/tutorial.js';

const filled = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (document.getElementById(id)).value.trim() !== '';

const request = {
  target: '.modes [data-mode="restaurant"]',
  when: () => !!document.querySelector('.modes [data-mode="restaurant"][aria-current="page"]'),
  text: '<p>Return to <b>Find a table</b> to continue this example. You can end the tour here to keep working on your other request.</p>',
};

tutorial({
  app: 'travel-prompt', guided: true,
  steps: [
    {
      target: request.target, title: 'Choose a request',
      text: '<p>Travel Prompt writes a brief for your AI assistant. Choose <b>Find a table</b> to make a restaurant request. You can explore the other tasks after the tour.</p>',
      done: { when: request.when },
      reaction: 'Find a table is selected.',
    },
    {
      requires: request, target: '#place', title: 'Where?',
      text: '<p>Type a city, neighbourhood, landmark or address, for example <b>Lisbon, Alfama</b>.</p>',
      done: { when: () => filled('place') },
      reaction: 'The place is in your brief.',
    },
    {
      requires: request, target: '#budget', title: 'Add a preference',
      text: '<p>Give a budget per person, such as <b>30 EUR</b>. The other fields work the same way: fill in only what matters to you.</p>',
      done: { when: () => filled('budget') },
      reaction: 'Added.',
    },
    {
      requires: request, target: '#results', title: 'Your brief', reveal: ['#prompt'],
      text: '<p>Everything you enter is written into this brief as you type. Move the <b>Results</b> slider above it to ask for more or fewer recommendations.</p>',
      done: { on: 'input', at: '#results' },
      reaction: 'The brief now asks for that many.',
    },
    {
      requires: request, target: '#copy', title: 'Send it to your assistant',
      text: '<p>Click <b>Copy prompt</b> and paste the brief into ChatGPT, Claude, Gemini or another assistant. If the browser selects the text instead, use your device’s Copy command.</p>',
      done: { on: 'click', at: '#copy, #share', watch: '#output-status',
        when: () => Boolean(document.getElementById('output-status').dataset.transfer) },
      get reaction() {
        const result = document.getElementById('output-status').dataset.transfer === 'shared' ? 'Shared.' : 'Copied.';
        return result + ' Saved profiles, in Travelers & preferences, keep your preferences for next time.';
      },
    },
  ],
});
