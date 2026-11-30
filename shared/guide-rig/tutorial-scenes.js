/* Optional tutorial-card interactions, using each native character's artwork. */
(function (global) {
  'use strict';
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = t => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
  const SIDES = ['Left', 'Right'];
  const cache = new WeakMap();

  function createDefinition(character) {
    const native = typeof character === 'string' ? global.GuideRigDefinitions?.[character] : character;
    if (!native?.states?.idle || typeof native.draw !== 'function') throw new TypeError('A native character is required.');
    if (cache.has(native)) return cache.get(native);
    const base = native.states.idle, scale = .55 * (native.presentationScale || 1);
    const floor = 224, cardStart = 144, travel = 26, contactY = 180;
    const actorY = floor - (228 - 130) * scale;
    const upper = Math.hypot(base.elbowRightX - base.shoulderRightX, base.elbowRightY - base.shoulderRightY);
    const lower = Math.hypot(base.wristRightX - base.elbowRightX, base.wristRightY - base.elbowRightY);
    const wristX = base.shoulderRightX + .82 * (upper + lower);
    const actorX = cardStart - (wristX - 120) * scale;
    const keys = Object.keys(base), states = {}, labels = {};
    const extra = { cardOffset: 0, bodyOffset: 0, bodyBob: 0, cardGrip: 0, tutorialPhase: 0 };

    // The supporting paw stays on the card's edge. Its elbow remains on the
    // outside of the chest, following one fixed, shallow pointing branch.
    function solveRight(s, x, y) {
      const sx = s.shoulderRightX, sy = s.shoulderRightY;
      const dx = x - sx, dy = y - sy, distance = Math.hypot(dx, dy);
      const reach = clamp(distance, Math.abs(upper - lower) + .001, upper + lower - .001);
      const ux = dx / Math.max(.001, distance), uy = dy / Math.max(.001, distance);
      const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
      const height = Math.sqrt(Math.max(0, upper * upper - along * along));
      s.elbowRightX = sx + along * ux - height * uy;
      s.elbowRightY = sy + along * uy + height * ux;
      s.wristRightX = sx + reach * ux; s.wristRightY = sy + reach * uy;
      // Keep the palm on the vertical card face while the elbow takes up or
      // releases pressure. Free paws keep their small native wrist offsets.
      s.pawRightAngle = -Math.atan2(s.wristRightY - s.elbowRightY, s.wristRightX - s.elbowRightX) * 180 / Math.PI;
    }
    function make(id, label, scene = {}, body = {}) {
      const s = { ...base, ...extra, ...Object.fromEntries(Object.entries(body).filter(([k]) => k in base)), ...scene };
      if (s.cardGrip === 1) {
        solveRight(s, wristX - s.bodyOffset / scale, 130 + (contactY - actorY - s.bodyBob) / scale - s.lift);
        s.padRight = body.padRight ?? .45;
      }
      states[id] = s; labels[id] = label; return s;
    }
    const attentive = { yaw: .35, gazeX: .45, gazeY: .1 };
    const pushing = { ...attentive, headX: 4, headTilt: 2.5, gazeX: .65, gazeY: .04, padRight: .25 };
    const pulling = { ...attentive, headX: -4, headTilt: -2.5, gazeX: .15, gazeY: .1, padRight: .75 };
    const freeArm = { elbowLeftX: base.shoulderLeftX - 8, elbowLeftY: base.shoulderLeftY + 33,
      wristLeftX: base.shoulderLeftX - 5, wristLeftY: base.wristLeftY - 20, pawLeftAngle: -4 };
    function feet(offset) {
      // The same anchored footfalls work forward and backward. A short
      // double-support interval surrounds each exchange; the moving foot
      // travels only after it has begun to lift.
      const phase = clamp(offset / travel, 0, 1) * 3;
      const step = Math.min(2, Math.floor(phase)), fraction = phase - step;
      const u = clamp((fraction - .08) / .84), flight = Math.sin(Math.PI * u) ** 2;
      const moving = step === 1 ? 'Right' : 'Left';
      const start = step === 0 ? 0 : step === 1 ? 0 : travel * 2 / 3;
      const finish = step === 0 ? travel * 2 / 3 : travel;
      const offsets = { Left: step === 0 ? 0 : travel * 2 / 3, Right: step < 2 ? 0 : travel };
      offsets[moving] = mix(start, finish, smooth(u));
      return Object.fromEntries(SIDES.map(side => [side, { offset: offsets[side], lift: side === moving ? 4 * flight : 0 }]));
    }
    make('idle', 'Ready beside the card');
    make('push-reach', 'Reaching toward the card', { tutorialPhase: 1 }, { ...attentive,
      elbowRightX: base.shoulderRightX + 22, elbowRightY: base.shoulderRightY + 25,
      wristRightX: wristX - 12, wristRightY: 130 + (contactY - actorY) / scale + 5, padRight: .25 });
    make('push-touch', 'Paw on the card', { cardGrip: 1, tutorialPhase: 2 }, attentive);
    make('push-brace', 'Leaning into the card', { bodyOffset: 4, bodyBob: .9, cardGrip: 1, tutorialPhase: 2 }, { ...pushing, ...freeArm });
    make('push-step-one', 'Driving the card forward', { cardOffset: travel / 3, bodyOffset: 4, bodyBob: .9, cardGrip: 1, tutorialPhase: 3 }, { ...pushing, ...freeArm });
    make('push-step-two', 'Transferring weight forward', { cardOffset: travel * 2 / 3, bodyOffset: 2.5, bodyBob: .5, cardGrip: 1, tutorialPhase: 3 }, { ...pushing, ...freeArm });
    make('push-step-three', 'Easing the card to a stop', { cardOffset: travel, bodyOffset: 1, bodyBob: .3, cardGrip: 1, tutorialPhase: 3 }, { ...attentive, ...freeArm });
    make('push-arrive', 'The card is in place', { cardOffset: travel, cardGrip: 1, tutorialPhase: 4 }, attentive);
    make('push-release', 'Letting go of the card', { cardOffset: travel, tutorialPhase: 4 }, { ...attentive,
      elbowRightX: base.shoulderRightX + 20, elbowRightY: base.shoulderRightY + 30,
      wristRightX: base.shoulderRightX + 30, wristRightY: base.wristRightY - 8, pawRightAngle: 0 });
    make('pushed', 'Ready to pull the card back', { cardOffset: travel });
    make('pull-reach', 'Reaching for the card edge', { cardOffset: travel, tutorialPhase: 1 }, { ...states['push-reach'] });
    // The free reach inherits only native channels; scene channels above stay
    // tied to the card's current position.
    make('pull-touch', 'Gripping the card edge', { cardOffset: travel, cardGrip: 1, tutorialPhase: 2 }, attentive);
    make('pull-brace', 'Bracing to step back', { cardOffset: travel, bodyOffset: -4, bodyBob: .6, cardGrip: 1, tutorialPhase: 2 }, { ...pulling, ...freeArm });
    make('pull-step-one', 'Stepping back with the card', { cardOffset: travel * 2 / 3, bodyOffset: -4, bodyBob: .6, cardGrip: 1, tutorialPhase: 5 }, { ...pulling, ...freeArm });
    make('pull-step-two', 'Drawing the card closer', { cardOffset: travel / 3, bodyOffset: -2.5, bodyBob: .4, cardGrip: 1, tutorialPhase: 5 }, { ...pulling, ...freeArm });
    make('pull-step-three', 'Easing the card to a stop', { cardOffset: 0, bodyOffset: -1, bodyBob: .2, cardGrip: 1, tutorialPhase: 5 }, { ...attentive, ...freeArm });
    make('pull-arrive', 'The card is back', { cardGrip: 1, tutorialPhase: 4 }, attentive);
    make('pull-release', 'Letting go of the card', { tutorialPhase: 4 }, { ...states['push-release'] });
    const action = (label, duration, entries) => ({ label, duration, keyframes: entries.map(([at, pose, easing]) => ({ at, pose, ...(easing ? { easing } : {}) })) });
    const push = [[0, 'idle'], [.12, 'push-reach'], [.21, 'push-touch'], [.29, 'push-brace'], [.46, 'push-step-one', [0, 1.2]], [.63, 'push-step-two', [1.2, 1.2]], [.80, 'push-step-three', [1.2, 0]], [.86, 'push-arrive'], [.94, 'push-release'], [1, 'pushed']];
    const pull = [[0, 'pushed'], [.12, 'pull-reach'], [.21, 'pull-touch'], [.29, 'pull-brace'], [.46, 'pull-step-one', [0, 1.2]], [.63, 'pull-step-two', [1.2, 1.2]], [.80, 'pull-step-three', [1.2, 0]], [.86, 'pull-arrive'], [.94, 'pull-release'], [1, 'idle']];
    const actions = { push: action('Push the card', 3600, push), pull: action('Pull the card back', 3600, pull) };
    actions.cycle = action('Push, hold, and pull back', 8000, [
      ...push.map(([at, pose, easing]) => [at * .45, pose, easing]), [.55, 'pushed'], ...pull.slice(1).map(([at, pose, easing]) => [.55 + at * .45, pose, easing])
    ]);
    function resolve(state) {
      const s = Object.fromEntries(keys.map(k => [k, state[k]]));
      const actor = { x: actorX + state.cardOffset + state.bodyOffset, y: actorY + state.bodyBob, scale };
      const target = { x: cardStart + state.cardOffset, y: contactY };
      if (state.cardGrip > .999999) solveRight(s, 120 + (target.x - actor.x) / scale, 130 + (target.y - actor.y) / scale - s.lift);
      const steps = feet(state.cardOffset), contacts = {};
      for (const side of SIDES) {
        const step = steps[side],x = actorX + (base['foot' + side + 'X'] - 120) * scale + step.offset;
        const y = actorY + (base['foot' + side + 'Y'] - 130) * scale - step.lift;
        s['foot' + side + 'X'] = 120 + (x - actor.x) / scale;
        s['foot' + side + 'Y'] = 130 + (y - actor.y) / scale - s.lift;
        s['foot' + side + 'Angle'] = (side === 'Left' ? -1 : 1) * step.lift * 2;
        if ('knee' + side + 'X' in base) {
          s['knee' + side + 'X'] = (s['hip' + side + 'X'] + s['foot' + side + 'X']) / 2;
          s['knee' + side + 'Y'] = base['knee' + side + 'Y'] - step.lift * .5 / scale - state.bodyBob * .5 / scale;
        }
        contacts[side] = { x, y, lift: step.lift, planted: step.lift < 1e-6 };
      }
      const paw = { x: actor.x + (s.wristRightX - 120) * scale, y: actor.y + (s.wristRightY + s.lift - 130) * scale };
      return { nativePose: s, actor, target, paw, contactError: Math.hypot(paw.x - target.x, paw.y - target.y), grip: state.cardGrip,
        feet: contacts, panel: { x: cardStart + state.cardOffset, y: 96, width: 66, height: floor - 96 }, floor };
    }
    function draw(ctx, state, images) {
      const p = resolve(state), card = p.panel;
      ctx.save();
      ctx.strokeStyle = '#d9e3d9'; ctx.lineWidth = .65; ctx.beginPath(); ctx.moveTo(10, floor); ctx.lineTo(236, floor); ctx.stroke();
      const fill = ctx.createLinearGradient(card.x, card.y, card.x + card.width, card.y + card.height);
      fill.addColorStop(0, '#e5eee6'); fill.addColorStop(1, '#bed3c5');
      ctx.beginPath(); ctx.roundRect(card.x, card.y, card.width, card.height, 3); ctx.fillStyle = fill; ctx.fill();
      ctx.strokeStyle = '#8fae9b'; ctx.lineWidth = .8; ctx.stroke();
      ctx.fillStyle = '#779986'; ctx.fillRect(card.x + 10, card.y + 14, 35, 3);
      ctx.fillStyle = '#a0baaa'; for (const [y, w] of [[26, 44], [33, 37], [40, 41]]) ctx.fillRect(card.x + 10, card.y + y, w, 2);
      ctx.fillStyle = '#729981'; ctx.beginPath(); ctx.roundRect(card.x + 12, card.y + 78, 42, 17, 4); ctx.fill();
      ctx.strokeStyle = '#f5faf5'; ctx.lineWidth = 1.5; ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(card.x + 27, card.y + 86.5); ctx.lineTo(card.x + 39, card.y + 86.5); ctx.moveTo(card.x + 35, card.y + 82.5); ctx.lineTo(card.x + 39, card.y + 86.5); ctx.lineTo(card.x + 35, card.y + 90.5); ctx.stroke();
      ctx.fillStyle = '#f5faf5'; ctx.beginPath(); ctx.roundRect(card.x + 1.4, contactY - 9, 2.6, 18, 1.3); ctx.fill();
      ctx.translate(p.actor.x, p.actor.y); ctx.scale(scale, scale); ctx.translate(-120, -130);
      native.draw(ctx, p.nativePose, images); ctx.restore();
    }
    const phases = ['Ready', 'Reaching for the card', 'Paw on the edge', 'Pushing the card', 'Settling', 'Pulling the card back'];
    const def = { id: native.id + '-tutorial-card', name: native.name, size: 240, states, labels, order: Object.keys(states),
      actions, chains: native.chains, assets: native.assets, draw, inspect: resolve,
      phase: state => {
        if (state.cardGrip > .999999 && state.cardOffset > 1e-6 && state.cardOffset < travel - 1e-6) {
          return phases[state.bodyOffset < 0 ? 5 : 3];
        }
        return phases[Math.round(clamp(state.tutorialPhase, 0, 5))];
      } };
    cache.set(native, def); return def;
  }
  global.GuideTutorial = Object.freeze({ createDefinition, version: '1.1.0' });
})(typeof window !== 'undefined' ? window : globalThis);
