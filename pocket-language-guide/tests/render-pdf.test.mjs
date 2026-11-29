// The PDF renderer against the SVG one, where the two must agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planToPdf } from '../render/pdf.js';
import { faceToSvg } from '../render/svg.js';
import { markingStreams } from './pdfgeom.mjs';

test('an icon is stroked as wide in the PDF as in the SVG', async () => {
  // The PDF passed a width already multiplied by the icon's scale to `drawSvgPath`,
  // which applies the scale again: a 12pt icon from a 24-unit box with a 2-unit
  // stroke printed 0.5pt where the preview showed 1pt.
  const icons = { viewBox: 24, strokeWidth: 2, linecap: 'round', linejoin: 'round', paths: { dot: ['M4 4L20 20'] } };
  for (const size of [6, 12, 30]) {
    const face = { rects: [], runs: [], hits: [], icons: [{ x: 10, y: 10, size, name: 'dot', fill: '#000000' }] };
    const svg = faceToSvg(face, /** @type {any} */ ({ pageW: 100, pageH: 100 }), /** @type {any} */ ({ faces: {}, icons }));
    const k = Number(/scale\(([\d.]+)\)/.exec(svg)?.[1]);
    const svgWidth = k * Number(/stroke-width="([\d.]+)"/.exec(svg)?.[1]);
    const bytes = await planToPdf(/** @type {any} */ ({ pageW: 100, pageH: 100, faces: [face] }), {
      icons, loadFont: async () => { throw new Error('no text, so no font'); }, date: new Date(0),
    });
    const ops = markingStreams(bytes).join('\n');
    const scale = Number(/([\d.]+) 0 0 -[\d.]+ 0 0 cm/.exec(ops)?.[1]);
    const width = Number(/([\d.]+) w/.exec(ops)?.[1]);
    assert.ok(Math.abs(scale * width - svgWidth) < 1e-6, `${size}pt: PDF ${scale * width}pt, SVG ${svgWidth}pt`);
  }
});
