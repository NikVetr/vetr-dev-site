import { tutorial } from '../shared/tutorial/tutorial.js';

tutorial({
  app: 'lasercutter', guided: true,
  steps: [
    {
      title: 'Fit a whole sheet', target: '[href="/name-tags/"]',
      text: '<p>For a batch of tags, start with <b>Name Tags</b>. It fits each name to its own cell. If just one looks tight, you can adjust it without redoing the sheet.</p>',
    },
    {
      title: 'Build in layers', target: '.studio',
      text: '<p>For a freestanding logo, try <b>Logo Sculpture Studio</b>. Its tour takes you from a 3D assembly to flat parts. For just a decorative strip, choose <b>Helix and Braid</b>.</p>',
    },
    {
      title: 'Check the scale', target: '#tool-help summary',
      text: '<p>Open <b>Before cutting</b> for a quick check to make when you import your SVG.</p>',
      done: { when: () => !!document.querySelector('#tool-help[open]') },
      reaction: 'Choose Done, then open a project. Each editor has its own tour.',
    },
  ],
});
