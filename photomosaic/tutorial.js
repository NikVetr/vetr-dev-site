// Wait for the example photos and first match before offering Generate.
import './app.js';
import { tutorial } from '../shared/tutorial/tutorial.js';

tutorial({
  app: 'photomosaic', guided: true,
  steps: [
    { target: '#target-preview', title: 'One picture from many',
      text: '<p>The <b>Target picture</b> sets the composition. Each cell gets a photo whose average colour resembles that part of the target.</p>' },
    { target: '#metric', title: 'Choose what counts as close',
      text: '<p>Switch <b>Colour match</b>. HSL considers hue first. CIELAB gives lightness a role in the match.</p>',
      done: { on: 'change' }, reaction: 'The next match uses this colour comparison.' },
    { target: '#generate', reveal: ['#status'], title: 'Place the photos',
      text: '<p>Press <b>Generate</b> to match photos to the target cells. <b>Uses per photo</b> limits repetition.</p>',
      done: { on: 'click', watch: '#status', when: () => !!document.querySelector('#status')?.textContent.startsWith('Done') },
      reaction: 'Now you can change the appearance without matching again.' },
    { target: '#tint', reveal: ['#mosaic'], title: 'Bring out the target',
      text: '<p>Move <b>Tint towards the target</b>. Try about 40% so the big picture comes through while the photos still show.</p>',
      done: { on: 'input' }, reaction: 'The tint adds the colour of each cell over its photo.' },
    { target: '#mosaic', title: 'Inspect a tile',
      text: '<p>Tap a tile in the <b>Mosaic</b>. The marker picks out the cell to inspect up close.</p>',
      done: { on: 'click' }, reaction: 'Use the arrow keys to move to a neighbouring cell.' },
    { target: '#detail', reveal: ['#detail-caption'], title: 'Compare the colours',
      text: '<p><b>Close up</b> shows the selected photo and its neighbours. Compare the cell and photo swatches. Set the tile width below before saving with <b>Mosaic PNG</b>.</p>' },
  ],
});
