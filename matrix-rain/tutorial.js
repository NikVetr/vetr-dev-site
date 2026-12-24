import { tutorial } from '../shared/tutorial/tutorial.js';

const alphabet = /** @type {HTMLInputElement} */ (document.getElementById('alphabet'));
const words = /** @type {HTMLTextAreaElement} */ (document.getElementById('words'));

const playable = {
  target: () => document.querySelector('[aria-invalid="true"]') ?? words,
  watch: '#play', reveal: ['#status'],
  when: () => !!words.value.trim() && !document.querySelector('#play:disabled'),
  text: '<p>Check the preview settings. Keep each hidden word on its own line, with 1–30 characters. Fix any flagged values to enable playback.</p>',
};

tutorial({
  app: 'matrix-rain', guided: true,
  steps: [
    { target: '#time', reveal: ['#screen'], title: 'Find the falling letters',
      text: '<p>Drag the slider under <b>Preview</b> toward the middle of the clip. Stop where the falling columns fill the screen.</p>',
      done: { on: 'input' }, reaction: 'The preview stays on this frame as you edit.' },
    { target: '#alphabet', title: 'Change the rain',
      text: '<p>Edit <b>Rain alphabet</b>. Try <b>01</b> for a downpour of binary digits.</p>',
      done: { on: 'input', when: () => !!alphabet.value.trim() },
      reaction: 'These are the characters available to fill the columns.' },
    { target: '#words', title: 'Hide a name',
      text: '<p>Add a short name to <b>Hidden words</b>. Give each word its own line, up to 30 characters each.</p>',
      done: { on: 'input', when: () => !!words.value.trim() && !document.querySelector('#play:disabled') },
      reaction: 'Read down the columns to find your message.' },
    { target: '#crt', title: 'Adjust the screen effect',
      text: '<p>Move <b>CRT strength</b> to change how strongly the preview resembles an old monitor.</p>',
      done: { on: 'input' }, reaction: 'Try a lower setting for clearer letters.' },
    { target: '#play', requires: playable, reveal: ['#screen'], title: 'Watch for your word',
      text: '<p>With the default opening, drag back to about 4 seconds and press <b>Play</b>. Look down the columns before the camera zooms in.</p>',
      done: { on: 'click' }, reaction: 'The slider lets you go back for a closer look.' },
    { target: '#still', requires: playable, title: 'Keep a frame',
      text: '<p><b>Save frame as PNG</b> captures the current image. Where supported, <b>Record video</b> records the entire sequence from the start.</p>' },
  ],
});
