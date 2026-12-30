// Landing page artwork, playback, grid reading order and thematic outlines.
import { landingCritters } from './landing-critters.js';
import { drawClusters } from './landing-clusters.js';
import { landingLayouts } from './landing-order.js';
import { mountMosaic } from '../shared/mosaic.js';
import { mountSiteSwitches } from '../shared/site-switches.js';
import { scheduleSelection } from './card-playback.js';

mountSiteSwitches();

// Shared rectangular packing keeps the visual order, keyboard order and lower edge aligned.
const wall = document.querySelector('#projects > .grid');
if (!(wall instanceof HTMLElement)) throw new Error('Missing landing mosaic');
const critters = landingCritters(wall.parentElement);
mountMosaic(wall, { layouts: landingLayouts, onLayout: () => { critters.layout(drawClusters(wall)); scheduleSelection(); } });

// The browser's toolbar colour follows the page's theme, which may be the visitor's choice
// rather than the system's.
function themeColor() {
  const background = getComputedStyle(document.body).backgroundColor;
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) /** @type {HTMLMetaElement} */ (meta).content = background;
}
themeColor();
document.addEventListener('themechange', themeColor);
