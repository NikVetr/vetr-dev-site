import { tutorial } from '../../shared/tutorial/tutorial.js';

// The canvas handles a stroke on pointerdown and captures the pointer until release.
const colours = () => [...document.querySelectorAll('#artworkHost [data-face]')].map(piece => piece.getAttribute('fill')).join(',');
let before = '';

tutorial({
  app: 'motrpac-alphabet', page: 'mattlab', guided: true,
  steps: [
    { target: '#nextGlyph', reveal: ['#glyphInput'], title: 'Open a character',
      text: '<p>Press <b>Next →</b> beside the character field. Each character has its own draft made from the same 20 pieces.</p>',
      done: { on: 'click' }, reaction: 'The previous draft stays in the project.' },
    { target: '#paletteGrid .palette-row:first-child', title: 'Load the brush',
      text: '<p>Choose one of the three swatches in the highlighted group under <b>Your palette</b>. They share a colour family.</p>',
      done: { on: 'click', at: '#paletteGrid .swatch' }, reaction: 'Tap the same swatch again to cycle through its tones.' },
    { target: 'label:has(#showLabels)', reveal: ['#canvasViewport'], title: 'Find the pieces',
      text: '<p>Toggle <b>IDs</b> to show or hide the number of each piece on the canvas.</p>',
      done: { on: 'change' }, reaction: 'The numbers are guides for editing.' },
    { target: '#canvasViewport', title: 'Paint a piece',
      text: '<p>Tap a large piece to paint it. Drag across several pieces for a single stroke. <b>Undo</b> takes the stroke back.</p>',
      prepare: () => { before = colours(); },
      done: { watch: '#artworkHost', when: () => colours() !== before },
      reaction: 'The numbered markers in the palette count linked pieces.' },
    { target: '#exportSvg', reveal: ['#exportPng'], title: 'Keep the design',
      text: '<p><b>Export SVG</b> saves this character as scalable artwork. <b>PNG · 2×</b> saves a bitmap. Use the download icon in the header to save the whole editable project.</p>' },
  ],
});
