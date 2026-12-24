import { get } from './dom.js';

function showSettings() {
  if (get('settings', 'form').hidden) get('toggle-settings', 'button').click();
}

// The planner and narration are available offline. The site's guide is optional.
const guide = navigator.onLine && await import('../shared/tutorial/tutorial.js').catch(() => {
  console.warn('Stretch Snack is running without the online tutorial.');
});
if (guide) guide.tutorial({
  app: 'stretch-snack', guided: true,
  steps: [
    { target: '#time-options', reveal: ['#location'], prepare: showSettings, title: 'Plan a short break',
      text: '<p>Save any custom steps first. Check <b>Where are you now?</b> above, then choose <b>1 min</b>, <b>2 min</b> or <b>5 min</b> under <b>Time available</b>.</p>',
      done: { on: 'click', at: '#time-options button:not(:last-child)' },
      reaction: 'That sets the time budget for the routine.' },
    { target: '#targets', prepare: showSettings, title: 'Pick a focus',
      text: '<p>Under <b>Where do you feel stiff?</b> select a body area to rebuild the routine. Check the space and mobility settings if no movements fit.</p>',
      done: { on: 'click', at: '#targets button', watch: '#steps', when: () => !!document.querySelector('#steps .step-picker') },
      reaction: 'The planner prioritizes your choices within the available space and time.' },
    { target: '#steps .step-picker', title: 'Preview a movement',
      text: '<p>Choose a numbered movement in <b>Your routine</b> to see its demonstration. <b>Edit</b> lets you change the movement or its duration.</p>',
      done: { on: 'click', at: '#steps .step-picker' },
      reaction: 'The preview uses the selected movement. The session clock is still stopped.' },
    { target: '#animate', reveal: ['#preview-canvas', '#preview-cue'], result: '#preview-cue', title: 'Study the demonstration',
      text: '<p>Use the play or pause button on the preview. Read the cue below the trainer.</p>',
      done: { on: 'click' },
      reaction: 'You can review each movement this way before starting.' },
    { target: '#evidence summary', title: 'Check the instructions',
      text: '<p>Open <b>Technique &amp; evidence</b> for cautions and sources. When you are ready, <b>Start session</b> runs the timer.</p>',
      done: { when: () => get('evidence', 'details').open },
      reset: () => { get('evidence', 'details').open = false; },
      reaction: 'Save a sequence you like under Saved routines.' },
  ],
});
