import { tutorial } from '../shared/tutorial/tutorial.js';

tutorial({
  app: 'seating', guided: true,
  steps: [
    { target: '#planning-mode', reveal: ['#guest-count'], title: 'Start with your guests',
      text: '<p>Keep <b>Single seating chart</b> for one meal or choose <b>Icebreaker rounds</b> to rotate guests. The example list is ready to use. Categories give the planner groups to balance.</p>' },
    { target: '#run', reveal: ['#status'], title: 'Search for a plan',
      text: '<p>Choose <b>Find a seating</b> or <b>Plan rounds</b>. The planner tries changes and keeps the best result it finds. Fix any highlighted inputs and try again if needed.</p>',
      done: { on: 'click', watch: '#status', when: () => !!document.getElementById('status')?.textContent?.startsWith('Found in') },
      reaction: 'The search is complete. Check any broken constraints before using the plan.' },
    { target: '#arrangement', title: 'Lay out the chart',
      text: '<p>Change <b>Tables in the chart</b>. Choose <b>In rows</b> for a compact view or <b>As in the room</b> to see table positions.</p>',
      done: { on: 'change' },
      reaction: 'The drawing changes while assignments stay fixed.' },
    { target: () => document.querySelector('#round-controls:not([hidden]) #round-number, .replay-head:not([hidden]) #timeline'),
      reveal: ['#round-status', '#replay-status', '#to-best'],
      title: 'Explore the result',
      get text() {
        if (document.querySelector('#round-controls:not([hidden])')) return '<p>Switch <b>Round</b> to see the new assignments. The summary counts repeat meetings and travel over the whole schedule.</p>';
        if (document.querySelector('#timeline:disabled')) return '<p>The search kept the starting arrangement. There are no changes to replay.</p>';
        return '<p>Drag the <b>Move</b> slider to replay a change. Use <b>Best</b> to return to the best seating found.</p>';
      },
      get done() {
        if (document.querySelector('.replay-head:not([hidden]) #timeline:disabled')) return undefined;
        return { on: /** @type {const} */ ('input') };
      },
      reaction: 'The table list follows the view you chose.' },
    { target: '#download-label', reveal: ['#export-csv', '#export-svg'], title: 'Share the plan',
      text: '<p><b>Seating CSV</b> gives you the best seating or every round. The SVG shows the best seating or just the selected round. Keep the request JSON to edit the inputs later.</p>' },
  ],
});
