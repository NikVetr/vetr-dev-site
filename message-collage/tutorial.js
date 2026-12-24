import { generatedResult, tutorial } from '../shared/tutorial/tutorial.js';

const output = generatedResult('#generate', '<p>The previous result is out of date. Check any flagged inputs and choose <b>Generate</b> again to continue.</p>');

tutorial({
  app: 'message-collage', guided: true,
  steps: [
    { target: '#messages', title: 'Collect the notes',
      text: '<p>Keep the example or add a line to <b>Messages</b>. Each nonblank line becomes one note that can wrap across several lines on the card.</p>' },
    { target: '#size-preset', title: 'Shape the card',
      text: '<p>Choose a different <b>Card</b> size. Try a landscape format for longer messages.</p>',
      done: { on: 'change' }, reaction: 'The layout will fit the new width.' },
    { target: '#scheme', title: 'Choose colours together',
      text: '<p>Pick a different <b>Scheme</b> to set the background and the colours used for the notes.</p>',
      done: { on: 'change' }, reaction: 'The swatches show the colours available for the text.' },
    { target: '#generate', reveal: ['#status'], title: 'Pack the card',
      text: '<p>Press <b>Generate</b>. The app tries several arrangements and keeps the one with the least empty space.</p>',
      done: { on: 'click', watch: output.watch, when: output.when },
      reaction: 'Use New layout later to try another mix of fonts and sizes.' },
    { target: '#preview', requires: output, title: 'Read the card',
      text: '<p>Check the longest lines and the smallest type. If the card feels crowded, try a larger size or reduce <b>Fill</b> and generate again.</p>' },
    { target: '#export-pdf', requires: output, reveal: ['#export-svg-text'], title: 'Print or share',
      text: '<p><b>PDF</b> keeps the letter shapes for printing. Choose <b>SVG with selectable text</b> if readers need to copy the notes.</p>' },
  ],
});
