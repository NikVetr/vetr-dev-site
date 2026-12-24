import { generatedResult, tutorial } from '../shared/tutorial/tutorial.js';

const output = generatedResult('#convert', '<p>The previous result is out of date. Check any flagged inputs and choose <b>Convert</b> again to continue.</p>', '#results-card');

tutorial({
  app: 'raster-to-vector', guided: true,
  steps: [
    { target: '#input-preview', title: 'Find a sharp edge',
      text: '<p>Look closely at a curved edge in the <b>Input</b> picture. The pixels form little steps. We’ll trace those edges as paths.</p>' },
    { target: 'select[data-path="quantize.space"]', title: 'Group similar colours',
      text: '<p>Switch <b>Colour space</b>. RGB compares channel values. OKLab groups colours by how similar they look.</p>',
      done: { on: 'change' }, reaction: 'Each group gets a single flat colour.' },
    { target: 'select[data-path="smooth.method"]', title: 'Choose how to smooth',
      text: '<p>Change <b>Method</b> under Smoothing. Try <b>None</b> for the original traced edges or <b>Fourier</b> to smooth the curves.</p>',
      done: { on: 'change' }, reaction: 'The next conversion uses this method.' },
    { target: '#convert', reveal: ['#status'], title: 'Trace the regions',
      text: '<p>Press <b>Convert</b> to group the pixels and trace the boundary of each region.</p>',
      done: { on: 'click', watch: output.watch, when: output.when },
      reaction: 'The SVG caption gives the colour and region counts.' },
    { target: '#output-preview', requires: output, reveal: ['#input-preview'], title: 'Compare the same edge',
      text: '<p>Compare the same edge in <b>Input</b> and <b>SVG</b>. On a phone, scroll between the two views. Check for lost details before saving the scalable drawing with <b>SVG</b>.</p>' },
  ],
});
