// The first-visit offer: the app's guide peeks in from the right edge of the screen, paws over the edge, beside a
// bubble asking "Tutorial?" with Yes and No. Yes starts the tutorial; No, or the visitor starting to use the app
// (typing, scrolling, clicking or tapping elsewhere), sends the guide back behind the edge. The head is the rig's
// barrier scene ('left' edge: the character hides behind a panel and peeks round its left side), cropped to the head
// and paws, with the panel itself just past the screen edge. Under reduced motion the head appears and leaves without
// moving. The bubble's text and buttons are ordinary page content; the head is hidden from assistive technology.
import { loadRig } from './rig.js';
import { behindPanel } from './peek.js';
import { pullPanel } from './offer-entrance.js';
import { motionChanges, motionEnabled, rigMotion } from '../motion.js';
import { stylesheets } from './styles.js';

// The part of the 240-unit scene that shows: the head and paws, left of the panel's edge at x = 126.
const CROP = { left: 48, top: 72, width: 78, height: 132 };
const SCENE = 220;   // px for the 240-unit scene

/** Mount the same cropped right-edge scene for the invitation and for replay. */
function viewportGuide(guide, root) {
  const head = document.createElement('div'), host = document.createElement('div');
  head.className = 'tutorial-offer-head';
  head.setAttribute('aria-hidden', 'true');
  const k = SCENE / 240;
  const left = guide === 'monte' ? CROP.left - 20 : CROP.left;
  Object.assign(head.style, { width: `${(CROP.left + CROP.width - left) * k}px`, height: `${CROP.height * k}px` });
  Object.assign(host.style, { position: 'absolute', left: `${-left * k}px`, top: `${-CROP.top * k}px` });
  head.append(host);
  root.append(head);
  let player;
  return {
    async peek() {
      const rig = await loadRig(guide, 'barrier');
      if (!root.isConnected) return;
      player = new rig.GuideRig.Player(host, { character: behindPanel(rig.GuideBarrier.createDefinition(guide, 'left')), size: SCENE, pose: 'hidden', motion: rigMotion() });
      host.setAttribute('aria-hidden', 'true');
      await player.playAction('peek');
    },
    get player() { return player; },
    pull: (panel, signal) => pullPanel(panel, signal, { guide, head, host, player, size: SCENE }),
    remove() { player?.destroy(); root.remove(); },
  };
}

/** @returns {import('./offer-entrance.js').Entrance} */
export function replayEntrance(guide) {
  return async (panel, signal) => {
    const root = document.createElement('div');
    root.className = 'tutorial-offer';
    root.setAttribute('aria-hidden', 'true');
    const actor = viewportGuide(guide, root);
    panel.style.opacity = '0';
    const cleanup = () => { actor.remove(); panel.style.opacity = ''; };
    signal.addEventListener('abort', cleanup, { once: true });
    try {
      await stylesheets();
      if (signal.aborted) return;
      document.body.append(root);
      await actor.peek();
      if (!signal.aborted) await actor.pull(panel, signal);
    } finally {
      signal.removeEventListener('abort', cleanup);
      cleanup();
    }
  };
}

/**
 * Resolves when the visitor answers or dismisses the offer, with 'yes', 'no' or 'busy' (they started
 * using the app). On an animated Yes the guide stays for the handoff to the panel. A drawing failure leaves the choices available.
 * @param {{guide: 'pipsqueak' | 'monte' | 'carlo', name: string, quiet?: boolean, signal?: AbortSignal, start: (entrance?: import('./offer-entrance.js').Entrance) => unknown}} options name: the app or page, for the label
 * @returns {Promise<'yes' | 'no' | 'busy'>}
 */
