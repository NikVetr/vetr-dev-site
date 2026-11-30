// The Crossword Generator's tutorial, with Carlo (the Art section's guide): load some answers and clues, optionally
// choose a picture, generate, look at the result and download it. The format is in shared/tutorial/README.md.
import { tutorial } from '../shared/tutorial/tutorial.js';

const entries = () => /** @type {HTMLTextAreaElement} */ (document.getElementById('entries')).value.split('\n').filter((line) => line.includes(':')).length;
const shown = (/** @type {string} */ id) => !(/** @type {HTMLElement} */ (document.getElementById(id)).hidden);

tutorial({
  app: 'crossword',
  steps: [
    {
      target: '#load-example', title: 'Answers and clues',
      text: '<p>Each line is a clue, a colon and its answer, such as <code>Feline friend : cat</code>. Click <b>Load example</b> for a ready list, or type your own: at least a few lines.</p>',
      action: 'tap',
      done: { when: () => entries() >= 3 },
      reaction: 'Those are the words to lay out.',
    },
    {
      target: '#target-example', title: 'A shape, if you like',
      text: '<p>A crossword can fill a picture. Click <b>Example heart</b>, or <b>Choose picture…</b> for your own; <b>No picture</b> lets the grid take any shape. This step is optional.</p>',
      done: { on: 'click', at: '#target-example, #target-none, #target-file' },
      reaction: 'The grid will follow that choice.',
    },
    {
      target: '#generate', title: 'Generate',
      text: '<p>Click <b>Generate</b>. The words are placed one by one, then the layout is refined; the progress shows as it runs.</p>',
      action: 'press',
      done: { on: 'click', at: '#generate', watch: '#status', when: () => shown('result') && /^Done/.test(document.getElementById('status')?.textContent ?? '') },
      reaction: 'Your crossword is ready.',
    },
    {
      target: '#grid-filled', title: 'Your crossword',
      text: '<p>Here it is filled in, with the blank grid and the numbered clues below. <b>Refine the one shown</b> keeps improving it, and the Settings card asks for several to choose from.</p>',
    },
    {
      target: '#export-svg', title: 'Download it',
      text: '<p>Save the crossword: SVG or PNG, filled or blank, or <b>Grid + clues</b> to print and solve. Result JSON keeps the layout itself.</p>',
      done: { on: 'click', at: '[id^="export-"]' },
      reaction: 'Downloaded.',
    },
  ],
});
