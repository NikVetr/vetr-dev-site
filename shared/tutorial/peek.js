// The guide behind the tour panel: its head and paws over one edge of the panel, its body hidden behind it. Each edge
// is the rig's barrier scene for that edge (shared/guide-rig/barrier-scenes.js: `peek`, and `retract` to duck back),
// placed so that the scene's own panel edge lies exactly on the real panel's edge. The scene paints its panel over
// the body and then the paws over the edge; here that panel paint erases instead (canvas `destination-out`), so the
// real panel, under the canvas, shows through where the body was, and the paws still show over its edge. Changing
// edge, the guide ducks back behind the panel and comes out at the new edge. The tour also requests a retreat
// during panel travel and a new peek at arrival. While it peeks it looks at the step's target, and its eyes follow the mouse; nothing moves while the pointer
// is still or the tab is hidden. With motion off the guide changes edge at once and its eyes rest on the target.
import { loadRig } from './rig.js';
import { motionEnabled, rigMotion } from '../motion.js';

export const EDGES = /** @type {const} */ (['top', 'right', 'bottom', 'left']);
/** @typedef {'top' | 'right' | 'bottom' | 'left'} Edge */
/** @typedef {{left: number, top: number, right: number, bottom: number}} Box */
/** @typedef {{edge: Edge, x: number, y: number, point?: string, canEmerge?: boolean}} Spot where a scene's canvas sits, relative to the panel's corner */
/**
 * @typedef {object} EdgeGeometry in CSS pixels, relative to the scene canvas's top-left corner
 * @property {Box} panel the scene's own panel, which is laid over the real one
 * @property {Box} out what shows past the panel's edge at the peek: head and paws
 * @property {Box} over what shows over the panel at the peek: the paws' grip
 * @property {{out: Box, over: Box}} [visit] space for the climb and greeting, including the return along the same path
 * @property {number} angle the character's rotation in the scene, in degrees (for its gaze)
 * @property {Array<{action: string, x: number, y: number, dx: number, dy: number, out: Box, over: Box}>} points the arm direction and swept area of each exposed point
 * @property {string} silhouette the exposed pixels of the resting pose as a CSS polygon
 * @property {number} size the canvas's side
 */

/** Keep the head at the same scale across authored barrier scenes. The top scene uses 192 CSS pixels.
 * @param {{states: {peek: {sceneScale: number}}}} top
 * @param {{states: {peek: {sceneScale: number}}}} barrier */
export function peekSceneSize(top, barrier) {
  return 192 * top.states.peek.sceneScale / barrier.states.peek.sceneScale;
}

/** Paints the scene with its panel cut out of the canvas instead of painted, leaving its paws over the edge. */
function cutout(/** @type {CanvasRenderingContext2D} */ ctx, /** @type {{x: number, y: number, width: number, height: number}} */ p) {
  const panelFill = new WeakSet();
  const skip = new Set(['#89a293', 'rgba(255, 255, 255, 0.68)', '#d7e1d8']);   // the panel's rim and the scene's floor line
  /** @type {Map<PropertyKey, Function>} */
  const bound = new Map();
  return new Proxy(ctx, {
    get(target, key) {
      if (key === 'createLinearGradient') return (/** @type {number[]} */ ...a) => {
        const g = target.createLinearGradient(a[0], a[1], a[2], a[3]);
        if (a[0] === p.x && a[1] === p.y && a[2] === p.x + p.width && a[3] === p.y + p.height) panelFill.add(g);
        return g;
      };
      if (key === 'fill') return (/** @type {any[]} */ ...a) => {
        if (!panelFill.has(/** @type {any} */ (target.fillStyle))) return Reflect.apply(target.fill, target, a);
        target.save();
        target.globalCompositeOperation = 'destination-out';
        target.shadowColor = 'transparent';
        Reflect.apply(target.fill, target, a);
        target.restore();
      };
      if (key === 'stroke') return (/** @type {any[]} */ ...a) => { if (!skip.has(String(target.strokeStyle))) Reflect.apply(target.stroke, target, a); };
      const value = Reflect.get(target, key, target);
      if (typeof value !== 'function') return value;
      if (!bound.has(key)) bound.set(key, value.bind(target));
      return bound.get(key);
    },
    set(target, key, value) { return Reflect.set(target, key, value, target); },
  });
}

