import { tutorial } from '../shared/tutorial/tutorial.js';

function showBraid() {
  const braid = /** @type {HTMLInputElement} */ (document.querySelector('input[name="mode"][value="braid"]'));
  if (!braid.checked) braid.click();
}

const strands = () => Number(/** @type {HTMLInputElement} */ (document.getElementById('strand-count-range')).value);
const twists = 'input[type="range"][data-path="braid.twists"]';
const twist = () => Number(/** @type {HTMLInputElement} */ (document.querySelector(twists)).value);
let direction;

if (window.parent === window) tutorial({
  app: 'lasercutter', page: 'helix', guided: true,
  steps: [
    { target: 'label:has([name="mode"][value="braid"])', title: 'Weave a braid', prepare: () => { direction = undefined; },
      text: '<p>Choose <b>Braid</b> to twist coloured strands around one another. Switch back to <b>Helix</b> later to add DNA base pairs.</p>',
      done: { on: 'click' }, reaction: 'Each strand has its own colour control.' },
    { target: '#strand-count-range', prepare: showBraid, reveal: ['label:has(#strand-count-range)'], title: 'Choose the strand count',
      text: '<p>Set <b>Strands</b> to at least two so the strands can cross. Try four or five.</p>',
      done: { when: () => strands() >= 2 }, reaction: 'The drawing updates as you move the slider.' },
    { target: () => document.querySelector(strands() < 2 ? '#strand-count-range' : twists),
      prepare: () => { showBraid(); direction ??= Math.sign(twist()) || 1; }, reset: () => { direction = undefined; }, title: 'Reverse the twist',
      get text() { return `<p>Keep at least two strands. Move <b>Twists</b> to ${direction > 0 ? '−2 or less' : '+2 or more'}. Negative and positive values wind in opposite directions.</p>`; },
      done: { when: () => strands() >= 2 && twist() * direction <= -2 }, reaction: 'The farther from zero, the tighter the twist.' },
    { target: 'label:has([name="style"][value="outline"])', reveal: ['#preview'], title: 'Follow the edges',
      text: '<p>Choose <b>Outline</b> and look at a crossing. The edges show where one strand disappears behind another.</p>',
      done: { on: 'click' }, reaction: 'These are the paths in the cutting outline.' },
    { target: '#export-outline', reveal: ['#export-strokes'], title: 'Pick a path',
      text: '<p>Use <b>Outline SVG</b> for the visible edges or <b>Strokes SVG</b> for the centrelines a pen would follow.</p>' },
  ],
});
