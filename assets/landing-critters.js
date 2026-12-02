// Three neighbours share the directory contours and the same ledge at the foot of the viewport.
import { motionChanges, motionEnabled } from '../shared/motion.js';
import { loadRig } from '../shared/tutorial/rig.js';
import { behindPanel, measurePeek, peekSceneSize } from '../shared/tutorial/peek.js';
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

export function landingCritters(frame) {
  const field = document.createElement('div');
  const footer = document.querySelector('.footer-art');
  const floor = footer?.querySelector('.critter-floor'), end = footer?.querySelector('.footer-end');
  if (!(footer instanceof HTMLElement) || !(floor instanceof HTMLElement) || !end) throw new Error('Missing landing footer');
  field.className = 'critter-field';
  frame.append(field);
  let contours = new Map();
  const pets = new Map();
  let idleTimer = 0, lastLead = null;
  footer.toggleAttribute('data-away', true);
  new IntersectionObserver(([entry]) => {
    const atEnd = entry.intersectionRatio >= 1;
    footer.toggleAttribute('data-away', !atEnd);
    floor.inert = !atEnd;
    for (const pet of pets.values()) {
      if (pet.button.parentElement !== floor) continue;
      if (atEnd) pet.player.resume(); else pet.player.pause();
    }
    scheduleIdle();
  }, { threshold: 1, rootMargin: '0px 0px 1px 0px' }).observe(end);
  // Tab can reach the Donate link from the directory just as End can reach the banner.
  footer.addEventListener('focusin', event => {
    if (event.target instanceof HTMLAnchorElement && floor.inert) window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
  });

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
      timer: 0, out: null, geometry: null, scenes: new Map(), name: id[0].toUpperCase() + id.slice(1) };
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
    button.onclick = () => activate(pet);
    return pet;
  }

  function stage(pet, value, label) {
    pet.stage = pet.button.dataset.stage = value;
    pet.button.setAttribute('aria-label', label + ' ' + pet.name);
  }

  function sceneFor(pet, edge) {
    if (!pet.scenes.has(edge)) {
      const top = pet.rig.GuideBarrier.createDefinition(pet.id, 'top');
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
        const native = pet.rig.GuideRigDefinitions[pet.id];
        const gestures = pet.rig.GuideBehaviors.createDefinition(pet.id);
        scene.states = { ...scene.states };
        const poses = [powers[pet.id], idlePose[pet.id], 'wave', 'celebrate', 'curious', 'point-left-held', 'point-right-held'];
        for (const pose of poses) {
          const body = native.states[pose] || gestures.states[pose];
          const state = { ...scene.states.idle, armSpace: 0 };
          for (const channel of Object.keys(native.states.idle)) state[channel] = body[channel];
          scene.states[pose] = state;
        }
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
    const footerBounds = floor.getBoundingClientRect();
    const left = Math.max(layer.left, footerBounds.left) + 6, right = Math.min(layer.right, footerBounds.right) - 6;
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
    const wide = Array.from(pets.values()).some(p => p.id !== 'pipsqueak' && p.stage === 'special');
    for (const p of pets.values()) {
      if (p.button.parentElement !== floor || p.stage === 'caught') continue;
      // The photo has Monte on the left. Give the cats adjacent places with room for Carlo's orbit.
      const centre = p.id === 'pipsqueak' ? '78%' : 'max(54px, 14%)';
      const offset = p.id === 'carlo' ? (wide ? 98 : 76) : p.id === 'monte' && wide ? -10 : 0;
      const half = p.geometry.size / 2, art = sceneFor(p, 'top').floorArt;
      const safeCentre = `clamp(${half - art.left + 6}px, calc(${centre} + ${offset}px), calc(100% - ${art.right - half + 6}px))`;
      p.button.style.left = `calc(${safeCentre} + ${p.out.left - half}px)`;
      p.button.style.bottom = (p.geometry.panel.top - p.out.bottom) + 'px';
    }
  }

  function settledPets() {
    return [...pets.values()].filter(p => ['ledge', 'standing', 'special'].includes(p.stage));
  }

  // One shared timer leaves the group still between encounters, however many guides are here.
  function scheduleIdle() {
    clearTimeout(idleTimer);
    if (floor.hasAttribute('inert') || document.hidden || !motionEnabled() || !settledPets().length) return;
    idleTimer = window.setTimeout(() => {
      if (document.hidden || floor.hasAttribute('inert') || !motionEnabled()) return;
      const ready = settledPets().filter(p => !p.player.animating && !p.player.inactive);
      const others = ready.filter(p => p.id !== lastLead);
      const pool = others.length ? others : ready;
      const lead = pool[Math.floor(Math.random() * pool.length)];
      if (lead) {
        lastLead = lead.id;
        const companions = ready.filter(p => p !== lead);
        const companion = Math.random() < .5 ? companions[Math.floor(Math.random() * companions.length)] : null;
        void idleGesture(lead, companion, false);
        if (companion) void idleGesture(companion, lead, true);
      }
      scheduleIdle();
    }, 35000 + Math.random() * 30000);
  }

  async function idleGesture(p, neighbour, replying) {
    const player = p.player, stance = p.stage;
    const home = stance === 'ledge' ? 'peek' : stance === 'special' ? powers[p.id] : 'idle';
    const direction = neighbour ? Math.sign(neighbour.button.offsetLeft - p.button.offsetLeft) : Math.random() < .5 ? -1 : 1;
    const pose = neighbour ? (replying ? 'curious' : 'wave') : idlePose[p.id];
    const states = player.character.states;
    const body = { ...states[stance === 'standing' ? pose : home] };
    // On the rim, keep both paws planted. Only borrow the expression from the standing pose.
    if (stance === 'ledge') {
      for (const channel of ['eyeOpen', 'eyeSmile', 'eyeLeftOpen', 'eyeRightOpen', 'earFlat', 'headY', 'headTilt']) {
        if (channel in body) body[channel] += states[pose][channel] - states.idle[channel];
      }
    }
    body.yaw = direction * .45;
    body[stance === 'special' && p.id === 'monte' ? 'psychicGazeX' : 'gazeX'] = direction * .85;
    const result = await player.setParameters(body, { duration: replying ? 840 : 540 });
    if (result.status === 'completed' && p.stage === stance) await player.setPose(home, { duration: 700 });
  }

  function react(source) {
    for (const p of pets.values()) {
      if (p === source || !['standing','ledge','special'].includes(p.stage)) continue;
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
      if (floor.hasAttribute('inert')) p.player.pause();
      floorLayout();
      if ((await p.player.playAction('peek', { duration: 610 })).status !== 'completed') return;
      stage(p, 'ledge', 'Help up');
    } else if (p.stage === 'ledge') {
      stage(p, 'climbing', 'Climbing');
      if ((await p.player.playAction('emerge', { duration: 1050 })).status !== 'completed') return;
      const size = p.geometry.size;
      hitBox(p, { left: size*.31, right: size*.69, top: size*.09, bottom: p.geometry.panel.top });
      stage(p, 'standing', 'Power up');
    } else if (p.stage === 'standing' || p.stage === 'special') {
      const special = p.stage === 'standing';
      stage(p, special ? 'special' : 'standing', special ? 'Calm' : 'Power up');
      p.player.setPose(special ? powers[p.id] : 'idle', { duration: 590 });
    } else { scheduleIdle(); return; }
    scheduleIdle();
    floorLayout();
    react(p);
    if (p.stage === 'standing') {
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
  document.addEventListener('pointermove', event => {
    if (event.buttons || (event.pointerType !== 'mouse' && event.pointerType !== 'pen')) return;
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