/** The scene for an edge, drawn behind the real panel. */
export function behindPanel(/** @type {any} */ scene) {
  const p = scene.barrier.panel;
  // Monte's natural eye is on the viewer's right. Bring it past the left rim
  // while retaining the authored world-space paw grips through the lean.
  let states = scene.states;
  if (scene.sourceId === 'monte' && scene.edge === 'left') {
    states = { ...states };
    for (const [pose, weight] of Object.entries({ reach: .2, 'reach-upper': .7, peek: 1,
      prepare: 1, 'release-one': .7, 'release-upper': .35 })) {
      const original = states[pose];
      states[pose] = { ...original, sceneX: original.sceneX - 7 * weight,
        sceneAngle: original.sceneAngle - 11 * weight };
    }
  }
  return { ...scene, states, draw: (/** @type {CanvasRenderingContext2D} */ ctx, /** @type {any} */ state, /** @type {any} */ images) => scene.draw(cutout(ctx, p), state, images) };
}

/** What a scene shows at its peek, measured from its pixels. @returns {EdgeGeometry} */
export function measurePeek(/** @type {any} */ scene, size, poses = [scene.states.peek]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 240;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  for (const pose of poses) scene.draw(ctx, pose, {});
  const data = ctx.getImageData(0, 0, 240, 240).data;
  const p = scene.barrier.panel, k = size / 240;
  const out = { left: 240, top: 240, right: 0, bottom: 0 }, over = { left: 240, top: 240, right: 0, bottom: 0 };
  const rows = new Map();
  for (let y = 0; y < 240; y++) for (let x = 0; x < 240; x++) {
    if (data[(y * 240 + x) * 4 + 3] < 24) continue;
    const inside = x >= p.x && x < p.x + p.width && y >= p.y && y < p.y + p.height;
    if (!inside && poses.length === 1) {
      const row = rows.get(y);
      if (row) row.right = x + 1;
      else rows.set(y, { left: x, right: x + 1 });
    }
    const b = inside ? over : out;
    b.left = Math.min(b.left, x); b.top = Math.min(b.top, y); b.right = Math.max(b.right, x + 1); b.bottom = Math.max(b.bottom, y + 1);
  }
  const px = (/** @type {Box} */ b) => (b.right > b.left ? { left: b.left * k, top: b.top * k, right: b.right * k, bottom: b.bottom * k } : { left: 0, top: 0, right: 0, bottom: 0 });
  const contour = [...rows];
  const vertex = (x, y) => `${x / 2.4}% ${y / 2.4}%`;
  const outline = [...contour.map(([y, r]) => vertex(r.left, y)), ...contour.reverse().map(([y, r]) => vertex(r.right, y + 1))];
  return { silhouette: `polygon(${outline.join(',')})`, panel: px({ left: p.x, top: p.y, right: p.x + p.width, bottom: p.y + p.height }), out: px(out), over: px(over),
    angle: scene.inspect(scene.states.peek).actor.angle, size, points: [] };
}

/** Turn a screen-space offset into the rig's rotated gaze coordinates. */
export function gazeDirection(dx, dy, angle) {
  const a = -angle * Math.PI / 180, distance = Math.max(120, Math.hypot(dx, dy));
  return { x: (dx * Math.cos(a) - dy * Math.sin(a)) / distance, y: (dx * Math.sin(a) + dy * Math.cos(a)) / distance };
}

