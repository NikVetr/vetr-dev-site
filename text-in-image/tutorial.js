import { generatedResult, tutorial } from '../shared/tutorial/tutorial.js';

const output = generatedResult('#render', '<p>The previous result is out of date. Check any flagged inputs and choose <b>Render</b> again to continue.</p>');

tutorial({
  app: 'text-in-image', guided: true,
  steps: [
    { target: '#text', title: 'Write inside a silhouette',
      text: '<p>Keep the sample passage or edit <b>Text</b>. Each letter picks up the colour beneath it. A transparent background leaves space around the picture.</p>' },
    { target: '#contrast-mode', title: 'Bring out pale letters',
      text: '<p>Change <b>Colour contrast</b>. Try <b>Thin contrasting outline</b> to give faint letters an edge.</p>',
      done: { on: 'change' }, reaction: 'Render to see the new contrast.' },
    { target: '#render', reveal: ['#status'], title: 'Fit the passage',
      requires: { target: '#text', when: () => !!/** @type {HTMLTextAreaElement} */ (document.getElementById('text')).value.trim(),
        text: '<p>Enter a passage in <b>Text</b> before rendering. Any character count below belongs to the previous picture.</p>' },
      text: '<p>Press <b>Render</b>. The app tries different letter sizes to fit the text into the picture.</p>',
      done: { on: 'click', watch: output.watch, when: output.when },
      reaction: 'Check the character count for any text left out.' },
    { target: '#glow', requires: output, title: 'Soften the edges',
      text: '<p>Move <b>Letter glow</b>. A little glow fills some of the white space between letters.</p>',
      done: { on: 'input' }, reaction: 'Glow updates the picture without refitting the lines.' },
    { target: '#output', requires: output, reveal: ['#fit-status', '#export-svg'], title: 'Check the result',
      text: '<p>Look for the silhouette from a distance, then zoom in to read it. Choose <b>SVG</b> for scalable lettering or <b>PNG</b> for a bitmap.</p>' },
  ],
});
