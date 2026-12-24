import { tutorial } from '../shared/tutorial/tutorial.js';

tutorial({
  app: 'sankey', guided: true,
  steps: [
    { target: '#fit-panel', title: 'Read the whole diagram',
      text: '<p>Choose <b>Fit plot to panel</b>, the four corners beside Undo and Redo. Follow a ribbon from one node to the next.</p>',
      done: { on: 'click' },
      reaction: 'A wider ribbon carries more flow.' },
    { target: () => document.querySelector('#plot .node-label') ?? document.querySelector('#plot .ribbon'),
      title: 'Trace a connection', reveal: ['#plot .ribbon:first-of-type'],
      text: '<p>Click the highlighted label or a ribbon to pin its details in the <b>Inspector</b>. Leave it pinned for now. After the tour, click it again to release it.</p>',
      done: { watch: '#inspector-main', when: () => !!document.querySelector('#inspector-main .pin-note') },
      reaction: 'The Inspector keeps that selection while you move away.' },
    { target: '#text-size-control input[type=range]', reveal: ['#text-size-control'], title: 'Make room for labels',
      text: '<p>Move <b>Text size (px)</b> to scale the labels, nodes and ribbons together. Undo reverses the change.</p>',
      done: { on: 'input' },
      reaction: 'The flow values stay the same.' },
    { target: '#export-btn', result: '#export-menu [data-export="project"]', title: 'Keep an editable copy',
      text: '<p>Open <b>Export</b> to find <b>Project file</b>. Load its JSON later with <b>Open files</b>. SVG and PNG capture the visible diagram.</p>',
      done: { on: 'click', when: () => !!document.querySelector('#export-menu:not([hidden])') },
      reaction: 'Choose Project file to keep the diagram editable.' },
  ],
});
