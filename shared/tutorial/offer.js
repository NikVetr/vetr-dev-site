// The first-visit offer: the app's guide peeks in from the right edge of the screen, paws over the edge, beside a
// bubble asking "Tutorial?" with Yes and No. Yes starts the tutorial; No, or the visitor starting to use the app
// (typing, scrolling, clicking or tapping elsewhere), sends the guide back behind the edge. The head is the rig's
// barrier scene ('left' edge: the character hides behind a panel and peeks round its left side), cropped to the head
// and paws, with the panel itself just past the screen edge. Under reduced motion the head appears and leaves without
// moving. The bubble's text and buttons are ordinary page content; the head is hidden from assistive technology.
import { loadRig } from './rig.js';
import { behindPanel } from './peek.js';
import { pullPanel } from './offer-entrance.js';
import { motionEnabled, rigMotion } from '../motion.js';
import { stylesheets } from './styles.js';

// The part of the 240-unit scene that shows: the head and paws, left of the panel's edge at x = 126.
const CROP = { left: 48, top: 72, width: 78, height: 132 };
const SCENE = 220;   // px for the 240-unit scene

/**
 * Resolves when the visitor answers or dismisses the offer, with 'yes', 'no' or 'busy' (they started
 * using the app). On an animated Yes the guide stays for the handoff to the panel. A drawing failure leaves the choices available.
 * @param {{guide: 'pipsqueak' | 'monte' | 'carlo', name: string, start: (entrance?: import('./offer-entrance.js').Entrance) => unknown}} options name: the app or page, for the label
 * @returns {Promise<'yes' | 'no' | 'busy'>}
 */
export async function showOffer({ guide, name, start }) {
  await stylesheets();
  const root = document.createElement('aside');
  root.className = 'tutorial-offer';
  root.dataset.guide = guide;
  root.setAttribute('aria-label', `Tutorial for ${name}`);
  root.innerHTML = `<div class="tutorial-offer-bubble" hidden>
  <p>Tutorial?</p>
  <span class="tutorial-offer-choices"><button type="button" data-answer="yes">Yes</button><button type="button" data-answer="no">No</button></span>
</div>
<div class="tutorial-offer-head" aria-hidden="true"></div>`;
  const bubble = /** @type {HTMLElement} */ (root.querySelector('.tutorial-offer-bubble'));
  const head = /** @type {HTMLElement} */ (root.querySelector('.tutorial-offer-head'));
  const k = SCENE / 240;
  Object.assign(head.style, { width: `${CROP.width * k}px`, height: `${CROP.height * k}px` });
  // First in the tab order after any skip link, so a keyboard visitor meets it before the app.
  const skip = document.body.querySelector(':scope > .skip-link');
  if (skip) skip.after(root); else document.body.prepend(root);

  /** @type {any} */
  let player = null;
  const host = document.createElement('div');
  const cleanup = () => { player?.destroy(); root.remove(); };
  let gone = false;
  return new Promise((resolve) => {
    /** @param {'yes' | 'no' | 'busy'} answer */
    const finish = async (answer) => {
      if (gone) return;
      gone = true;
      for (const [type, fn] of listeners) document.removeEventListener(type, fn, true);
      bubble.inert = true;
      if (motionEnabled()) bubble.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
      else bubble.hidden = true;
      try {
        if (answer === 'yes') {
          if (player && motionEnabled()) {
            await start(async (panel, signal) => {
              try { await pullPanel(panel, signal, { guide, head, host, player, size: SCENE }); }
              finally { cleanup(); }
            });
          } else { cleanup(); await start(); }
        } else {
          player?.setMotion(rigMotion());
          if (player) await player.playAction('retract');
          cleanup();
        }
      } catch (error) { cleanup(); console.error(error); }
      resolve(answer);
    };
    // Using the app, anywhere but the offer, counts as an answer. Moving focus with Tab does not.
    const outside = (/** @type {Event} */ e) => !root.contains(/** @type {Node} */ (e.target));
    const busy = (/** @type {Event} */ e) => { if (outside(e)) finish('busy'); };
    const keys = (/** @type {KeyboardEvent} */ e) => {
      if (outside(e) && !['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) finish('busy');
    };
    /** @type {[string, EventListener][]} */
    const listeners = [['pointerdown', busy], ['input', busy], ['wheel', busy], ['touchmove', busy], ['keydown', /** @type {EventListener} */ (keys)]];
    for (const [type, fn] of listeners) document.addEventListener(type, fn, { capture: true, passive: true });
    root.addEventListener('click', (e) => {
      const answer = /** @type {HTMLElement} */ (e.target).closest('[data-answer]')?.getAttribute('data-answer');
      if (answer === 'yes' || answer === 'no') finish(answer);
    });

    // The guide peeks in, then the bubble appears beside it (at once under reduced motion).
    (async () => {
      try {
        const rig = await loadRig(guide, 'barrier');
        if (gone) return;
        Object.assign(host.style, { position: 'absolute', left: `${-CROP.left * k}px`, top: `${-CROP.top * k}px` });
        head.append(host);
        player = new rig.GuideRig.Player(host, { character: behindPanel(rig.GuideBarrier.createDefinition(guide, 'left')), size: SCENE, pose: 'hidden', motion: rigMotion() });
        host.setAttribute('aria-hidden', 'true');
        await player.playAction('peek');
      } catch (error) {
        console.error(error);
        head.remove();
      }
      if (!gone) bubble.hidden = false;
    })();
  });
}
