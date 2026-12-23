import { tutorial } from '../shared/tutorial/tutorial.js';

tutorial({
  app: 'agendamatic', guided: true,
  steps: [
    { target: () => document.querySelector('#bulk-edit-modal.visible #bulk-edit-text') ?? document.querySelector('.bulk-column-button[data-bulk-field="name"]'),
      title: 'Read the agenda', reveal: ['#bulk-edit-modal.visible #bulk-edit-cancel'],
      text: '<p>Open <b>Item</b> to see one topic per line in meeting order. Choose <b>Cancel</b> to leave the list unchanged.</p>',
      done: { on: 'click', at: '.bulk-column-button[data-bulk-field="name"]', watch: '#bulk-edit-modal',
        when: () => !document.querySelector('#bulk-edit-modal.visible') },
      reaction: 'You can also paste a list under Lead or Duration.' },
    { target: () => document.querySelector('#agenda-container input[data-field="duration"]') ?? document.querySelector('#btn-add-item'),
      title: 'Budget the time',
      text: '<p>Select a <b>Duration</b> field. It accepts minutes like <b>5m</b> or hours like <b>1h</b>. If the agenda is empty, choose <b>+ Add Item</b> first.</p>',
      done: { on: 'click', at: '#agenda-container input[data-field="duration"]' },
      reaction: 'A lock protects the duration from automatic adjustments.' },
    { target: '#timeline-track', title: 'Read the tracker',
      text: '<p>Longer blocks mean more time. When everyone is ready, use <b>Start Meeting</b> and the same button to advance. <b>Agenda Status</b> shows whether you are ahead or behind.</p>' },
    { target: '#include-prep', reveal: ['.export-box'], title: 'Prepare a handout',
      text: '<p>Toggle <b>Prep</b> under <b>Import / Export</b> to include or omit the preparation checklist. Review these choices before sharing.</p>',
      done: { on: 'change' },
      reaction: 'The checkboxes control the handout. JSON saves the full meeting.' },
  ],
});
