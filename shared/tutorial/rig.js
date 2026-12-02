// Load the vendored guide rigs when a page shows a guide. The classic scripts define globals
// (GuideRig, GuideRigDefinitions, GuideBarrier), run in insertion order and load once per page.

const BASE = new URL('../guide-rig/', import.meta.url);
/** @type {Map<string, Promise<void>>} */
const loading = new Map();
const MODULES = { barrier: 'barrier-scenes.js', pull: 'tutorial-scenes.js', point: 'guide-behaviors.js' };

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
 * @param {...('barrier'|'pull'|'point')} modules
 * @returns {Promise<any>}
 */
export async function loadRig(character, ...modules) {
  if (!['pipsqueak', 'monte', 'carlo'].includes(character)) throw new Error(`No guide called "${character}"`);
  stylesheet();
  const files = [...(character === 'pipsqueak' ? [] : ['cat-head.js']), `${character}.js`, 'guide-rig.js', ...modules.map((m) => MODULES[m])];
  await Promise.all(files.map(script));
  return window;
}
