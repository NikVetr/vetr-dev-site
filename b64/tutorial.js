import { tutorial } from '../shared/tutorial/tutorial.js';

const source = /** @type {HTMLTextAreaElement} */ (document.getElementById('source'));

tutorial({
  app: 'b64', guided: true,
  steps: [
    { target: '#source', title: 'Find a link',
      text: '<p>Type <b>https://vetr.dev</b> in <b>Your text</b>, or use a link of your own. Leave it there without pressing Enter.</p>',
      done: { watch: '#links', when: () => !!document.querySelector('#links a') },
      reaction: 'Decode found a link. Enter would open it.' },
    { target: '#count', reveal: ['#links li:first-child .link-url'], title: 'Check the destination',
      text: '<p>Read the address under <b>Decode</b> before opening it. If a message hides a link under several layers of Base64, you can expand <b>Unwrapped</b> to see each layer.</p>' },
    { target: () => source.value ? document.getElementById('encode-count') : source, title: 'Wrap the same text',
      text: '<p>Keep your link in <b>Your text</b>. Set the number beside <b>Encode</b> to <b>4</b>. Each layer encodes the previous one.</p>',
      done: { watch: '#encode-trace', when: () => document.querySelectorAll('#encode-trace li').length === 4 },
      reaction: 'The box shows the fourth layer. Copy would take just that result.' },
    { target: '#encode-trace summary',
      requires: { target: () => source.value ? document.getElementById('encode-count') : source,
        text: '<p>Enter a link in <b>Your text</b> and choose at least two layers to see the steps in <b>Wrapped</b>.</p>',
        watch: '#encode-trace', when: () => !!document.querySelector('#encode-trace summary') },
      title: 'Look inside',
      text: '<p>Expand <b>Wrapped</b> to compare the intermediate strings. Paste the final one into <b>Your text</b> any time to reverse the process.</p>',
      done: { when: () => !!document.querySelector('#encode-trace details[open]') },
      reset: () => document.querySelector('#encode-trace details')?.removeAttribute('open'),
      reaction: 'Anyone with the string can decode it, too.' },
  ],
});
