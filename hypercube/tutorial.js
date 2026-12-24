import { tutorial } from '../shared/tutorial/tutorial.js';

tutorial({
  app: 'intuitions', page: 'hypercube', guided: true,
  steps: [
    {
      target: '#step-forward', title: 'Freeze a projection', reveal: ['#clock'],
      text: '<p>Choose the right <b>Frame ▶</b> button. It pauses the loop and moves forward one frame.</p>',
      done: { on: 'click', when: () => !!document.querySelector('#loading[hidden]') },
      reaction: 'The clock shows your position in the loop.',
    },
    {
      target: '#timeline', title: 'Find a later stage',
      text: '<p>Drag the playhead into the right half of the timeline. Each block marks a stage in the construction.</p>',
      done: { on: 'input', when: () => {
        const timeline = /** @type {HTMLInputElement} */ (document.getElementById('timeline'));
        return timeline.valueAsNumber > Number(timeline.max) / 2;
      } },
      reaction: 'The frame stays fixed when you release the playhead.',
    },
    {
      target: '[data-turn="right"]', title: 'Move the camera', result: '#view',
      text: '<p>Under <b>View</b>, press the right arrow once or twice. Does that change the dimension?</p>',
      done: { on: 'click' },
      reaction: 'Only the viewing angle changes. The frame and its dimension stay the same.',
    },
    {
      target: '#view', reveal: ['#stage-name'], title: 'Inspect the shadow',
      text: '<p>Drag the shadow itself to turn it freely. The title above the picture tells you which stage produced this view. <b>Play</b> resumes the loop.</p>',
    },
  ],
});
