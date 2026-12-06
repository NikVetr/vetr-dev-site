// Three neighbours share the directory contours and the same ledge at the foot of the page.
import { motionChanges, motionEnabled } from '../shared/motion.js';
import { loadRig } from '../shared/tutorial/rig.js';
import { behindPanel, gazeDirection, measurePeek, peekSceneSize } from '../shared/tutorial/peek.js';
import { box, grow, meets, union } from '../shared/tutorial/placement.js';

const cast = { academic: 'monte', art: 'carlo', everyday: 'pipsqueak' };
const idlePose = { monte: 'happy', carlo: 'think', pipsqueak: 'airplane' };
const powers = { monte: 'psychic', carlo: 'avatar', pipsqueak: 'powerup' };
const opposite = { top: 'bottom', right: 'left', bottom: 'top', left: 'right' };

// Sample flat stretches. A perch has to fit the actual artwork, the field and the viewport sides.
function pickPerch(segments, perchAt, previous) {
  let candidates = [];
  for (const [index, s] of segments.entries()) {
    const count = Math.max(1, Math.ceil(Math.hypot(s.endX - s.x, s.endY - s.y) / 60));
    for (let i = 0; i < count; i++) {
      const candidate = perchAt(index, (i + .25 + Math.random() * .5) / count);
      if (candidate) candidates.push(candidate);
    }
  }
  if (previous) {
    const elsewhere = candidates.filter(c => Math.hypot(c.left - previous.left, c.top - previous.top) > 56);
    if (elsewhere.length) candidates = elsewhere;
  }
  if (candidates.some(c => c.visible)) candidates = candidates.filter(c => c.visible);
  if (candidates.some(c => c.index !== previous?.index)) candidates = candidates.filter(c => c.index !== previous?.index);
  const preferred = candidates.filter(c => c.edge === opposite[previous?.edge]);
  if (preferred.length && Math.random() < .7) candidates = preferred;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

// Fit the library's two-foot sidestep to the standing barrier figure. The button
// carries the horizontal travel, so the visible animal and its hit target stay together.
function addFloorSteps(scene, rig, gestures, size) {
  const standing = scene.states.idle;
  const scale = gestures.inspect(gestures.states.idle).actor.scale;
  scene.actions = { ...scene.actions };
  for (const direction of ['left', 'right']) {
    const name = 'step-aside-' + direction;
    const action = gestures.actions[name];
    const keyframes = Array.from({ length: 17 }, (_, i) => {
      const at = i / 16, pose = name + '-' + i;
      const sample = rig.GuideRig.sampleAction(gestures, name, at);
      const { nativePose, feet } = gestures.inspect(sample);
      // Keep the planted foot fixed and give the lifted paw clearance at phone scale.
      for (const side of ['Left', 'Right']) {
        const lift = feet?.[side].lift ?? 0;
        nativePose['foot' + side + 'Y'] -= lift;
        nativePose['knee' + side + 'Y'] -= lift;
      }
      scene.states[pose] = { ...standing, ...nativePose, armSpace: 0 };
      return { at, pose, easing: [1, 1] };
    });
    scene.actions[name] = { ...action, keyframes };
  }
  return gestures.states['aside-right'].actorX / scale * standing.sceneScale * size / 240;
}

export function landingCritters(frame) {
  const field = document.createElement('div');
  const floor = document.querySelector('.critter-floor');
  if (!(floor instanceof HTMLElement)) throw new Error('Missing landing footer');
  field.className = 'critter-field';
  frame.append(field);
  let contours = new Map();
  const pets = new Map();
  let idleTimer = 0, powerTimer = 0, lastLead = null;
  let floorVisible = false;
  let encounter = null, lastGame = '';
  new IntersectionObserver(([entry]) => {
    floorVisible = entry.isIntersecting;
    scheduleIdle();
  }).observe(floor);

  function makePet(category, id) {
    const button = document.createElement('button'), host = document.createElement('span');
    button.type = 'button';
    button.className = 'critter';
    button.dataset.critter = id;
    button.hidden = true;
    host.setAttribute('aria-hidden', 'true');
    button.append(host);
    field.append(button);
    const pet = { category, id, button, host, stage: 'loading', perch: null, player: null, rig: null,
      timer: 0, powerTime: 0, out: null, geometry: null, scenes: new Map(), name: id[0].toUpperCase() + id.slice(1) };
    // Reserve the catch on press, including during the retreat. Complete it on a native click
    // so dragging away or scrolling on touch can still cancel it.
    button.onpointerdown = event => {
      if (!event.isPrimary || event.button !== 0 || !['section', 'hiding'].includes(pet.stage)) return;
      clearTimeout(pet.timer);
      pet.timer = 0;
      if (pet.stage === 'hiding') {
        stage(pet, 'section', 'Catch');
        pet.player.setPose('peek', { duration: 150 });
      }
    };
    host.addEventListener('posechange', () => {
      const powered = pet.stage === 'special' && !pet.walking && pet.player.sample()[powers[id]] > .8;
      if (powered !== button.hasAttribute('data-powered')) {
        button.toggleAttribute('data-powered', powered);
        syncPowerClock();
      }
    });
    button.onclick = () => activate(pet);
    return pet;
  }

  function stage(pet, value, label) {
    pet.stage = pet.button.dataset.stage = value;
    if (value === 'special') pet.powerTime = 0;
    else if (pet.button.hasAttribute('data-powered')) {
      pet.button.removeAttribute('data-powered');
      syncPowerClock();
    }
    pet.button.setAttribute('aria-label', label + ' ' + pet.name);
  }

  function sceneFor(pet, edge) {
    if (!pet.scenes.has(edge)) {
      const native = pet.rig.GuideRigDefinitions[pet.id];
      const top = pet.rig.GuideBarrier.createDefinition({
        ...native,
        draw(ctx, state, images) { native.draw(ctx, {...state, powerTime: pet.powerTime}, images); },
      }, 'top');
      const scene = behindPanel(edge === 'top' ? top : pet.rig.GuideBarrier.createDefinition(pet.id, edge));
      const size = peekSceneSize(top, scene);
      const geometry = measurePeek(scene, size);
      // The head and the paws gripping the front of the rim are both catchable.
      const hit = grow(union([geometry.out, geometry.over].filter(b => b.right > b.left)), 4);
      const vertical = edge === 'left' || edge === 'right';
      const anchorX = vertical ? geometry.panel[edge] : (hit.left + hit.right) / 2;
      const anchorY = vertical ? (hit.top + hit.bottom) / 2 : geometry.panel[edge];
      let floorArt = null;
      if (edge === 'top') {
        const gestures = pet.rig.GuideBehaviors.createDefinition(pet.id);
        scene.states = { ...scene.states };
        const poses = [powers[pet.id], idlePose[pet.id], 'wave', 'celebrate', 'curious', 'point-left-held', 'point-right-held'];
        for (const pose of poses) {
          const body = native.states[pose] || gestures.states[pose];
          const state = { ...scene.states.idle, armSpace: 0 };
          for (const channel of Object.keys(native.states.idle)) state[channel] = body[channel];
          scene.states[pose] = state;
        }
        if (pet.id !== 'pipsqueak') {
          scene.states['swat-contact'] = {...scene.states.idle, ...native.states.leap, armSpace: 0,
            gazeY: -1, sceneY: scene.states.idle.sceneY - 16};
          scene.actions = {...scene.actions, swat: {label: 'Reach for the cursor', duration: 620, keyframes: [
            {at: 0, pose: 'idle'}, {at: .44, pose: 'swat-contact'}, {at: .56, pose: 'swat-contact'}, {at: 1, pose: 'idle'},
          ]}};
        }
        if (pet.id === 'carlo') pet.stride = addFloorSteps(scene, pet.rig, gestures, size);
        floorArt = measurePeek(scene, size, [scene.states.idle, ...poses.map(pose => scene.states[pose])]).out;
      }
      pet.scenes.set(edge, { scene, geometry, hit, anchorX, anchorY, floorArt });
    }
    return pet.scenes.get(edge);
  }

  function mount(pet, edge) {
    pet.player?.destroy();
    const { scene, geometry, hit } = sceneFor(pet, edge);
    pet.geometry = geometry;
    pet.button.dataset.edge = edge;
    pet.player = new pet.rig.GuideRig.Player(pet.host, { character: scene, pose: 'hidden', size: geometry.size, motion: 'full' });
    hitBox(pet, hit);
    pet.button.hidden = false;
  }

  function hitBox(pet, out) {
    pet.out = out;
    Object.assign(pet.button.style, { width: (out.right - out.left) + 'px', height: (out.bottom - out.top) + 'px' });
    Object.assign(pet.host.style, { left: -out.left + 'px', top: -out.top + 'px' });
  }

  function section(pet, move) {
    const segments = contours.get(pet.category);
    if (!segments?.length || !pet.rig) return;
    const origin = frame.getBoundingClientRect();
    const old = pet.perch;
    const layer = field.getBoundingClientRect();
    const left = Math.max(layer.left, 0) + 6, right = Math.min(layer.right, document.documentElement.clientWidth) - 6;
    const headerBottom = frame.ownerDocument.querySelector('.mobile-bar')?.getBoundingClientRect().bottom ?? 0;
    const blocked = Array.from(frame.querySelectorAll('.cluster-label'), el => el.getBoundingClientRect());
    for (const other of pets.values()) {
      if (other !== pet && other.perch && !other.button.hidden && other.button.parentElement === field)
        blocked.push(other.button.getBoundingClientRect());
    }
    function perchAt(index, t) {
      const s = segments[index];
      const { hit, anchorX, anchorY } = sceneFor(pet, s.edge);
      const x = origin.left + s.x + (s.endX - s.x) * t;
      const y = origin.top + s.y + (s.endY - s.y) * t;
      const rect = box(x - anchorX + hit.left, y - anchorY + hit.top, hit.right - hit.left, hit.bottom - hit.top);
      const vertical = s.x === s.endX;
      const clearance = vertical ? (rect.bottom - rect.top) / 2 : (rect.right - rect.left) / 2;
      if (Math.min(t, 1 - t) * Math.hypot(s.endX - s.x, s.endY - s.y) < clearance + 8) return null;
      if (rect.left < left || rect.right > right || rect.top < layer.top || rect.bottom > layer.bottom ||
          blocked.some(b => meets(grow(rect, 5), b))) return null;
      return { index, edge: s.edge, t, left: rect.left - layer.left, top: rect.top - layer.top,
        visible: rect.top >= headerBottom + 6 && rect.bottom <= innerHeight - 6 };
    }
    const retained = !move && old && segments[old.index]?.edge === old.edge && perchAt(old.index, old.t);
    const perch = retained || pickPerch(segments, perchAt, old);
    if (!perch) {
      pet.button.hidden = true;
      pet.perch = null;
      stage(pet, 'loading', 'Catch');
      return;
    }
    pet.perch = perch;
    if (!old || old.edge !== perch.edge || move) {
      mount(pet, perch.edge);
      stage(pet, 'section', 'Catch');
      pet.player.playAction('peek', { duration: 520 });
    }
    pet.button.style.left = perch.left + 'px';
    pet.button.style.top = perch.top + 'px';
  }

  function floorLayout() {
    for (const p of pets.values()) {
      if (p.button.parentElement !== floor || p.stage === 'caught') continue;
      const dog = p.id === 'pipsqueak';
      const laneStart = dog ? '100% - var(--dog-room)' : '0px';
      const laneWidth = dog ? 'var(--dog-room)' : 'var(--cat-room)';
      const offset = dog ? 0 : p.id === 'carlo' ? 36 : -42;
      const half = p.geometry.size / 2, art = sceneFor(p, 'top').floorArt;
      const scaled = px => `var(--footer-scale) * ${px}px`;
      const centre = `clamp(calc(${scaled(half - art.left + 4)}), calc(${laneWidth} / 2 + ${scaled(offset)}), calc(${laneWidth} - ${scaled(art.right - half + 4)}))`;
      p.button.style.left = `calc(${laneStart} + ${centre} + ${scaled(p.out.left - half)} + var(--footer-scale) * var(--step-x, 0px))`;
      p.button.style.bottom = `calc(${scaled(p.geometry.panel.top - p.out.bottom)})`;
    }
  }

  // Carlo's orbit needs clearance on the cats' shared side. His normal pose and
  // Monte's psychic eye both fit in their usual places.
  async function makeRoom() {
    const p = pets.get('carlo');
    if (!p || p.walking || !['standing', 'special'].includes(p.stage)) return;
    const needsRoom = () => p.stage === 'special' && pets.get('monte')?.button.parentElement === floor;
    if (Boolean(p.aside) === needsRoom()) return;
    p.walking = true;
    p.button.removeAttribute('data-powered');
    syncPowerClock();
    try {
      // Lower a powered-up Carlo to his feet before he walks.
      await p.player.setPose('idle', { duration: 300 });
      while (pets.get('carlo') === p && Boolean(p.aside) !== needsRoom()) {
        const outward = needsRoom();
        const trackStep = e => {
          const travel = outward ? e.detail.progress : 1 - e.detail.progress;
          p.button.style.setProperty('--step-x', travel * p.stride + 'px');
        };
        p.host.addEventListener('rigframe', trackStep);
        try {
          const result = await p.player.playAction('step-aside-' + (outward ? 'right' : 'left'), { duration: 680 });
          if (result.status !== 'completed') return;
          p.aside = outward;
        } finally {
          p.host.removeEventListener('rigframe', trackStep);
        }
      }
      if (pets.get('carlo') === p) p.player.setPose(p.stage === 'special' ? powers.carlo : 'idle', { duration: 420 });
    } finally {
      p.walking = false;
    }
  }

  function settledPets() {
    return [...pets.values()].filter(p => ['ledge', 'standing', 'special'].includes(p.stage));
  }

  // A held pose has no rig transition to advance it. Refresh only powered, visible
  // actors at ten frames a second; moving actors are already drawn by the rig.
  function syncPowerClock() {
    const running = floor.hasAttribute('data-awake') && floor.querySelector('[data-powered]');
    if (!running) { clearInterval(powerTimer); powerTimer = 0; return; }
    if (powerTimer) return;
    powerTimer = window.setInterval(() => {
      for (const p of pets.values()) {
        if (!p.button.hasAttribute('data-powered') || p.player.inactive) continue;
        p.powerTime += .1;
        if (!p.player.animating) p.player.setParameters({}, {duration: 0});
      }
    }, 100);
  }

  // One shared timer leaves the group still between encounters, however many guides are here.
  function scheduleIdle() {
    clearTimeout(idleTimer);
    const awake = floorVisible && !document.hidden && motionEnabled();
    floor.toggleAttribute('data-awake', awake);
    syncPowerClock();
    if (!awake) { finishEncounter(0); return; }
    if (!settledPets().length) return;
    idleTimer = window.setTimeout(() => {
      if (document.hidden || !floorVisible || !motionEnabled()) return;
      const ready = settledPets().filter(p => !p.walking && !p.player.animating && !p.player.inactive);
      const others = ready.filter(p => p.id !== lastLead);
      const pool = others.length ? others : ready;
      const lead = pool[Math.floor(Math.random() * pool.length)];
      if (lead) {
        lastLead = lead.id;
        const companions = ready.filter(p => p !== lead);
        if (companions.length > 1 && Math.random() < .5) companions.reverse();
        void playEncounter([lead, ...companions]);
      }
      scheduleIdle();
    }, 35000 + Math.random() * 30000);
  }

  function homePose(p) {
    return p.stage === 'ledge' ? 'peek' : p.stage === 'special' ? powers[p.id] : 'idle';
  }

  function finishEncounter(duration) {
    if (!encounter) return;
    const crew = encounter;
    encounter = null;
    for (const p of crew) {
      if (pets.get(p.id) === p) p.player.setPose(homePose(p), { duration });
    }
  }

  // A beat hands attention to the next animal. Clicking any animal ends the whole exchange.
  async function playEncounter(crew) {
    const [lead, friend, third] = crew;
    encounter = crew;
    const ledge = crew.find(p => p.stage === 'ledge');
    const powered = crew.find(p => p.stage === 'special');
    const games = friend ? ['imitation', 'follow the paw'] : ['solo'];
    if (ledge && friend) games.push('peekaboo');
    if (powered && friend) games.push('encore');
    const candidates = games.length > 1 ? games.filter(game => game !== lastGame) : games;
    const game = lastGame = candidates[Math.floor(Math.random() * candidates.length)];
    const gesture = (p, other, pose) => faceNeighbour(p, other, pose, 600);
    const point = (p, other) => gesture(p, other, p.button.offsetLeft < other.button.offsetLeft ? 'point-right-held' : 'point-left-held');
    const next = async (...actions) => (await Promise.all(actions)).every(r => r.status === 'completed') && encounter === crew;
    try {
      if (game === 'solo') {
        if (await next(gesture(lead, null, 'curious'))) await gesture(lead, null, idlePose[lead.id]);
      } else if (game === 'peekaboo') {
        const [seeker, witness] = crew.filter(p => p !== ledge);
        if (!await next(ledge.player.playAction('retract', { duration: 380 }), gesture(seeker, ledge, 'curious'))) return;
        if (!await next(witness ? point(witness, ledge) : gesture(seeker, ledge, idlePose[seeker.id]))) return;
        if (await next(ledge.player.playAction('peek', { duration: 520 }))) await gesture(seeker, ledge, 'celebrate');
      } else if (game === 'encore') {
        const [fan, witness] = crew.filter(p => p !== powered);
        if (!await next(point(fan, powered))) return;
        if (!await next(gesture(powered, fan, 'celebrate'), ...(witness ? [gesture(witness, powered, 'curious')] : []))) return;
        await gesture(witness || fan, powered, 'celebrate');
      } else if (game === 'follow the paw') {
        if (!await next(point(lead, friend))) return;
        if (!await next(point(friend, third || lead))) return;
        await Promise.all([gesture(third || lead, friend, 'wave'), gesture(friend, third || lead, 'celebrate')]);
      } else {
        if (!await next(gesture(lead, friend, idlePose[lead.id]), gesture(friend, lead, 'curious'))) return;
        if (!await next(gesture(friend, lead, idlePose[friend.id]))) return;
        await Promise.all([gesture(lead, friend, 'celebrate'), ...(third ? [gesture(third, friend, 'wave')] : [])]);
      }
    } finally {
      if (encounter === crew) finishEncounter(460);
    }
  }

  function faceNeighbour(p, neighbour, pose, duration) {
    const player = p.player, stance = p.stage, home = homePose(p);
    const direction = neighbour ? Math.sign(neighbour.button.offsetLeft - p.button.offsetLeft) : Math.random() < .5 ? -1 : 1;
    const states = player.character.states;
    const body = { ...states[stance === 'standing' ? pose : home] };
    // On the rim, keep both paws planted. Only borrow the expression from the standing pose.
    if (stance !== 'standing') {
      for (const channel of ['eyeOpen', 'eyeSmile', 'eyeLeftOpen', 'eyeRightOpen', 'earFlat', 'headY', 'headTilt']) {
        if (channel in body) body[channel] += states[pose][channel] - states.idle[channel];
      }
    }
    body.yaw = direction * .45;
    body[stance === 'special' && p.id === 'monte' ? 'psychicGazeX' : 'gazeX'] = direction * .85;
    return player.setParameters(body, { duration });
  }

  function react(source) {
    for (const p of pets.values()) {
      if (p === source || p.walking || !['standing','ledge','special'].includes(p.stage)) continue;
      const direction = p.button.offsetLeft < source.button.offsetLeft ? 1 : -1;
      if (p.stage !== 'standing') {
        if (p.stage === 'special') {
          const gaze = p.id === 'monte' ? 'psychicGazeX' : 'gazeX';
          p.player.setParameters({ ...p.player.character.states[powers[p.id]], [gaze]: direction }, { duration: 420 });
        } else if (source.stage === 'special' && source.id === 'monte') {
          // A psychic flash makes a companion on the ledge duck, then sneak another look.
          const player = p.player;
          player.playAction('retract', { duration: 260 }).then(result => {
            if (result.status === 'completed' && p.stage === 'ledge') player.playAction('peek', { duration: 440 });
          });
        } else {
          // A second neighbour may interrupt a duck. Settle back into the full peek as the eyes turn.
          const player = p.player;
          player.setPose('peek', { duration: 220 }).then(result => {
            if (result.status === 'completed' && p.stage === 'ledge')
              player.setGaze(direction, source.stage === 'ledge' ? 0 : -.6);
          });
        }
        continue;
      }
      const pose = source.stage === 'ledge' ? 'wave'
        : source.stage === 'special' ? (source.id === 'pipsqueak' ? 'celebrate' : 'curious')
        : 'point-' + (direction > 0 ? 'right' : 'left') + '-held';
      const player = p.player;
      player.setPose(pose, { duration: 320 }).then(async result => {
        if (result.status !== 'completed' || p.stage !== 'standing') return;
        const gaze = await player.setGaze(direction, source.stage === 'ledge' ? .6 : -.2, { duration: 620 });
        if (gaze.status === 'completed' && p.stage === 'standing') player.setPose('idle', { duration: 440 });
      });
    }
  }

  async function activate(p) {
    finishEncounter(160);
    const togglingPower = p.stage === 'standing' || p.stage === 'special';
    clearTimeout(p.timer);
    p.timer = 0;
    clearTimeout(idleTimer);
    if (p.stage === 'section' || p.stage === 'hiding') {
      stage(p, 'caught', 'Caught');
      // Retreat in the section. An offscreen rig pauses if the visitor scrolls away immediately,
      // so transfer it after the retreat duration even when its last frame is out of view.
      const retreat = 220;
      p.player.playAction('retract', { duration: retreat });
      await new Promise(resolve => setTimeout(resolve, retreat));
      if (pets.get(p.id) !== p) return;
      floor.append(p.button);
      p.button.style.top = '';
      stage(p, 'arriving', 'Arriving');
      mount(p, 'top');
      floorLayout();
      if ((await p.player.playAction('peek', { duration: 610 })).status !== 'completed') return;
      stage(p, 'ledge', 'Help up');
    } else if (p.stage === 'ledge') {
      stage(p, 'climbing', 'Climbing');
      if ((await p.player.playAction('emerge', { duration: 1050 })).status !== 'completed') return;
      const size = p.geometry.size;
      hitBox(p, { left: size*.31, right: size*.69, top: size*.09, bottom: p.geometry.panel.top });
      stage(p, 'standing', 'Power up');
    } else if (togglingPower) {
      const special = p.stage === 'standing';
      stage(p, special ? 'special' : 'standing', special ? 'Calm' : 'Power up');
    } else { scheduleIdle(); return; }
    scheduleIdle();
    floorLayout();
    void makeRoom();
    if (togglingPower && !p.walking) p.player.setPose(p.stage === 'special' ? powers[p.id] : 'idle', { duration: 590 });
    react(p);
    if (p.stage === 'standing' && !p.walking) {
      const neighbour = Array.from(pets.values()).find(other => other !== p && ['standing','ledge','special'].includes(other.stage));
      if (neighbour) {
        const direction = neighbour.button.offsetLeft < p.button.offsetLeft ? -1 : 1;
        p.player.setParameters({ ...p.player.character.states.idle, gazeX: direction, yaw: direction * .35 }, { duration: 540 });
      }
    }
  }

  function sync() {
    for (const [category, id] of Object.entries(cast)) {
      const existing = pets.get(id);
      if (!motionEnabled()) {
        if (existing) {
          clearTimeout(existing.timer);
          existing.player?.destroy();
          existing.button.remove();
          pets.delete(id);
        }
      } else if (!existing && contours.size) {
        const p = makePet(category, id);
        pets.set(id, p);
        loadRig(/** @type {'monte'|'carlo'|'pipsqueak'} */ (id), 'barrier', 'point').then(rig => {
          if (pets.get(id) !== p) return;
          p.rig = rig;
          section(p, true);
        });
      } else if (existing?.stage === 'section' || existing?.stage === 'loading') section(existing, false);
    }
  }
  let lookTimer = 0, pointer = null, nextPounce = 0;
  // Aim the arm in the rig's frame, then let the jump cover the distance
  // left after its two-link solver has placed the wrist at a natural reach.
  async function swat(p, arm, target) {
    const player = p.player, scene = player.character;
    const canvas = player.canvas.getBoundingClientRect(), scale = canvas.width / 240;
    const original = scene.states['swat-contact'];
    const pose = {...original, gazeX: arm === 'Left' ? -.5 : .5, ['pad' + arm]: 1};
    const {actor, joints} = scene.inspect(pose);
    const shoulder = joints['shoulder' + arm];
    pose['wrist' + arm + 'X'] = pose['shoulder' + arm + 'X'] + ((target.x - canvas.left) / scale - shoulder.x) / actor.scale;
    pose['wrist' + arm + 'Y'] = pose['shoulder' + arm + 'Y'] + ((target.y - canvas.top) / scale - shoulder.y) / actor.scale;
    const wrist = scene.inspect(pose).joints['wrist' + arm];
    scene.states['swat-contact'] = pose;
    let aim = target, offsetX = 0, offsetY = 0;
    const track = ({detail}) => {
      if (detail.action !== 'swat') return;
      if (detail.segment < 2 && pointer && Math.hypot(pointer.x - target.x, pointer.y - target.y) < canvas.width * .35) aim = pointer;
      const weight = detail.segment === 0 ? detail.easedSegmentProgress : detail.segment === 1 ? 1 : 1 - detail.easedSegmentProgress;
      const bounds = player.canvas.getBoundingClientRect();
      offsetX = weight * (aim.x - (bounds.left - offsetX + wrist.x * bounds.width / 240));
      offsetY = weight * (aim.y - (bounds.top - offsetY + wrist.y * bounds.height / 240));
      p.button.style.translate = offsetX + 'px ' + offsetY + 'px';
    };
    p.host.addEventListener('rigframe', track);
    p.button.dataset.swatting = arm;
    try { await player.playAction('swat'); }
    finally {
      p.host.removeEventListener('rigframe', track);
      p.button.style.removeProperty('translate');
      delete p.button.dataset.swatting;
      scene.states['swat-contact'] = original;
    }
  }

  function followPointer() {
    lookTimer = 0;
    if (!pointer || document.hidden || !motionEnabled()) return;
    let nearest = null, nearestDistance = Infinity;
    for (const p of pets.values()) {
      if (!['section', 'ledge', 'standing', 'special'].includes(p.stage) || p.button.hidden ||
          !p.player || p.player.inactive || p.player.animating || p.walking || encounter?.includes(p)) continue;
      const rect = p.button.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top >= innerHeight) continue;
      const upright = p.stage === 'standing' || p.stage === 'special';
      const dx = pointer.x - (rect.left + rect.width / 2);
      const dy = pointer.y - (rect.top + rect.height * (upright ? .24 : .5));
      const next = gazeDirection(dx, dy, upright ? 0 : p.geometry.angle);
      const current = p.player.sample();
      const eye = current.psychic > .5 ? 'psychicGaze' : 'gaze';
      const distanceSquared = dx * dx + dy * dy;
      if (p.stage === 'standing' && dx * dx < rect.width ** 2 && dy < -8 && dy > -rect.height &&
          distanceSquared < nearestDistance && performance.now() >= nextPounce && !p.pointerAbove) {
        nearest = { p, dx };
        nearestDistance = distanceSquared;
      }
      p.pointerAbove = Math.abs(dx) < rect.width && dy < -8 && dy > -rect.height;
      if (Math.abs(next.x - current[eye+'X']) >= .05 || Math.abs(next.y - current[eye+'Y']) >= .05)
        p.player.setGaze(next.x, next.y, { duration: 0 });
    }
    if (nearest) {
      const { p, dx } = nearest;
      nextPounce = performance.now() + 3500;
      if (p.id === 'pipsqueak') faceNeighbour(p, null, idlePose[p.id], 540).then(result => {
        if (result.status === 'completed' && p.stage === 'standing') p.player.setPose('idle', { duration: 700 });
      });
      else void swat(p, dx < 0 ? 'Left' : 'Right', pointer);
    }
  }
  document.addEventListener('pointerout', event => {
    if (!event.relatedTarget) {
      pointer = null;
      for (const p of pets.values()) p.pointerAbove = false;
    }
  });
  document.addEventListener('pointermove', event => {
    if (event.buttons || (event.pointerType !== 'mouse' && event.pointerType !== 'pen')) return;
    if (!motionEnabled()) return;
    pointer = { x: event.clientX, y: event.clientY };
    if (!lookTimer) lookTimer = window.setTimeout(followPointer, 80);
    for (const p of pets.values()) {
      if (p.stage !== 'section' || p.timer || p.button.matches(':focus-visible')) continue;
      const r = p.button.getBoundingClientRect();
      if (Math.hypot(event.clientX-r.x-r.width/2, event.clientY-r.y-r.height/2) > Math.max(r.width,r.height)/2 + 36) continue;
      p.timer = window.setTimeout(async () => {
        p.timer = 0;
        if (p.stage !== 'section' || p.button.matches(':focus-visible')) return;
        stage(p, 'hiding', 'Catch');
        if ((await p.player.playAction('retract', { duration: 360 })).status === 'completed' && p.stage === 'hiding') section(p, true);
      }, 300);
    }
  }, { passive: true });
  document.addEventListener('visibilitychange', scheduleIdle);
  motionChanges.addEventListener('change', () => { sync(); scheduleIdle(); });
  return { layout(updated) { contours = updated; sync(); } };
}
