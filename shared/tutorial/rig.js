// Loads the vendored guide rigs (../guide-rig/) on demand: nothing of them loads until a tour, a tutorial or the
// first-visit offer shows its guide. They are classic scripts that define globals (GuideRig, GuideRigDefinitions,
// GuideBehaviors, GuideBarrier), inserted in order and each fetched once per page. Guides move unless the site's
// Animations setting, or the device with nothing chosen, asks for reduced motion (../motion.js).
import { rigMotion } from '../motion.js';

const BASE = new URL('../guide-rig/', import.meta.url);
/** @type {Map<string, Promise<void>>} */
const loading = new Map();
const MODULES = { behaviors: 'guide-behaviors.js', barrier: 'barrier-scenes.js' };

/** @param {string} file */
function script(file) {
  let done = loading.get(file);
  if (!done) {
    done = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = new URL(file, BASE).href;
      el.async = false;   // run in insertion order: a character before the player, the player before its modules
      el.onload = () => resolve();
      el.onerror = () => reject(new Error(`The guide's drawing could not load (${file})`));
      document.head.append(el);
    });
    loading.set(file, done);
  }
  return done;
}

function stylesheet() {
  if (document.querySelector('link[data-guide-rig]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('guide-rig.css', BASE).href;
  link.dataset.guideRig = '';
  document.head.append(link);
}

/**
 * Loads a guide and the rig modules a page needs, and resolves to the rig's globals.
 * @param {'pipsqueak' | 'monte' | 'carlo'} character
 * @param {...('behaviors' | 'barrier')} modules
 * @returns {Promise<any>}
 */
export async function loadRig(character, ...modules) {
  if (!['pipsqueak', 'monte', 'carlo'].includes(character)) throw new Error(`No guide called "${character}"`);
  stylesheet();
  const files = [...(character === 'pipsqueak' ? [] : ['cat-head.js']), `${character}.js`, 'guide-rig.js', ...modules.map((m) => MODULES[m])];
  await Promise.all(files.map(script));
  return window;
}

/**
 * The guide's tutorial definition (the 29 tutorial actions) with one pose added: the character's own `leap`, which a
 * tour shows while its guide travels to the next step. Copying a whole state and changing its body channels is the
 * rig's documented way to add a pose.
 * @param {any} rig the globals from loadRig(character, 'behaviors')
 * @param {string} character
 */
export function tourDefinition(rig, character) {
  const behaviors = rig.GuideBehaviors.createDefinition(character);
  const native = rig.GuideRigDefinitions[character];
  const body = Object.fromEntries(Object.keys(native.states.idle).map((key) => [key, native.states.leap[key]]));
  return { ...behaviors, states: { ...behaviors.states, leap: { ...behaviors.states.idle, ...body } },
    labels: { ...behaviors.labels, leap: native.labels.leap }, order: [...behaviors.order, 'leap'] };
}

/**
 * Draws a guide in a box sized by the page's CSS, at the size of the site's earlier pose art: the tutorial scene
 * draws the character at 0.76 of its canvas, standing on y = 218 of 240, where the pose art stood on y = 228. The
 * canvas overflows the box so that reaching paws have room. `show` takes the tours' pose names: `idle`, `point`
 * (towards one of the rig's eight directions), `happy` (acknowledge), `wave` (greet) and `leap` (travelling); `play`
 * takes any of the rig's tutorial actions. Each is asked for once until something else is.
 * @param {HTMLElement} boxElement @param {'pipsqueak' | 'monte' | 'carlo'} character
 */
export function mountGuide(boxElement, character) {
  /** @type {any} */
  let player = null;
  let cue = '';
  /** @type {(() => void) | null} */
  let pending = null;
  loadRig(character, 'behaviors').then((rig) => {
    const size = boxElement.offsetWidth || 72, canvas = size / 0.76;
    const host = document.createElement('div');
    host.className = 'tour-rig';
    Object.assign(host.style, { position: 'absolute', left: `${(size - canvas) / 2}px`, top: `${(size * 228 - canvas * 218) / 240}px`, pointerEvents: 'none' });
    boxElement.prepend(host);
    player = new rig.GuideRig.Player(host, { character: tourDefinition(rig, character), size: canvas, motion: rigMotion() });
    host.setAttribute('aria-hidden', 'true');   // the box carries the guide's name, if any
    pending?.();
  }, (error) => { console.error(error); });
  const guide = {
    /** @param {string} name @param {string} [direction] */
    show(name, direction = 'right') {
      const next = name === 'point' ? `point-${direction}` : name;
      if (!player) { pending = () => guide.show(name, direction); return; }
      if (next === cue) return;
      cue = next;
      if (name === 'idle' || name === 'leap') player.setPose(name, { duration: name === 'leap' ? 220 : 400 });
      else player.playAction({ happy: 'acknowledge', wave: 'greet' }[name] ?? next);
    },
    /** @param {string} action */
    play(action) {
      if (!player) { pending = () => guide.play(action); return Promise.resolve(); }
      cue = action;
      return player.playAction(action);
    },
    /** The next `show` plays even if it asks for the same gesture again. */
    again() { cue = ''; },
  };
  return guide;
}
