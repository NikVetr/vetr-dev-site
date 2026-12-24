import { tutorial } from '../shared/tutorial/tutorial.js';

import { parsePalette } from './ui/configRead.js';

const input = /** @type {HTMLTextAreaElement} */ (document.querySelector('#palette-input'));
const results = /** @type {HTMLTextAreaElement} */ (document.querySelector('#results-box'));

const validInput = () => {
  const codes = parsePalette(input.value);
  // The optimizer extracts six-digit hex values from text. Flag skipped or truncated entries here.
  return codes.length > 0 && codes.length === (input.value.match(/#/g) ?? []).length
    && !/#[a-f\d]{7}/i.test(input.value);
};
const inputRequired = {
  target: '#palette-input', when: validInput,
  text: '<p>Check <b>Input Colors</b>. Each # needs six digits. For example, change <b>#FC0</b> to <b>#FFCC00</b>, or choose <b>Set1</b>.</p>',
};
const palette = {
  target: () => validInput() ? document.querySelector('#run-btn') : input, watch: '#status-block',
  when: () => validInput() && !!results.value && !!document.querySelector('#status-block:not(.status-stale)') &&
    document.getElementById('status-state')?.textContent === 'Finished',
  text: '<p>Review <b>Input Colors</b> and run the search again. Choose <b>Set1</b> or enter colors with six digits after each #.</p>',
};

tutorial({
  app: 'color-optimization', guided: true,
  steps: [
    {
      title: 'Start with familiar colors', target: () => document.querySelector(input.value.trim() && !validInput() ? '#palette-input' : '#palette-groups .palette-btn'), reveal: ['#palette-input'],
      text: '<p>Choose <b>Set1</b> or paste six-digit hex colors such as <b>#FF0000</b> in <b>Input Colors</b>. Check that all of your colors appear in Input.</p>',
      done: { when: validInput },
      get reaction() { return `${parsePalette(input.value).length} starting colors recognized.`; },
    },
    {
      title: 'How many more?', requires: inputRequired, target: '#colors-to-add', reveal: ['#optim-runs'],
      text: '<p>Choose how many <b>Colors to add</b>. Try 2 for a small extension. Each run tries a different starting point. For a quick test, set <b># Runs</b> to 5.</p>',
    },
    {
      title: 'Search for a palette', requires: inputRequired, target: '#run-btn',
      text: '<p>Choose <b>RUN</b> and wait for the search to finish. The optimizer tries to keep colors distinguishable across the selected types of color vision.</p>',
      done: { on: 'click', watch: palette.watch, when: palette.when },
      reaction: 'New colors are ready to compare.',
    },
    {
      title: 'Compare the previews', requires: palette,
      target: () => document.querySelector('#result-next:enabled') ?? document.querySelector('#result-prev:enabled') ?? document.querySelector('#result-nav'),
      reveal: ['#result-nav', '#panels .panel:first-child .labels'],
      text: '<p>When there’s more than one result, use <b>› Next result</b> or <b>‹ Previous result</b> to compare palettes. Which pairs stay easy to tell apart in every preview?</p>',
    },
    {
      title: 'Take the colors with you', requires: palette, target: '#results-box', reveal: ['#copy-btn'],
      text: '<p><b>New hex codes</b> lists the additions. Turn on <b>+inputs</b> for the whole palette, then use <b>Copy</b> to paste it into your work.</p>',
    },
  ],
});
