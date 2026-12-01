// The barrier scene supplies the walk out and the duck back. During the card scene the real first-step panel
// occupies the drawn card's position. The same sampled pose places its edge and the paw gripping it.
import { loadRig } from './rig.js';
import { rigMotion } from '../motion.js';

/** @typedef {(panel: HTMLElement, signal: AbortSignal) => Promise<void>} Entrance */

/** @param {HTMLElement} panel @param {AbortSignal} signal
 * @param {{guide: 'monte'|'carlo'|'pipsqueak', head: HTMLElement, host: HTMLElement, player: any, size: number}} offer */
export async function pullPanel(panel, signal, { guide, head, host, player, size }) {
  const unit = panel.parentElement;
  const stage = document.createElement('div');
  stage.className = 'tutorial-entrance';
  stage.setAttribute('aria-hidden', 'true');
  document.body.append(stage);
  const hand = document.createElement('div');
  stage.append(hand);
  let pull, glide;
  const cancel = () => { player.destroy(); pull?.destroy(); glide?.cancel(); };
  signal.addEventListener('abort', cancel, { once: true });
  document.documentElement.classList.add('tutorial-entering');
  try {
    panel.style.opacity = '0';
    head.classList.add('tutorial-offer-emerging');
    const barrier = player.character;
    const k = size / 240;
    const oldTop = host.getBoundingClientRect().top;
    const [rig] = await Promise.all([loadRig(guide, 'pull'), player.playAction('emerge', { duration: 1050 })]);
    if (signal.aborted) return;
    const scene = rig.GuideTutorial.createDefinition(guide);
    const native = rig.GuideRigDefinitions[guide];
    const idle = barrier.inspect(barrier.states.idle).actor;
    const start = scene.inspect(scene.states.pushed), end = scene.inspect(scene.states.idle);
    const scale = k * idle.scale / start.actor.scale;
    const width = document.documentElement.clientWidth;
    const edgeX = barrier.barrier.panel.x;
    const floorFromIdle = (start.floor - start.actor.y) * scale;
    const floorY = Math.max(panel.offsetHeight + 8, Math.min(innerHeight - 8, oldTop + idle.y * k + floorFromIdle));
    const sceneTop = floorY - start.floor * scale;
    const dockX = Math.max(85, width - panel.offsetWidth - 12);
    const edge = (x) => {
      const dock = unit.getBoundingClientRect();
      panel.style.translate = `${x - dock.left}px ${floorY - panel.offsetHeight - dock.top}px`;
    };
    // Bridge the two scenes' standing positions during the reach and release. At contact the authored
    // wrist is exactly on the DOM edge. Both idle endpoints coincide with the barrier actor.
    const standingX = (idle.x - edgeX) * k;
    const align = standingX - (start.actor.x - start.target.x) * scale;
    const actor = { ...scene, draw(ctx, state, images) {
      const pose = scene.inspect(state);
      const travel = (start.target.x - pose.target.x) / (start.target.x - end.target.x);
      const x = width + (dockX - width) * travel;
      edge(x);
      const left = x - pose.target.x * scale + (1 - pose.grip) * align;
      hand.style.transform = `translate(${left}px,${sceneTop}px)`;
      ctx.save();
      ctx.translate(pose.actor.x, pose.actor.y);
      ctx.scale(pose.actor.scale, pose.actor.scale);
      ctx.translate(-120, -130);
      native.draw(ctx, pose.nativePose, images);
      ctx.restore();
    } };
    pull = new rig.GuideRig.Player(hand, { character: actor, size: scale * 240, pose: 'pushed', motion: rigMotion() });
    await pull.ready;
    if (signal.aborted) return;
    host.hidden = true;
    panel.style.opacity = '';
    stage.dataset.action = 'pull';
    await pull.playAction('pull', { duration: 1700 });
    if (signal.aborted) return;
    pull.destroy();
    hand.remove();

    stage.append(host);
    Object.assign(host.style, { position: 'absolute', left: `${dockX - edgeX * k}px`, top: `${floorY - floorFromIdle - idle.y * k}px` });
    host.hidden = false;
    stage.dataset.action = 'return';
    await player.playAction('return', { duration: 1000 });
    if (signal.aborted) return;
    host.hidden = true;
    // The motion preference can change while the rig is stepping out or returning.
    // Its final DOM glide follows the same preference as the character.
    if (player.reducedMotion) return;
    const offset = panel.style.translate;
    panel.style.translate = '';
    glide = panel.animate([{ translate: offset }, { translate: '0px 0px' }], { duration: 420, easing: 'ease-in-out' });
    await glide.finished.catch(() => {});
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    panel.style.opacity = '';
    panel.style.translate = '';
    stage.remove();
    document.documentElement.classList.remove('tutorial-entering');
  }
}
