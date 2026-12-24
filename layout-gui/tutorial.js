import { tutorial } from '../shared/tutorial/tutorial.js';

tutorial({
  app: 'layout-gui', guided: true,
  steps: [
    {
      title: 'Draw your first panel', target: '#canvas',
      text: '<p>Drag across a few empty squares on the grid. Each rectangle reserves space for one plot. Leave room for a second panel. Press <b>H</b> on the grid for keyboard help.</p>',
      done: { watch: '#legendList', when: () => !!document.querySelector('.legend-item') },
      reaction: 'The panel now has a name and grid coordinates.',
    },
    {
      title: 'Arrange the panels', target: '#canvas',
      text: '<p>Drag on empty space to add another plot. Drag inside a panel to move it, or pull an edge to resize it. <b>Undo</b> reverses the last edit.</p>',
      done: { watch: '#legendList', when: () => document.querySelectorAll('.legend-item').length >= 2 },
      reaction: 'You now have two or more panels to order.',
    },
    {
      title: 'Set the plot order', target: '#legendList',
      text: '<p>Each legend entry shows the rows and columns its plot occupies. Drag a coloured number above or below another entry to change the plot order without moving the rectangles.</p>',
    },
    {
      title: 'Choose a plotting library', target: '#renderRadios label:has([value="mpl"])',
      text: '<p>Choose <b>mpl</b> for Python, or select another format under <b>Code Output</b>. The same grid can become an R layout, a Matplotlib figure or a table of coordinates.</p>',
      done: { on: 'click', at: '#renderRadios label' }, reaction: 'The code now uses that format.',
    },
    {
      title: 'Reuse this layout', target: '#copyBtn',
      text: '<p>Use <b>Copy</b> for the generated code. To reopen the editable grid, bookmark the page. The address updates as you work.</p>',
    },
  ],
});
