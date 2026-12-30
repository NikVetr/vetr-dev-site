import { tutorial } from '../../shared/tutorial/tutorial.js';

function assemblyControls() {
  const focus = document.querySelector('#focus-view[aria-pressed="true"]');
  if (focus instanceof HTMLButtonElement) focus.click();

  const section = document.querySelector('[data-view="exploded"]')?.closest('details');
  if (section) section.open = true;
}

tutorial({
  app: 'lasercutter',
  page: 'logo',
  guided: true,
  steps: [
    {
      title: 'Separate the layers',
      target: '[data-view="exploded"]',
      prepare: assemblyControls,
      text: '<p>Choose <b>Exploded</b> to pull the wood faces apart and see the metal inside. Drag the model to look behind it.</p>',
      done: { when: () => !!document.querySelector('[data-view="exploded"][aria-pressed="true"]') },
      reaction: 'The layers are separated for inspection. Their dimensions stay the same.',
    },
    {
      title: 'Check the fit',
      target: '#explode',
      prepare: assemblyControls,
      text: '<p>Move <b>Separation</b> partway back, between 10% and 70%. Watch where the metal meets the wood.</p>',
      done: {
        when: () => {
          const n = /** @type {HTMLInputElement} */ (document.querySelector('#explode')).valueAsNumber;
          return n >= 10 && n <= 70 && !!document.querySelector('[data-view="exploded"][aria-pressed="true"]');
        },
      },
      reaction: 'Use Assembled to close the gaps completely.',
    },
    {
      title: 'Inspect each part',
      target: '[data-view="layout"]',
      prepare: assemblyControls,
      text: '<p>Choose <b>Laid out</b> for a flat view of the pieces. You can compare their outlines here before arranging them on boards.</p>',
      done: { when: () => !!document.querySelector('[data-view="layout"][aria-pressed="true"]') },
      reaction: 'This view shows the parts. Make SVGs will arrange them on your stock.',
    },
    {
      title: 'Plan your cuts',
      target: '#make-svgs',
      text: '<p>After the tour, <b>Make SVGs</b> opens the stock planner. Check the sample inventory against your boards, add the design and review any unplaced parts before downloading. <b>Save setup</b> keeps an editable copy.</p>',
    },
  ],
});
