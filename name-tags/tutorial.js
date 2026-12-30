import { tutorial } from '../shared/tutorial/tutorial.js';

const sheet = {
  target: '#generate', watch: '#result',
  when: () => !!document.querySelector('#result:not([hidden], [data-stale]) #downloads button:enabled'),
  text: '<p>Wait for the sheet to update. If <b>Auto-update</b> is off, press <b>Generate</b> to fit the current names and settings.</p>',
};

tutorial({
  app: 'lasercutter', page: 'name-tags', guided: true,
  steps: [
    { target: '#names', title: 'One line per tag',
      text: '<p>Keep the sample names or add your own. The first word goes on top. A vertical bar sets the break, as in <b>Mary Ann|Evans</b>.</p>' },
    { target: '#line-layout', title: 'Balance the two lines',
      text: '<p>Change <b>Line layout</b>. Try <b>Balanced lines</b> for similar widths, or <b>DNA proportions</b> for a taller top line.</p>',
      done: { on: 'change' }, reaction: 'The fitter uses those proportions for the checked tags.' },
    { target: '#generate', reveal: ['#status'], title: 'Fit the names',
      text: '<p>With <b>Auto-update</b> on, wait for the sheets to finish. If it’s off, press <b>Generate</b>.</p>',
      done: sheet,
      reaction: 'The sheets are ready to inspect.' },
    { requires: sheet, target: '#preview-view', title: 'Check the tray',
      text: '<p>Switch <b>View</b> between <b>Used tags</b> for a close look and <b>Full sheet</b> for the exact positions.</p>',
      prepare: () => {
        if (document.querySelector('#preview-view:disabled')) document.getElementById('overlay-show')?.click();
      },
      done: { on: 'change' }, reaction: 'The view changes only the preview.' },
    { requires: sheet, target: '#downloads', title: 'Keep the sheet positions',
      text: '<p>Each <b>Sheet SVG</b> keeps the full tray layout. To refine a few names, return to <b>Used tags</b> and leave only those tags checked before the next fit.</p>' },
  ],
});
