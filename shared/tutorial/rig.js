// Loads the vendored guide rigs (../guide-rig/) on demand: nothing of them loads until a tour, a tutorial or the
// first-visit offer shows its guide. They are classic scripts that define globals (GuideRig, GuideRigDefinitions,
// GuideBehaviors, GuideCoach, GuideBarrier), inserted in order and each fetched once per page.

const BASE = new URL('../guide-rig/', import.meta.url);
/** @type {Map<string, Promise<void>>} */
const loading = new Map();
const MODULES = { behaviors: 'guide-behaviors.js', coach: 'guide-coach.js', barrier: 'barrier-scenes.js' };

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
 * @param {...('behaviors' | 'coach' | 'barrier')} modules the coach needs the behaviors too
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