export async function showOffer({ guide, name, start, quiet = false, signal }) {
  await stylesheets();
  if (signal?.aborted) return 'busy';
  const root = document.createElement('aside');
  root.className = 'tutorial-offer';
  root.dataset.guide = guide;
  root.setAttribute('aria-label', `Tutorial for ${name}`);
  root.innerHTML = `<div class="tutorial-offer-bubble" hidden>
  <p>Tutorial?</p>
  <span class="tutorial-offer-choices"><button type="button" data-answer="yes">Yes</button><button type="button" data-answer="no">No</button></span>
</div>`;
  const bubble = /** @type {HTMLElement} */ (root.querySelector('.tutorial-offer-bubble'));
  const actor = viewportGuide(guide, root);
  const trigger = document.createElement('button');
  if (quiet) {
    root.classList.add('tutorial-offer-quiet');
    trigger.type = 'button';
    trigger.className = 'tutorial-offer-trigger';
    trigger.setAttribute('aria-label', `Ask ${guide[0].toUpperCase() + guide.slice(1)} about the tutorial`);
    trigger.setAttribute('aria-expanded', 'false');
    bubble.id = 'tutorial-restart-question';
    trigger.setAttribute('aria-controls', bubble.id);
    trigger.hidden = true;
    root.prepend(trigger);
  }
  // First in the tab order after any skip link, so a keyboard visitor meets it before the app.
  const skip = document.body.querySelector(':scope > .skip-link');
  if (skip) skip.after(root); else document.body.prepend(root);

  const cleanup = () => actor.remove();
  let gone = false;
  return new Promise((resolve) => {
    const setQuestion = (open, focus = false) => {
      bubble.hidden = !open;
      trigger.setAttribute('aria-expanded', String(open));
      if (focus) (open ? bubble.querySelector('button') : trigger)?.focus({ preventScroll: true });
    };
    const syncMotion = () => actor.player?.setMotion(rigMotion());
    const cancel = () => { if (gone) cleanup(); else void finish('busy'); };
    /** @param {'yes' | 'no' | 'busy'} answer */
    const finish = async (answer) => {
      if (gone) return;
      gone = true;
      for (const [type, fn] of listeners) document.removeEventListener(type, fn, true);
      motionChanges.removeEventListener('change', syncMotion);
      trigger.hidden = true;
      bubble.inert = true;
      if (motionEnabled()) bubble.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
      else bubble.hidden = true;
      try {
        if (answer === 'yes') {
          // The tour takes ownership of this actor and its cancellation during the entrance.
          signal?.removeEventListener('abort', cancel);
          if (actor.player && motionEnabled()) {
            await start(async (panel, signal) => {
              try { await actor.pull(panel, signal); }
              finally { cleanup(); }
            });
          } else { cleanup(); await start(); }
        } else if (signal?.aborted) {
          cleanup();
        } else {
          actor.player?.setMotion(rigMotion());
          if (actor.player) await actor.player.playAction('retract');
          cleanup();
        }
      } catch (error) { cleanup(); console.error(error); }
      signal?.removeEventListener('abort', cancel);
      resolve(answer);
    };
    // Using the app, anywhere but the offer, counts as an answer. Moving focus with Tab does not.
    const outside = (/** @type {Event} */ e) => !root.contains(/** @type {Node} */ (e.target));
    const busy = (/** @type {Event} */ e) => {
      if (!outside(e)) return;
      if (!quiet) void finish('busy');
      else if (!bubble.hidden) setQuestion(false);
    };
    const keys = (/** @type {KeyboardEvent} */ e) => {
      if (quiet) {
        if (e.key === 'Escape' && !bubble.hidden) setQuestion(false, !outside(e));
        return;
      }
      if (outside(e) && !['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) finish('busy');
    };
    /** @type {[string, EventListener][]} */
    const listeners = [['pointerdown', busy], ['input', busy], ['wheel', busy], ['touchmove', busy], ['keydown', /** @type {EventListener} */ (keys)]];
    for (const [type, fn] of listeners) document.addEventListener(type, fn, { capture: true, passive: true });
    signal?.addEventListener('abort', cancel, { once: true });
    motionChanges.addEventListener('change', syncMotion);
    trigger.addEventListener('click', () => setQuestion(bubble.hidden, true));
    root.addEventListener('click', (e) => {
      const answer = /** @type {HTMLElement} */ (e.target).closest('[data-answer]')?.getAttribute('data-answer');
      if (quiet && answer === 'no') setQuestion(false, true);
      else if (answer === 'yes' || answer === 'no') finish(answer);
    });

    // The guide peeks in, then the bubble appears beside it (at once under reduced motion).
    (async () => {
      try {
        await actor.peek();
      } catch (error) {
        console.error(error);
      }
      if (gone) return;
      if (quiet) {
        if (!actor.player) trigger.textContent = 'Tour';
        trigger.hidden = false;
      } else bubble.hidden = false;
    })();
  });
}
