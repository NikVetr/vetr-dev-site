// Three neighbours share the directory contours and the same ledge at the foot of the viewport.
import { motionChanges, motionEnabled } from '../shared/motion.js';
import { loadRig } from '../shared/tutorial/rig.js';
import { behindPanel, measurePeek } from '../shared/tutorial/peek.js';

const cast = { academic: 'monte', art: 'carlo', everyday: 'pipsqueak' };
const powers = { monte: 'psychic', carlo: 'avatar', pipsqueak: 'powerup' };
const opposite = { top: 'bottom', right: 'left', bottom: 'top', left: 'right' };

function occupied(x, y, bounds) {
  return bounds.some(r => x > r.left - 53 && x < r.right + 53 && y > r.top - 53 && y < r.bottom + 53);
}

// Sample straight stretches only. Prefer a visible perch, then weight the far side
// more heavily. Also keep the resting head clear of the category's printed label.
function pickPerch(segments, origin, blocked, previous) {
  let candidates = [];
  for (const [index, s] of segments.entries()) {
    const length = Math.hypot(s.endX - s.x, s.endY - s.y);
    const count = Math.floor(length / 86);
    for (let i = 0; i < count; i++) {
      const t = (i + .5 + (Math.random() - .5) * .35 * (1 - 1/count)) / count;
      const x = s.x + (s.endX - s.x) * t, y = s.y + (s.endY - s.y) * t;
      const cx = origin.left + x, cy = origin.top + y;
      if (occupied(cx, cy, blocked)) continue;
      if ((s.edge === 'left' && cx < 30) || (s.edge === 'right' && cx > innerWidth - 30)) continue;
      candidates.push({ index, edge: s.edge, t, x, y, visible: cy > 70 && cy < innerHeight - 42 });
    }
  }
  if (candidates.some(c => c.index !== previous?.index)) candidates = candidates.filter(c => c.index !== previous?.index);
  if (candidates.some(c => c.visible)) candidates = candidates.filter(c => c.visible);
  const preferred = candidates.filter(c => c.edge === opposite[previous?.edge]);
  if (preferred.length && Math.random() < .7) candidates = preferred;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function landingCritters(frame) {
  const field = document.createElement('div'), floor = document.createElement('div');
  field.className = 'critter-field';
  floor.className = 'critter-floor';
  frame.append(field);
  document.body.append(floor);
  let contours = new Map();
  const pets = new Map();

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
    button.onclick = () => activate(pet);
    return pet;
  }

  function stage(pet, value, label) {
    pet.stage = pet.button.dataset.stage = value;
    pet.button.setAttribute('aria-label', label + ' ' + pet.name);
  }

  function mount(pet, edge, size, onFloor) {
    pet.player?.destroy();
    const key = edge + size;
    if (!pet.scenes.has(key)) {
      const scene = behindPanel(pet.rig.GuideBarrier.createDefinition(pet.id, edge));
      const geometry = measurePeek(scene, size);
      if (onFloor) {
        const native = pet.rig.GuideRigDefinitions[pet.id];
        const gestures = pet.rig.GuideBehaviors.createDefinition(pet.id);
        scene.states = { ...scene.states };
        for (const pose of [powers[pet.id], 'wave', 'celebrate', 'curious', 'point-left-held', 'point-right-held']) {
          const body = native.states[pose] || gestures.states[pose];
          const state = { ...scene.states.idle, armSpace: 0 };
          for (const channel of Object.keys(native.states.idle)) state[channel] = body[channel];
          scene.states[pose] = state;
        }
      }
      pet.scenes.set(key, { scene, geometry });
    }
    const { scene, geometry } = pet.scenes.get(key);
    pet.geometry = geometry;
    pet.button.dataset.edge = edge;
    pet.player = new pet.rig.GuideRig.Player(pet.host, { character: scene, pose: 'hidden', size, motion: 'full' });
    hitBox(pet, geometry.out);
    pet.button.hidden = false;
  }

  // Only the exposed pixels' bounding box is interactive. The scene still paints its paws on the rim.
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
    let perch = old;
    const segment = segments[old?.index];
    const blocked = Array.from(frame.querySelectorAll('.cluster-label'), el => el.getBoundingClientRect());
    for (const other of pets.values()) {
      if (other !== pet && other.perch && !other.button.hidden && other.button.parentElement === field)
        blocked.push(other.button.getBoundingClientRect());
    }
    if (!move && segment && segment.edge === old.edge) {
      perch = { ...old, x: segment.x + (segment.endX-segment.x)*old.t, y: segment.y + (segment.endY-segment.y)*old.t };
      const endClearance = Math.hypot(segment.x-segment.endX, segment.y-segment.endY) * Math.min(old.t, 1-old.t);
      if (endClearance < 36 || occupied(perch.x + origin.left, perch.y + origin.top, blocked)) perch = null;
    } else perch = null;
    if (!perch) perch = pickPerch(segments, origin, blocked, old);
    if (!perch) {
      pet.button.hidden = true;
      pet.perch = null;
      stage(pet, 'loading', 'Catch');
      return;
    }
    pet.perch = perch;
    if (!old || old.edge !== perch.edge || move) {
      mount(pet, perch.edge, 136, false);
      stage(pet, 'section', 'Catch');
      pet.player.playAction('peek', { duration: 520 });
    }
    const { panel, out } = pet.geometry, edge = perch.edge;
    const vertical = edge === 'left' || edge === 'right';
    const layer = field.getBoundingClientRect();
    const x = vertical ? panel[edge] : (out.left + out.right)/2;
    const y = vertical ? (out.top + out.bottom)/2 : panel[edge];
    pet.button.style.left = (origin.left - layer.left + perch.x - x + out.left) + 'px';
    pet.button.style.top = (origin.top - layer.top + perch.y - y + out.top) + 'px';
  }

  function floorLayout() {
    const wide = Array.from(pets.values()).some(p => p.id !== 'pipsqueak' && p.stage === 'special');
    for (const p of pets.values()) {
      if (p.button.parentElement !== floor || p.stage === 'caught') continue;
      // The photo has Monte on the left. Give the cats adjacent places with room for Carlo's orbit.
      const centre = p.id === 'pipsqueak' ? '78%' : 'max(54px, 14%)';
      const offset = p.id === 'carlo' ? (wide ? 98 : 76) : p.id === 'monte' && wide ? -10 : 0;
      p.button.style.left = 'calc(' + centre + ' + ' + (offset + p.out.left - p.geometry.size/2) + 'px)';
      p.button.style.bottom = (p.geometry.panel.top - p.out.bottom) + 'px';
    }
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
    if (p.stage === 'section') {
      stage(p, 'caught', 'Caught');
      // Finish the retreat even if the visitor scrolls the section away just after catching it.
      const rect = p.button.getBoundingClientRect();
      const focused = document.activeElement === p.button;
      floor.append(p.button);
      p.button.style.left = rect.left + 'px';
      p.button.style.top = rect.top + 'px';
      if (focused) p.button.focus({ preventScroll: true });
      const result = await p.player.playAction('retract', { duration: 220 });
      if (result.status !== 'completed') return;
      p.button.style.top = '';
      stage(p, 'arriving', 'Arriving');
      mount(p, 'top', 202, true);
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
    } else return;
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
    if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
    for (const p of pets.values()) {
      if (p.stage !== 'section' || p.timer || p.button.matches(':focus-visible')) continue;
      const r = p.button.getBoundingClientRect();
      if (Math.hypot(event.clientX-r.x-r.width/2, event.clientY-r.y-r.height/2) > Math.max(r.width,r.height)/2 + 36) continue;
      p.timer = window.setTimeout(async () => {
        p.timer = 0;
        if (p.stage !== 'section' || p.button.matches(':focus-visible')) return;
        stage(p, 'hiding', 'Hiding');
        if ((await p.player.playAction('retract', { duration: 310 })).status === 'completed') section(p, true);
      }, 145);
    }
  }, { passive: true });
  motionChanges.addEventListener('change', sync);
  return { layout(updated) { contours = updated; sync(); } };
}