/** Add pointing, petting and greetings to the native edge scene, preserving its supporting paws. */
function interactiveScene(/** @type {any} */ barrier, /** @type {any} */ gestures, /** @type {any} */ rig, size) {
  const scene = behindPanel({ ...barrier, states: { ...barrier.states }, actions: { ...barrier.actions } });
  const geometry = measurePeek(scene, size);
  for (const action of Object.keys(gestures.actions).filter(id => id.startsWith('point-'))) {
    const side = action.endsWith('left') ? 'Left' : 'Right';
    const source = gestures.actions[action];
    const peek = scene.states.peek;
    const keys = source.keyframes.map(({ at, pose }) => {
      if (pose === 'idle') return { at: 0, pose: 'peek' };
      const gesture = gestures.states[pose];
      const state = { ...peek, gazeX: gesture.gazeX, gazeY: gesture.gazeY };
      if (!pose.endsWith('-notice')) {
        state['grip' + side] = 0;
        state.armSpace = 0;
        for (const joint of ['elbow', 'wrist']) for (const axis of ['X', 'Y']) {
          const key = joint + side + axis;
          state[key] = gesture[key];
        }
        state['paw' + side + 'Angle'] = gesture['paw' + side + 'Angle'];
      }
      scene.states[pose] = state;
      return { at: at * .76, pose };
    });
    scene.actions[action] = { ...source, keyframes: [...keys, { at: 1, pose: 'peek' }] };
    const { joints } = scene.inspect(scene.states[action + '-held']);
    const paw = joints['wrist' + side], shoulder = joints['shoulder' + side];
    const rim = geometry.panel, k = size / 240;
    if (paw.x*k >= rim.left && paw.x*k <= rim.right && paw.y*k >= rim.top && paw.y*k <= rim.bottom) continue;
    const dx = paw.x - shoulder.x, dy = paw.y - shoulder.y, length = Math.hypot(dx, dy);
    const poses = [0, .22, .28, .34, .42, .7, 1].map(t => rig.sampleAction(scene, action, t, { eased: true }));
    const swept = measurePeek(scene, size, poses);
    geometry.points.push({ action, x: paw.x * k, y: paw.y * k, dx: dx / length, dy: dy / length, out: swept.out, over: swept.over });
  }
  // Use the authored facial movements, keeping the paws planted in their edge-specific grips.
  for (const action of ['acknowledge', 'wait', 'correct', 'hint']) {
    const source = gestures.actions[action];
    const keys = source.keyframes.map(({ at, pose }) => {
      if (pose === 'idle') return { at: at * .84, pose: 'peek' };
      const state = { ...scene.states.peek };
      for (const key of ['eyeOpen', 'eyeLeftOpen', 'eyeRightOpen', 'eyeSmile', 'headY', 'headTilt', 'yaw', 'gazeX', 'gazeY']) {
        if (key in state) state[key] += gestures.states[pose][key] - gestures.states.idle[key];
      }
      scene.states[pose] = state;
      return { at: at * .84, pose };
    });
    scene.actions[action] = { ...source, keyframes: [...keys, { at: 1, pose: 'peek' }] };
  }
  const bottom = Boolean(scene.actions.hang);
  const emerge = bottom ? scene.actions.hang : scene.actions.emerge;
  const held = bottom ? 'hang' : 'idle';
  // Retrace the climb or flip back to the peek, including the authored easing of each segment.
  const keys = emerge.keyframes;
  scene.actions.tuck = { label: 'Climb back to the peek', duration: 900, keyframes: keys.map((_, i) => {
    const j = keys.length - 1 - i, easing = keys[j + 1]?.easing;
    return { at: 1 - keys[j].at, pose: keys[j].pose, ...(Array.isArray(easing) ? { easing: [...easing].reverse() } : {}) };
  }) };
  // On his feet he waves with a free paw. While hanging he blinks and keeps both grips.
  const greeting = gestures.actions[bottom ? 'wait' : 'greet'];
  scene.actions.hello = { ...greeting, keyframes: greeting.keyframes.map(({ at, pose }) => {
    if (pose === 'idle' || at === 1) return { at, pose: held };
    const state = { ...scene.states[held] }, gesture = gestures.states[pose];
    for (const key of ['headTilt', 'gazeX', 'gazeY', 'eyeOpen', 'eyeLeftOpen', 'eyeRightOpen', 'eyeSmile']) {
      if (key in state) state[key] += gesture[key] - gestures.states.idle[key];
    }
    if (!bottom) {
      state.armSpace = 0;
      for (const key of ['wristRightX', 'wristRightY', 'elbowRightX', 'elbowRightY', 'pawRightAngle', 'padRight']) state[key] = gesture[key];
    }
    scene.states['out-' + pose] = state;
    return { at, pose: 'out-' + pose };
  }) };
  const outside = measurePeek(scene, size, [scene.states[held]]);
  outside.angle = scene.inspect(scene.states[held]).actor.angle;
  // Keep the click silhouette at the held pose, but reserve room for the whole visit.
  const poses = [...keys, ...scene.actions.hello.keyframes].map(({ pose }) => scene.states[pose]);
  const { out, over } = measurePeek(scene, size, poses);
  geometry.visit = { out, over };
  return { scene, geometry, outside };
}

