import { tutorial } from '../shared/tutorial/tutorial.js';

const signature = {
  target: '#example', reveal: ['#pad'], watch: '#download-svg',
  when: () => !!document.querySelector('#download-svg:enabled'),
  text: '<p>Draw a loop on the <b>Sign</b> pad or choose <b>Example signature</b>. A single dot doesn’t give the correction a line to work with.</p>',
};

tutorial({
  app: 'signature', guided: true,
  steps: [
    { target: '#pad', title: 'Start with a pen stroke',
      text: '<p>Try the sample, or press <b>Clear</b> before drawing a loop on the <b>Sign</b> pad. Each time you lift the pen, the next mark starts a new stroke.</p>' },
    { requires: signature, target: 'label:has([name="view"][value="both"])', reveal: ['#result'], title: 'Compare the lines',
      text: '<p>Choose <b>Both</b> above the corrected signature. Look for small gaps between the original stroke and the correction.</p>',
      done: { on: 'click' }, reaction: 'Watch the gaps around sharp turns.' },
    { requires: signature, target: '[data-path="smooth.fourier.strength"]', title: 'Smooth each stroke',
      text: '<p>Move <b>Overall smoothing</b>. Try a small increase first so the loops keep their shape.</p>',
      done: { on: 'input' }, reaction: 'For a wobble in just one spot, use the brush.' },
    { requires: signature, target: '[data-path="width.taper.length"]', reveal: ['label:has([data-path="width.taper.length"])'], title: 'Lift the pen',
      text: '<p>Move <b>Taper at the ends</b> to adjust how much of each stroke narrows toward the tip.</p>',
      done: { on: 'input' }, reaction: 'Longer tapers give a more gradual finish.' },
    { requires: signature, target: 'label:has([name="view"][value="after"])', reveal: ['#result'], title: 'Inspect the finished ink',
      text: '<p>Choose <b>After</b> to see the correction by itself. Check whether the loops are still open.</p>',
      done: { on: 'click' }, reaction: 'Use Undo if you lost a detail.' },
    { requires: signature, target: '#download-svg', reveal: ['#download-png'], title: 'Save a transparent signature',
      text: '<p><b>Download SVG</b> keeps the curves sharp at any size. Both SVG and PNG use the chosen ink colour and leave the background transparent.</p>' },
  ],
});
