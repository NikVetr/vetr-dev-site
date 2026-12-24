import { generatedResult, tutorial } from '../shared/tutorial/tutorial.js';

const output = generatedResult('#generate', '<p>The previous result is out of date. Check any flagged inputs and choose <b>Generate</b> again to continue.</p>');

tutorial({
  app: 'photomosaic', guided: true,
  steps: [
    { target: '#target-preview', reveal: ['#photo-status'], title: 'One picture from many',
      text: '<p>Each tile uses a photo that matches part of the <b>Target picture</b>. The app builds an example once the photos load. If you supply your own pictures, press <b>Generate</b>.</p>',
      done: { watch: '#result', when: () => !!document.querySelector('#result:not([hidden], [data-stale])') },
      reaction: 'The first mosaic is ready to compare.' },
    { target: '#metric', title: 'Choose what counts as close',
      text: '<p>Switch <b>Colour match</b>. HSL considers hue first. CIELAB gives lightness a role in the match.</p>',
      done: { on: 'change' }, reaction: 'The next match uses this colour comparison.' },
    { target: '#generate', reveal: ['#status'], title: 'Place the photos',
      text: '<p>Press <b>Generate</b> to match photos to the target cells. <b>Uses per photo</b> limits repetition.</p>',
      done: { on: 'click', watch: output.watch, when: output.when },
      reaction: 'Now you can change the appearance without matching again.' },
    { target: '#tint', requires: output, reveal: ['#mosaic'], title: 'Bring out the target',
      text: '<p>Move <b>Tint towards the target</b>. Try about 40% so the big picture comes through while the photos still show.</p>',
      done: { on: 'input' }, reaction: 'The tint adds the colour of each cell over its photo.' },
    { target: '#mosaic', requires: output, title: 'Inspect a tile',
      text: '<p>Tap a tile in the <b>Mosaic</b>. The marker picks out the cell to inspect up close.</p>',
      done: { on: 'click' }, reaction: 'Use the arrow keys to move to a neighbouring cell.' },
    { target: '.swatches', requires: output, reveal: ['#detail-caption'], title: 'Compare the colours',
      text: '<p><b>Close up</b> shows the selected photo and its neighbours. Compare the cell and photo swatches. Set the tile width below before saving with <b>Mosaic PNG</b>.</p>' },
  ],
});
