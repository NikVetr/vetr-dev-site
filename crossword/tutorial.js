// The Crossword Generator's tutorial, with Carlo (the Art section's guide): load some answers and clues, optionally
// choose a picture, generate, look at the result and download it. The format is in shared/tutorial/README.md.
import { generatedResult, tutorial } from '../shared/tutorial/tutorial.js';

const entries = () => /** @type {HTMLTextAreaElement} */ (document.getElementById('entries')).value.split('\n').filter((line) => /^\s*[^:]*\S\s*:\s*\S/.test(line)).length;

const output = generatedResult('#generate', '<p>The previous result is out of date. Check any flagged inputs and choose <b>Generate</b> again to continue.</p>');

tutorial({
  app: 'crossword', guided: true,
  steps: [
    {
      target: '#entries', reveal: ['#load-example'], title: 'Answers and clues',
      text: '<p>Each line is a clue, a colon and its answer, such as <code>Feline friend : cat</code>. Keep the example or enter at least three answers that share letters.</p>',
      // Loading the example updates the count without firing an input event.
      done: { when: () => entries() >= 3, watch: '#entry-count' },
      reaction: 'Those are the words to lay out.',
    },
    {
      target: '#target-example', title: 'A shape, if you like',
      text: '<p>A crossword can fill a picture. Click <b>Example heart</b>, or <b>Choose picture…</b> for your own; <b>No picture</b> lets the grid take any shape. This step is optional.</p>',
    },
    {
      target: '#generate', title: 'Generate',
      get text() { return document.getElementById('status')?.textContent === 'Not run'
        ? '<p>Check the highlighted problems. Answers need letters in common to cross. Try <b>apple</b>, <b>pear</b> and <b>peach</b> with clues, then choose <b>Generate</b> again.</p>'
        : '<p>Click <b>Generate</b>. Watch the words fit together. Wait for the new grid before downloading.</p>'; },
      done: { on: 'click', at: '#generate', watch: output.watch, when: output.when },
      reaction: 'Your crossword is ready.',
    },
    {
      target: '#grid-filled', requires: output, title: 'Your crossword',
      text: '<p>Here it is filled in, with the blank grid and the numbered clues below. <b>Refine the one shown</b> keeps improving it, and the Settings card asks for several to choose from.</p>',
    },
    {
      target: '#export-svg', requires: output, title: 'Download it',
      text: '<p>Save the crossword: SVG or PNG, filled or blank, or <b>Grid + clues</b> to print and solve. Result JSON keeps the layout itself.</p>',
      done: { on: 'click', at: '[id^="export-"]' },
      reaction: 'Check your browser’s downloads for the file.',
    },
  ],
});
