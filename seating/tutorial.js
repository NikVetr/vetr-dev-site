import { tutorial } from '../shared/tutorial/tutorial.js';

const rounds = () => !!document.querySelector('#planning-mode option[value="rounds"]:checked');
const incompatible = () => rounds() && document.querySelector('.kind option[value="cost"]:checked');
const ready = () => !!document.querySelector('#result:not([hidden], [data-stale])') && !!document.getElementById('status')?.textContent?.startsWith('Found in');

tutorial({
  app: 'seating', guided: true,
  steps: [
    { target: '#planning-mode', reveal: ['#guest-count'], title: 'Start with your guests',
      text: '<p>The sample is for a <b>Single seating chart</b>. For rotating groups, try <b>Load rounds example</b>. It replaces the current guests and settings and runs a plan. Undo restores your work.</p>' },
    { target: () => document.querySelector(incompatible() ? '#load-round-example' : '#run'), title: 'Search for a plan',
      get text() {
        if (incompatible()) return '<p>Room costs apply only to a single chart. <b>Load rounds example</b> replaces guests and settings and plans rounds. To keep your list, remove the Room cost rows or use Single seating chart.</p>';
        if (rounds() && ready()) return '<p>Review the guest assignments. Run the search again after any change.</p>';
        return '<p>Choose <b>Find a seating</b> or <b>Plan rounds</b>. Fix any flagged inputs and try again.</p>';
      },
      get done() {
        // Loading the rounds example already starts a search. Do not ask for it twice.
        return { on: rounds() ? undefined : /** @type {const} */ ('click'), at: '#run, #load-example, #load-round-example', watch: '#status, #stale', when: ready };
      },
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
