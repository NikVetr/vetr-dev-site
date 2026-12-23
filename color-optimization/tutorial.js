import { tutorial } from '../shared/tutorial/tutorial.js';

const input = /** @type {HTMLTextAreaElement} */ (document.querySelector('#palette-input'));
const results = /** @type {HTMLTextAreaElement} */ (document.querySelector('#results-box'));

tutorial({
  app: 'color-optimization', guided: true,
  steps: [
    {
      title: 'Start with familiar colors', target: '#palette-groups .palette-btn', reveal: ['#palette-input'],
      text: '<p>Choose <b>Set1</b> to try an example, or paste your own hex codes in <b>Input Colors</b>. Palette Town will look for colors to add to this set.</p>',
      done: { when: () => !!input.value.trim() }, reaction: 'Your starting palette is in place.',
    },
    {
      title: 'How many more?', target: '#colors-to-add', reveal: ['#optim-runs'],
      text: '<p>Choose how many <b>Colors to add</b>. Try 2 for a small extension. Each run tries a different starting point. For a quick test, set <b># Runs</b> to 5.</p>',
    },
    {
      title: 'Search for a palette', target: '#run-btn',
      text: '<p>Choose <b>RUN</b> and wait for the search to finish. The optimizer tries to keep colors distinguishable across the selected types of color vision.</p>',
      done: { on: 'click', watch: '#status-block', when: () => !!results.value && !document.querySelector('#run-btn.stop') },
      reaction: 'New colors are ready to compare.',
    },
    {
      title: 'Compare the previews', target: '#result-nav',
      text: '<p>Use the arrows to compare ranked palettes. Look for pairs that are easy to tell apart in each preview, especially under simulated color vision deficiencies.</p>',
    },
    {
      title: 'Take the colors with you', target: '#results-box', reveal: ['#copy-btn'],
      text: '<p><b>New hex codes</b> lists the additions. Turn on <b>+inputs</b> for the whole palette, then use <b>Copy</b> to paste it into your work.</p>',
    },
  ],
});
