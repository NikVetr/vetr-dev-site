import { tutorial } from '../shared/tutorial/tutorial.js';

const selection = {
  target: () => document.querySelector('#shape-layer:has(path)') ?? document.querySelector('.stage-wrap'),
  watch: '#selection-count', when: () => !!document.querySelector('#shape-x:enabled'),
  text: '<p>Select a coloured piece on the grid before choosing its colour. If the grid is empty, return to a populated variant.</p>',
};

tutorial({
  app: 'motrpac-alphabet', guided: true,
  steps: [
    { target: '[data-letter="B"] .letter-preview-button', title: 'Open a letter',
      text: '<p>Choose the <b>B</b> thumbnail in the letter strip. Each letter is built from pieces of the MotRPAC logo.</p>',
      done: { on: 'click' }, reaction: 'The large grid shows the current version of B.' },
    { target: '#letter-variant', title: 'Compare designs',
      text: '<p>Choose another <b>Letter variant</b> to compare designs for this letter. If only one remains, use <b>Copy</b> to make a working version.</p>',
      reveal: ['#duplicate-variant'],
      done: { on: 'change' }, reaction: 'The selected version is the one used for font export.' },
    { target: selection.target, title: 'Select a piece',
      text: '<p>Use <b>Copy</b> to preserve an existing design. Tap a coloured piece to select it. For a blank variant, return to a populated one or use <b>Add</b> below the shape controls.</p>',
      done: selection,
      reaction: 'Drag a piece to move it, or use its handles to reshape it.' },
    { target: '#style-swatches', requires: selection, title: 'Try a colour',
      text: '<p>Choose a swatch under <b>Color / texture</b> for the selection. Use <b>Undo</b> to reverse an edit.</p>',
      done: { on: 'click', at: '#style-swatches .swatch' }, reaction: 'Choose File → Export JSON to keep an editable copy.' },
    { target: '.menu:has(#export-font) summary', title: 'Use your letters',
      text: '<p>Under <b>File</b>, <b>Export Font</b> previews a word using your selected variants. Use <b>Export JSON</b> to keep an editable backup.</p>' },
  ],
});