/**
 * The guide behind a panel. `container` moves with the panel and has its origin at the panel's top-left corner.
 * @param {HTMLElement} container @param {'pipsqueak' | 'monte' | 'carlo'} character
 * @param {{onReady?: () => void}} [options] onReady: the geometry is known (the rig has loaded)
 */
export function createPeekGuide(container, character, { onReady } = {}) {
  /** @type {Record<string, EdgeGeometry> | null} */
  let geometry = null;
  /** @type {Map<Edge, {host: HTMLElement, player: any}>} */
  const players = new Map();
  /** @type {any} */
  let rig = null;
  let current = /** @type {Spot | null} */ (null);   // where it peeks, or is about to
  let visible = /** @type {Spot | null} */ (null);
  let retracting = /** @type {Promise<void> | null} */ (null);
  let peeking = false;                               // out and still, so its eyes may move
  let serial = 0;
  let aim = /** @type {{x: number, y: number} | null} */ (null);   // what it looks at, in container coordinates
  let pointer = /** @type {{x: number, y: number} | null} */ (null);
  let frame = 0;
  let gaze = { x: 0, y: 0 };

  const pet = document.createElement('button');
  pet.type = 'button';
  pet.className = 'tour-pet';
  const name = character[0].toUpperCase() + character.slice(1);
  pet.setAttribute('aria-label', `Pet ${name}`);
  pet.hidden = true;
  container.append(pet);
  let stance = 'peek', roundTrip = false, reactions = 0;
  const outside = new Map();
  let playing = 0, releaseExpression = 0;
  const scenes = new Map();
  let step = -1, pointedThisStep = false, consecutivePoints = 0, pointing = '';
  const ready = loadRig(character, 'barrier', 'point').then((globals) => {
    rig = globals;
    const gestures = rig.GuideBehaviors.createDefinition(character);
    const top = rig.GuideBarrier.createDefinition(character, 'top');
    geometry = Object.fromEntries(EDGES.map((edge) => {
      const barrier = edge === 'top' ? top : rig.GuideBarrier.createDefinition(character, edge);
      const size = peekSceneSize(top, barrier);
      const result = interactiveScene(barrier, gestures, rig.GuideRig, size);
      scenes.set(edge, result.scene);
      outside.set(edge, result.outside);
      return [edge, result.geometry];
    }));
    onReady?.();
    return geometry;
  }, (error) => { console.error(error); return null; });

  function playerFor(/** @type {Edge} */ edge) {
    let entry = players.get(edge);
    if (!entry) {
      const host = document.createElement('div');
      host.className = 'tour-peek';
      host.dataset.edge = edge;
      host.setAttribute('aria-hidden', 'true');
      host.hidden = true;
      container.append(host);
      const player = new rig.GuideRig.Player(host, { character: scenes.get(edge), size: geometry[edge].size, pose: 'hidden', motion: rigMotion() });
      host.setAttribute('aria-hidden', 'true');
      entry = { host, player };
      players.set(edge, entry);
    }
    entry.player.setMotion(rigMotion());
    return entry;
  }

  /** The head's place in container coordinates: the middle of what shows past the edge. */
  function headAt() {
    if (!current || !geometry) return null;
    const o = (stance === 'out' ? outside.get(current.edge) : geometry[current.edge]).out;
    return { x: current.x + (o.left + o.right) / 2, y: current.y + (o.top + o.bottom) / 2 };
  }
  /** Turns a direction on screen into the character's own gaze, which rotates with it in the scene. */
  function look(/** @type {{x: number, y: number} | null} */ point, duration = 250) {
    const head = headAt();
    if (!peeking || !current || !head || !point || !geometry) return;
    const dx = point.x - head.x, dy = point.y - head.y, d = Math.hypot(dx, dy);
    if (d < 1) return;
    const next = gazeDirection(dx, dy, (stance === 'out' ? outside.get(current.edge) : geometry[current.edge]).angle);
    if (Math.abs(next.x - gaze.x) < 0.05 && Math.abs(next.y - gaze.y) < 0.05) return;   // not a visible change
    gaze = next;
    players.get(current.edge)?.player.setGaze(next.x, next.y, { duration });
  }

  // Give one cue per visit. After two consecutive pointing steps, let the next one rest.
  function indicate() {
    if (stance !== 'peek' || !current?.point || !peeking || !motionEnabled() || pointedThisStep || consecutivePoints >= 2 || !aim) return;
    pointedThisStep = true;
    consecutivePoints++;
    playGesture(current.point);
  }

  function playGesture(action) {
    if (!visible || pet.hidden) return;
    clearTimeout(releaseExpression);
    const mine = serial, run = ++playing;
    peeking = false;
    pointing = action;
    const { player } = players.get(visible.edge);
    const rest = () => {
      if (mine !== serial || run !== playing) return;
      pointing = '';
      peeking = true;
      gaze = { x: 0, y: 0 };
      if (pointer) lookAtPointer(); else look(aim);
    };
    if (motionEnabled()) player.playAction(action).then(rest);
    else {
      const still = { acknowledge: 'ack-dip', wait: 'waiting-blink', correct: 'correct-reassure', hint: 'hint-lift' }[action];
      player.setPose(still, { duration: 0 });
      releaseExpression = window.setTimeout(() => {
        if (mine !== serial || run !== playing) return;
        player.setPose('peek', { duration: 0 });
        rest();
      }, 650);
    }
  }

  function describePet(out) {
    pet.setAttribute('aria-expanded', String(out));
    pet.title = out ? `Click to tuck ${name} back, or middle-click for a greeting.` : `Click to invite ${name} out. Double-click for a visit and return, or middle-click for a reaction.`;
  }
  describePet(false);

  async function greetOutside() {
    if (!visible || stance !== 'out') return;
    const mine = ++playing, { player } = playerFor(visible.edge);
    peeking = false;
    await player.playAction('hello', { duration: 1050 });
    if (mine !== playing || stance !== 'out') return;
    peeking = true;
    look(aim);
  }

  async function toggleOutside() {
    if (!visible || pet.hidden || (stance !== 'peek' && stance !== 'out')) return;
    const { player, host } = playerFor(visible.edge), edge = visible.edge;
    const nextOut = stance === 'peek';
    roundTrip = false;
    const g = outside.get(edge);
    const pos = host.getBoundingClientRect();
    if (nextOut && (!current?.canEmerge || pos.left + g.out.left < 0 || pos.left + g.out.right > document.documentElement.clientWidth ||
        pos.top + g.out.top < 0 || pos.top + g.out.bottom > innerHeight)) {
      playGesture('acknowledge');
      return;
    }
    clearTimeout(releaseExpression);
    const mine = ++playing;
    stance = nextOut ? 'emerging' : 'returning';
    pointing = '';
    peeking = false;
    const result = await player.playAction(nextOut ? (edge === 'bottom' ? 'hang' : 'emerge') : 'tuck', { duration: nextOut ? 1150 : 900 });
    if (mine !== playing || result.status !== 'completed') return;
    stance = nextOut ? 'out' : 'peek';
    pet.style.clipPath = (nextOut ? g : geometry[edge]).silhouette;
    describePet(nextOut);
    peeking = true;
    if (nextOut && motionEnabled()) {
      await greetOutside();
      if (roundTrip && stance === 'out') void toggleOutside();
    } else look(aim);
  }

  pet.addEventListener('click', event => {
    if (event.detail <= 1) void toggleOutside();
    else if (stance === 'emerging') roundTrip = true;
  });
  pet.addEventListener('pointerdown', event => { if (event.button === 1) event.preventDefault(); });
  pet.addEventListener('auxclick', event => {
    if (event.button !== 1) return;
    event.preventDefault();
    if (stance === 'out') void greetOutside();
    else if (stance === 'peek') playGesture(['hint', 'wait', 'correct'][reactions++ % 3]);
  });

  // The eyes follow a mouse or pen: at most one gaze change per frame and about a dozen a second, each drawn once, and
  // none while the pointer is still or the tab is hidden.
  let lastLook = 0, trailing = 0;
  const lookAtPointer = () => {
    frame = 0;
    if (!pointer || document.hidden) return;
    lastLook = performance.now();
    const box = container.getBoundingClientRect();
    look({ x: pointer.x - box.left, y: pointer.y - box.top }, 0);
  };
  const follow = (/** @type {PointerEvent} */ e) => {
    if (e.pointerType === 'touch' || !motionEnabled()) return;
    pointer = { x: e.clientX, y: e.clientY };
    if (frame || trailing) return;
    const wait = 80 - (performance.now() - lastLook);
    if (wait > 0) trailing = window.setTimeout(() => { trailing = 0; frame = requestAnimationFrame(lookAtPointer); }, wait);
    else frame = requestAnimationFrame(lookAtPointer);
  };

  return {
    ready,
    get geometry() { return geometry; },
    setStep(index) {
      if (step !== index) {
        if (!pointedThisStep) consecutivePoints = 0;
        pointedThisStep = false;
        if (stance === 'emerging') roundTrip = true;
        else if (stance === 'out') void toggleOutside();
      }
      step = index;
    },
    /** Where it peeks now (or is about to), or null. */
    get spot() { return current; },
    /** The visible guide, in container coordinates: past the edge and over the panel. */
    boxes() {
      if (!visible || !geometry) return null;
      const host = players.get(visible.edge).host;
      const canvas = host.getBoundingClientRect(), panel = container.getBoundingClientRect();
      const x = canvas.left - panel.left, y = canvas.top - panel.top;
      const edge = geometry[visible.edge];
      const g = stance === 'out' ? outside.get(visible.edge) : edge.points.find(p => p.action === pointing) ?? edge;
      const at = (/** @type {Box} */ b) => ({ left: b.left + x, top: b.top + y, right: b.right + x, bottom: b.bottom + y });
      return { out: at(g.out), over: at(g.over) };
    },
    /**
     * Peeks from a spot, looking at `target` (container coordinates), or ducks away with `spot` null. A new edge or
     * place means ducking back behind the panel first.
     * @param {Spot | null} spot @param {{x: number, y: number} | null} target
     */
    async show(spot, target, retractDuration = 360, peekDuration = undefined) {
      // A new target (a new step) takes the eyes back from the mouse; the same one asked again leaves them be.
      const moved = !aim || !target || Math.hypot(target.x - aim.x, target.y - aim.y) > 24;
      aim = target;
      if (moved) pointer = null;
      const same = spot === current || (spot && current && spot.edge === current.edge && spot.x === current.x && spot.y === current.y);
      if (same) {
        current = spot;
        if (!spot) return retracting;
        // A menu can open or the panel can grow without changing the peek's anchor.
        if (!spot.canEmerge && (stance === 'out' || stance === 'emerging')) {
          playing++;
          stance = 'peek';
          describePet(false);
          pet.style.clipPath = geometry[spot.edge].silhouette;
          players.get(spot.edge).player.setPose('peek', { duration: 0 });
          peeking = true;
        }
        if (pointing.startsWith('point-') && pointing !== spot.point && visible) {
          players.get(visible.edge).player.setPose('peek', { duration: 0 });
        }
        indicate();
        if (!pointer) look(aim);
        return;
      }
      roundTrip = false;
      const wasOut = stance !== 'peek';
      stance = 'peek';
      describePet(false);
      playing++;
      pet.hidden = true;
      const mine = ++serial;
      pointing = '';
      current = spot;
      peeking = false;
      gaze = { x: 0, y: 0 };
      // Retargeting during a retreat changes only the next entrance. Finish hiding the host actually on screen.
      if (visible && !retracting) {
        const old = playerFor(visible.edge);
        const tuck = wasOut && !old.player.inactive ? old.player.playAction('tuck', { duration: retractDuration * .55 }) : Promise.resolve();
        const retreat = tuck.then(() => retracting === retreat && old.player.playAction('retract', {
          duration: old.player.inactive ? 0 : retractDuration * (wasOut ? .45 : 1)
        })).then(() => {
          if (retracting !== retreat) return;
          old.host.hidden = true;
          visible = null;
          retracting = null;
        });
        retracting = retreat;
      }
      await retracting;
      if (!spot || mine !== serial) return;
      await ready;
      if (!geometry || mine !== serial) return;
      const { host, player } = playerFor(spot.edge);
      const rim = geometry[spot.edge].panel;
      // Let CSS carry the old edge with the live panel even when new step text changes its height during retreat.
      host.style.left = spot.edge === 'right' ? `calc(100% - ${rim.right}px)` : `${spot.x}px`;
      host.style.top = spot.edge === 'bottom' ? `calc(100% - ${rim.bottom}px)` : `${spot.y}px`;
      const g = geometry[spot.edge];
      Object.assign(pet.style, { left: host.style.left, top: host.style.top, width: `${g.size}px`, height: `${g.size}px`, clipPath: g.silhouette });
      visible = spot;
      host.hidden = false;
      player.scrubAction('peek', 0, { from: 'hidden' });
      const result = await player.playAction('peek', { duration: peekDuration });
      if (mine !== serial || result.status !== 'completed') return;
      pet.hidden = false;
      peeking = true;
      indicate();
      look(aim);
    },
    /** Grip the real bottom rim and hold it throughout the exit. */
    async hangForExit(signal) {
      const edges = await ready;
      if (!edges || signal.aborted) return;
      const g = edges.bottom;
      const spot = visible?.edge === 'bottom' ? visible : { edge: /** @type {const} */ ('bottom'),
        x: (container.offsetWidth - g.size) / 2, y: container.offsetHeight - g.panel.bottom };
      if (stance !== 'out' || visible?.edge !== 'bottom') {
        await this.show(spot, null, 270, 360);
        if (signal.aborted) return;
        peeking = false;
        pet.hidden = true;
        playing++;
        await playerFor('bottom').player.playAction('hang', { duration: 790 });
      }
      pet.hidden = true;
    },
    syncMotion() {
      for (const { player } of players.values()) player.setMotion(rigMotion());
    },
    /** Starts or stops following the pointer (with the tour). @param {boolean} on */
    track(on) {
      if (on) addEventListener('pointermove', follow, { passive: true });
      else { removeEventListener('pointermove', follow); cancelAnimationFrame(frame); clearTimeout(trailing); frame = trailing = 0; }
    },
    /** Hides at once (the tour has ended). */
    reset() {
      playing++;
      stance = 'peek';
      describePet(false);
      clearTimeout(releaseExpression);
      pet.hidden = true;
      serial++;
      consecutivePoints = 0;
      pointedThisStep = false;
      pointing = '';
      current = visible = null;
      retracting = null;
      peeking = false;
      for (const { host, player } of players.values()) { host.hidden = true; player.scrubAction('peek', 0, { from: 'hidden' }); }
    },
  };
}
