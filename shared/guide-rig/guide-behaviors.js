/* Optional tutorial gestures. Native artwork and the shared player stay unchanged. */
(function (global) {
  'use strict';
  const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = t => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
  const RAD = Math.PI / 180;
  const SIDES = ['Left', 'Right'];
  const directions = ['left', 'up-left', 'up', 'up-right', 'right', 'down-right', 'down', 'down-left'];
  const actionGroups = [
    { label: 'Guide attention', actions: directions.map(d => 'point-' + d) },
    { label: 'Encourage and help', actions: ['acknowledge', 'wait', 'hint', 'working', 'correct'] },
    { label: 'Make room', actions: ['present-left', 'present-right', 'step-aside-left', 'step-aside-right'] },
    { label: 'Demonstrate', actions: ['tap', 'press', 'drag', 'scroll', 'switch-overhead'] },
    { label: 'Settle and reveal', actions: ['perch', 'reveal'] },
    { label: 'Meet and hand over', actions: ['greet', 'handoff-left', 'handoff-right', 'farewell', 'reset'] }
  ];
  const actionOrder = actionGroups.flatMap(group => group.actions);
  const cache = new WeakMap();

  function createDefinition(character) {
    const native = typeof character === 'string' ? global.GuideRigDefinitions?.[character] : character;
    if (!native?.states?.idle || typeof native.draw !== 'function') throw new TypeError('A native character is required.');
    if (cache.has(native)) return cache.get(native);
    const base = native.states.idle, nativeKeys = Object.keys(base);
    const scale = .76 * (native.presentationScale || 1), ground = 218;
    const perchRim = 202, perchSpan = 36, dragStartX = 172, dragTravel = 20, tipStartY = 144, tipTravel = 36;
    const overhead = {
      pipsqueak: { top: 15, rise: 16, shrug: 12, extension: .30, ear: 0, headY: 10 },
      monte: { top: 22, rise: 20, shrug: 12, extension: .65, ear: .26, headY: 0 },
      carlo: { top: 14, rise: 24, shrug: 16, extension: .75, ear: .28, headY: 5 }
    }[native.id] || { top: 20, rise: 20, shrug: 12, extension: .65, ear: .25, headY: 0 };
    const neutralTop = ground + (overhead.top - 228) * scale;
    const switchPivot = { x: 176, y: neutralTop - 1 }, switchRadius = 14;
    const states = {}, labels = {}, actions = {};
    const extra = {
      actorX: 0, actorY: 0, actorOpacity: 1, walkProgress: 0, walkDirection: 0,
      ledge: 0, ledgeGrip: 0, ledgeCurl: 0, tip: 0, tipOpen: 0, tipGrip: 0,
      demo: 0, demoPress: 0, drag: 0, dragProgress: 0, dragGrip: 0,
      scroll: 0, scrollProgress: 0, scrollGrip: 0,
      switch: 0, switchValue: 0, switchGrip: 0, overheadStretch: 0, overheadStand: 0
    };
    const limbs = Object.fromEntries(SIDES.map(side => [side, {
      upper: Math.hypot(base['elbow' + side + 'X'] - base['shoulder' + side + 'X'], base['elbow' + side + 'Y'] - base['shoulder' + side + 'Y']),
      lower: Math.hypot(base['wrist' + side + 'X'] - base['elbow' + side + 'X'], base['wrist' + side + 'Y'] - base['elbow' + side + 'Y'])
    }]));
    const nativeOnly = body => Object.fromEntries(Object.entries(body).filter(([key]) => key in base));
    function make(id, label, body = {}, scene = {}) {
      const s = { ...base, ...extra, ...nativeOnly(body), ...scene };
      states[id] = s; labels[id] = label; return s;
    }
    function copy(id, label, source, body = {}, scene = {}) {
      const s = { ...source, ...nativeOnly(body), ...scene };
      states[id] = s; labels[id] = label; return s;
    }
    function eyes(open, smile = 0) {
      return nativeOnly({ eyeOpen: open, eyeLeftOpen: open, eyeRightOpen: open, eyeSmile: smile });
    }
    function attentive(x = 0, y = 0) {
      return nativeOnly({ gazeX: x, gazeY: y, yaw: x * .38, headTilt: x * -2, headY: -Math.abs(y) });
    }
    // Links keep their native lengths unless the overhead-switch action
    // explicitly authors a bounded stretch. The elbow stays outside the
    // chest; left gestures use the left limb, never a mirrored drawing.
    function solveArm(body, side, x, y, branch, lengthScale = 1) {
      const sign = side === 'Left' ? -1 : 1, sx = body['shoulder' + side + 'X'], sy = body['shoulder' + side + 'Y'];
      const upper = limbs[side].upper * lengthScale, lower = limbs[side].lower * lengthScale;
      const dx = sign * (x - sx), dy = y - sy;
      const distance = Math.hypot(dx, dy);
      const reach = clamp(distance, Math.sqrt(upper * upper + lower * lower - 2 * upper * lower * Math.cos(58 * RAD)), upper + lower - .05);
      const ux = dx / Math.max(.001, distance), uy = dy / Math.max(.001, distance);
      const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
      const height = Math.sqrt(Math.max(0, upper * upper - along * along));
      const elbowBranch = branch ?? (dy > 4 ? -1 : 1);
      body['elbow' + side + 'X'] = sx + sign * (along * ux - elbowBranch * height * uy);
      body['elbow' + side + 'Y'] = sy + along * uy + elbowBranch * height * ux;
      body['wrist' + side + 'X'] = sx + sign * reach * ux;
      body['wrist' + side + 'Y'] = sy + reach * uy;
      return body;
    }
    function reach(side, angle, amount = .94, additions = {}) {
      const s = { ...base, ...nativeOnly(additions) }, sign = side === 'Left' ? -1 : 1;
      const length = (limbs[side].upper + limbs[side].lower) * amount;
      solveArm(s, side, s['shoulder' + side + 'X'] + sign * Math.cos(angle * RAD) * length,
        s['shoulder' + side + 'Y'] + Math.sin(angle * RAD) * length);
      s['pad' + side] = .08;
      s['paw' + side + 'Angle'] = 0;
      return s;
    }
    function toNative(x, y, actorX = 0, actorY = 0) {
      return { x: 120 + (x - 120 - actorX) / scale, y: 228 + (y - ground - actorY) / scale };
    }
    function atScene(x, y, additions = {}, side = 'Right', branch = 1) {
      const s = { ...base, ...nativeOnly(additions) }, p = toNative(x, y);
      solveArm(s, side, p.x, p.y - s.lift, branch); s['paw' + side + 'Angle'] = 0; return s;
    }
    function action(id, label, duration, keys, description) {
      actions[id] = { label, duration, description, keyframes: keys.map(([at, pose, easing]) => ({ at, pose, ...(easing ? { easing } : {}) })) };
    }
    make('idle', 'Ready to help');
    make('waiting', 'Take your time', attentive());
    make('waiting-blink', 'A quiet blink', { ...attentive(), ...eyes(0, .35) });
    make('waiting-listen', 'Listening', { ...attentive(.12, -.05), ...eyes(.92), headTilt: native.id === 'monte' ? -2.5 : 1.5, headY: -1 });
    action('wait', 'Take your time', 1800, [[0, 'idle'], [.3, 'waiting-listen'], [.45, 'waiting-blink'], [.6, 'waiting-listen'], [1, 'waiting']], 'A finite blink and settling gesture, then a still attentive hold.');

    const vectors = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1], 'up-left': [-1, -1], 'up-right': [1, -1], 'down-left': [-1, 1], 'down-right': [1, 1] };
    for (const direction of directions) {
      const [x, y] = vectors[direction], side = x < 0 ? 'Left' : 'Right';
      const cardinal = !x && y, angle = y < 0 ? (x ? -34 : -56) : y > 0 ? (x ? 34 : 58) : -3;
      const attention = { ...attentive(x * .85, y * (cardinal ? .95 : .8)), ...(cardinal ? { headY: y < 0 ? -2 : 1.8, headTilt: y < 0 ? -2 : 2 } : {}) };
      const body = reach(side, angle, cardinal ? .985 : .94, attention);
      if (cardinal) {
        // Let the paw itself finish the vertical indication while the arm
        // stays outside the face and body instead of folding across them.
        const forearm = Math.atan2(body['wrist' + side + 'Y'] - body['elbow' + side + 'Y'], body['wrist' + side + 'X'] - body['elbow' + side + 'X']) / RAD;
        body['paw' + side + 'Angle'] = y < 0 ? -90 - forearm : 90 - forearm;
      }
      make('point-' + direction + '-notice', 'Notice ' + direction, attention);
      const hold = make('point-' + direction + '-held', 'Point ' + direction, body);
      copy('point-' + direction + '-check', 'Check back with you', hold, { gazeX: 0, gazeY: 0, yaw: 0, headTilt: 0 });
      action('point-' + direction, 'Point ' + direction.replace('-', ' '), 1500,
        [[0, 'idle'], [.2, 'point-' + direction + '-notice'], [.55, 'point-' + direction + '-held'], [.8, 'point-' + direction + '-check'], [1, 'point-' + direction + '-held']],
        'Look toward the target, point, glance back, and hold the indication.');
    }
    make('ack-dip', 'Got it', { ...eyes(.15, 1), headY: 2.2, headTilt: native.id === 'monte' ? 2.5 : 1.5 });
    make('ack-bright', 'Nicely done', { ...eyes(.75, 1), headY: -1.8, tailTipX: base.tailTipX + 3, tailTipY: base.tailTipY - 1 });
    action('acknowledge', 'Got it!', 900, [[0, 'idle'], [.35, 'ack-dip'], [.68, 'ack-bright'], [1, 'idle']], 'A small success reaction for an ordinary tutorial step.');

    const hint = make('hint-held', 'Would you like a hint?', reach('Right', -18, .79, { ...attentive(.15, -.2), headTilt: -3 }));
    copy('hint-notice', 'A thought', states.idle, { ...attentive(.2, -.3), headTilt: -3 });
    copy('hint-lift', 'Offer help', hint, { gazeX: .1, gazeY: 0 }, {});
    action('hint', 'Offer a hint', 1300, [[0, 'idle'], [.3, 'hint-notice'], [.68, 'hint-lift'], [1, 'hint-held']], 'Offer help, then wait for the reader to ask for it.');
    make('working-held', 'Working', { ...attentive(-.4, -.35), headTilt: 2.5, ...eyes(.85) });
    copy('working-blink', 'Thinking quietly', states['working-held'], eyes(.1));
    action('working', 'Working on it', 2000, [[0, 'idle'], [.3, 'working-held'], [.55, 'working-blink'], [.7, 'working-held'], [1, 'working-held']], 'A quiet finite thinking cue; the application decides when work finishes.');

    for (const side of ['left', 'right']) {
      const sign = side === 'left' ? -1 : 1, arm = side === 'left' ? 'Left' : 'Right';
      const body = reach(arm, 12, .9, attentive(sign * .65, .1));
      body['pad' + arm] = .8;
      make('present-' + side + '-held', 'Present ' + side, body);
      make('present-' + side + '-notice', 'Introduce the next step', attentive(sign * .7, -.1));
      action('present-' + side, 'Present ' + side, 1400, [[0, 'idle'], [.25, 'present-' + side + '-notice'], [.72, 'present-' + side + '-held'], [1, 'present-' + side + '-held']], 'An open-paw presentation that leaves the content visible.');
      for (const [suffix, progress] of [['lift', .18], ['step', .5], ['close', .82], ['held', 1]]) {
        make('aside-' + side + '-' + suffix, 'Make room to the ' + side, attentive(-sign * .3, 0), { actorX: sign * 20 * progress, walkDirection: sign, walkProgress: progress });
      }
      copy('aside-' + side, 'Beside the reading area', states['aside-' + side + '-held']);
      action('step-aside-' + side, 'Step aside ' + side, 1800, [[0, 'idle'], [.18, 'aside-' + side + '-lift', [1, 1]], [.5, 'aside-' + side + '-step', [1, 1]], [.82, 'aside-' + side + '-close', [1, 1]], [1, 'aside-' + side]], 'Two small footfalls, then a quiet hold beside the content.');
      const handoff = reach(arm, -8, .87, attentive(sign * .85, -.05));
      handoff['pad' + arm] = .7;
      make('handoff-' + side + '-look', 'Look toward the next guide', attentive(sign * .9, -.1));
      make('handoff-' + side + '-held', 'Over to the next guide', handoff);
      action('handoff-' + side, 'Hand over ' + side, 1500, [[0, 'idle'], [.35, 'handoff-' + side + '-look'], [.75, 'handoff-' + side + '-held'], [1, 'handoff-' + side + '-held']], 'Look toward the next guide and introduce them with an open paw.');
    }

    make('demo-ready', 'A practice control', attentive(.55, .25), { demo: 1 });
    make('demo-reach', 'Reach toward the control', atScene(181, 156, attentive(.6, .2)), { demo: 1 });
    make('demo-touch', 'Tap the control', atScene(190, 156, attentive(.6, .2)), { demo: 1, demoPress: 1 });
    copy('demo-release', 'Release the control', states['demo-reach'], {}, { demoPress: 0 });
    action('tap', 'Demonstrate a tap', 1500, [[0, 'idle'], [.15, 'demo-ready'], [.4, 'demo-reach'], [.55, 'demo-touch'], [.72, 'demo-release'], [1, 'idle']], 'One clear tap on a drawn practice control.');
    action('press', 'Press and hold', 2300, [[0, 'idle'], [.12, 'demo-ready'], [.3, 'demo-touch'], [.68, 'demo-touch'], [.82, 'demo-release'], [1, 'idle']], 'A visible press, brief hold, and release on a practice control.');
    make('drag-ready', 'A movable practice tile', attentive(.6, .2), { drag: 1 });
    make('drag-touch', 'Take hold of the tile', atScene(dragStartX, 156, attentive(.6, .2)), { drag: 1, dragGrip: 1 });
    make('drag-move', 'Move the tile', atScene(dragStartX + dragTravel * .54, 156, attentive(.7, .2)), { drag: 1, dragGrip: 1, dragProgress: .54 });
    make('drag-arrive', 'Place the tile', atScene(dragStartX + dragTravel, 156, attentive(.75, .2)), { drag: 1, dragGrip: 1, dragProgress: 1 });
    make('drag-release', 'Let go of the tile', atScene(dragStartX + dragTravel - 8, 168, attentive(.7, .3)), { drag: 1, dragProgress: 1 });
    make('drag-dismiss', 'Practice complete', {}, { dragProgress: 1 });
    action('drag', 'Demonstrate a drag', 2500, [[0, 'idle'], [.12, 'drag-ready'], [.3, 'drag-touch'], [.5, 'drag-move', [1, 1]], [.7, 'drag-arrive'], [.82, 'drag-release'], [.96, 'drag-dismiss'], [1, 'idle']], 'Hold a practice tile, move it, and release it at the destination before the practice control fades.');
    make('scroll-ready', 'A practice scroll area', attentive(.6, .3), { scroll: 1 });
    make('scroll-touch', 'Begin the scrolling gesture', atScene(186, 145, attentive(.6, .2)), { scroll: 1, scrollGrip: 1 });
    make('scroll-down', 'Scroll down', atScene(186, 174, attentive(.6, .65)), { scroll: 1, scrollGrip: 1, scrollProgress: 1 });
    make('scroll-release', 'Release the scrolling gesture', atScene(178, 178, attentive(.6, .6)), { scroll: 1, scrollProgress: 1 });
    make('scroll-dismiss', 'Scrolling practice complete', {}, { scrollProgress: 1 });
    action('scroll', 'Demonstrate scrolling', 2200, [[0, 'idle'], [.12, 'scroll-ready'], [.32, 'scroll-touch'], [.7, 'scroll-down'], [.82, 'scroll-release'], [.96, 'scroll-dismiss'], [1, 'idle']], 'A clear downward paw stroke, then release while the scrolled content stays in place until it fades.');

    function switchContact(level) {
      const angle = (-125 + 70 * clamp(level)) * RAD;
      return { x: switchPivot.x + switchRadius * Math.cos(angle), y: switchPivot.y + switchRadius * Math.sin(angle), angle };
    }
    function rearSupport(angle) {
      const rx = native.id === 'pipsqueak' ? 7.2 : native.id === 'carlo' ? 13.5 : 13;
      const ry = native.id === 'pipsqueak' ? 5.4 : native.id === 'carlo' ? 8.5 : 8;
      const y = Math.hypot(rx * Math.sin(angle), ry * Math.cos(angle));
      return { x: (rx * rx - ry * ry) * Math.sin(angle) * Math.cos(angle) / y, y, restY: ry };
    }
    function stretchPose(stand, stretch, level, below = 0) {
      const body = { ...base, ...attentive(.38, -1), ...eyes(.92),
        lift: -overhead.rise * stand, earFlat: overhead.ear * stand,
        headTilt: -10 * stand, headY: overhead.headY * stand,
        shoulderRightX: base.shoulderRightX + 8 * stand,
        shoulderRightY: base.shoulderRightY - overhead.shrug * stand,
        shoulderLeftX: base.shoulderLeftX - 2 * stand,
        shoulderLeftY: base.shoulderLeftY - 5 * stand
      };
      for (const side of SIDES) {
        const angle = (side === 'Left' ? -1 : 1) * 10 * stand * RAD;
        const support = rearSupport(angle);
        body['foot' + side + 'X'] = base['foot' + side + 'X'] - support.x;
        body['foot' + side + 'Y'] = base['foot' + side + 'Y'] - body.lift + support.restY - support.y;
        body['foot' + side + 'Angle'] = angle / RAD;
      }
      // The free paw is a counterweight, lifted away from the planted rear paw.
      const balanceReach = (limbs.Left.upper + limbs.Left.lower) * .88;
      solveArm(body, 'Left', body.shoulderLeftX - Math.cos(66 * RAD) * balanceReach,
        body.shoulderLeftY + Math.sin(66 * RAD) * balanceReach, -1);
      body.pawLeftAngle = 6; body.padLeft = .12;
      const contact = switchContact(level), p = toNative(contact.x, contact.y + below);
      solveArm(body, 'Right', p.x, p.y - body.lift, 1, 1 + overhead.extension * stretch);
      body.pawRightAngle = -90 - Math.atan2(body.wristRightY - body.elbowRightY, body.wristRightX - body.elbowRightX) / RAD;
      body.padRight = .08;
      return body;
    }
    make('switch-notice', 'A switch up there', attentive(.38, -1), { switch: 1 });
    make('switch-prepare', 'Ready for a big reach', {
      ...reach('Right', -20, .80, attentive(.38, -1)), compact: .1, crouch: .1,
      ...eyes(.8), headTilt: -3
    }, { switch: 1 });
    make('switch-short', 'Almost there', stretchPose(.32, .18, 0, 32), { switch: 1, overheadStand: .32, overheadStretch: .18 });
    make('switch-touch', 'Just within reach', stretchPose(1, 1, 0), { switch: 1, switchGrip: 1, overheadStand: 1, overheadStretch: 1 });
    make('switch-flip', 'Click!', stretchPose(1, 1, 1), { switch: 1, switchValue: 1, switchGrip: 1, overheadStand: 1, overheadStretch: 1 });
    make('switch-release', 'Got it', stretchPose(.72, .72, 1, 27), { switch: 1, switchValue: 1, overheadStand: .72, overheadStretch: .72 });
    make('switch-settled', 'Switch on, all done', { ...eyes(.72, 1), ...attentive(.18, -.15) }, { switch: 1, switchValue: 1 });
    make('switch-dismiss', 'Ready for the next step');
    action('switch-overhead', 'Stretch & flip a switch', 5200,
      [[0, 'idle'], [.035, 'idle'], [.11, 'switch-notice'], [.23, 'switch-prepare'], [.36, 'switch-short'],
       [.50, 'switch-touch'], [.55, 'switch-touch'], [.66, 'switch-flip'], [.71, 'switch-flip'],
       [.81, 'switch-release'], [.90, 'switch-settled'], [.95, 'switch-settled'], [1, 'switch-dismiss']],
      'Look up, gather balance, stretch onto the rear paws, flip the fixed overhead switch, release, and settle before the successful switch fades.');

    make('correct-notice', 'Let us take another look', { ...attentive(.55, .15), headTilt: -4 });
    make('correct-point', 'Try here', reach('Right', 12, .88, attentive(.65, .25)));
    make('correct-reassure', 'You can try again', { ...eyes(.6, 1), headTilt: 1.5 });
    action('correct', 'A gentle correction', 1800, [[0, 'idle'], [.25, 'correct-notice'], [.58, 'correct-point'], [.8, 'correct-reassure'], [1, 'idle']], 'Notice the issue, indicate the place to try, and reassure.');

    const perchPose = { ...base, ...attentive(0, .15) };
    for (const side of SIDES) {
      const p = toNative(120 + (side === 'Left' ? -perchSpan : perchSpan), perchRim);
      solveArm(perchPose, side, p.x, p.y, -1); perchPose['paw' + side + 'Angle'] = 0;
    }
    make('perch-arrive', 'A place to rest', attentive(0, .15), { ledge: 1 });
    make('perch-touch', 'Paws on the edge', perchPose, { ledge: 1, ledgeGrip: 1 });
    make('perched', 'Perched and listening', { ...perchPose, headTilt: native.id === 'monte' ? -2 : 1.5, ...eyes(.9, .35) }, { ledge: 1, ledgeGrip: 1, ledgeCurl: 1 });
    action('perch', 'Perch and listen', 1900, [[0, 'idle'], [.2, 'perch-arrive'], [.65, 'perch-touch'], [1, 'perched']], 'Rest both native forepaws over a small ledge and listen.');
    make('tip-ready', 'An optional tip', attentive(.65, -.1), { tip: 1 });
    make('tip-touch', 'Take the tip tab', atScene(186, tipStartY, attentive(.65, -.15)), { tip: 1, tipGrip: 1 });
    make('tip-open', 'A little extra help', atScene(186, tipStartY + tipTravel, attentive(.65, .45)), { tip: 1, tipOpen: 1, tipGrip: 1 });
    make('tip-release', 'The tip is ready to read', attentive(.45, .15), { tip: 1, tipOpen: 1 });
    action('reveal', 'Reveal a tip', 2100, [[0, 'idle'], [.14, 'tip-ready'], [.36, 'tip-touch'], [.68, 'tip-open'], [.78, 'tip-open'], [1, 'tip-release']], 'Pull the paper tab and cover down together, pause, and release the revealed tip for reading.');

    const wave = reach('Right', -28, .84, attentive(.1, 0)); wave.padRight = 1;
    make('greet-rise', 'Hello', wave);
    copy('greet-out', 'A little wave', states['greet-rise'], { pawRightAngle: 12, headTilt: -2 });
    copy('greet-in', 'A friendly wave', states['greet-rise'], { pawRightAngle: -10, headTilt: 1 });
    action('greet', 'A little greeting', 1700, [[0, 'idle'], [.22, 'greet-rise'], [.35, 'greet-out'], [.48, 'greet-in'], [.62, 'greet-rise'], [1, 'idle']], 'A short requested greeting with a small paw wave.');
    make('farewell-settle', 'See you soon', { ...eyes(.65, 1) });
    make('hidden', 'Guide dismissed', {}, { actorOpacity: 0, actorY: 5 });
    action('farewell', 'Wave goodbye', 2000, [[0, 'idle'], [.2, 'greet-rise'], [.36, 'greet-out'], [.72, 'farewell-settle'], [1, 'hidden']], 'Wave, settle, and quietly withdraw from the tutorial.');
    action('reset', 'Return to ready', 800, [[0, 'idle'], [1, 'idle']], 'Return from the current held gesture to the neutral ready pose.');

    function footfall(progress, direction) {
      const p = clamp(progress), first = direction < 0 ? 'Left' : 'Right';
      const step = p < .5 ? 0 : 1, u = clamp((p * 2 - step - .06) / .88);
      const moving = step === 0 ? first : first === 'Left' ? 'Right' : 'Left';
      const distance = Math.sign(direction) * 20 / scale;
      return Object.fromEntries(SIDES.map(side => [side, {
        offset: side === moving ? distance * smooth(u) : step === 0 ? 0 : distance,
        lift: side === moving ? 4.5 * Math.sin(Math.PI * u) ** 2 : 0,
        planted: side !== moving || u === 0 || u === 1
      }]));
    }
    function inspect(state) {
      const s = { ...state }, actor = { x: 120 + s.actorX, y: ground + s.actorY, scale, opacity: clamp(s.actorOpacity) };
      const nativePose = Object.fromEntries(nativeKeys.map(key => [key, s[key]]));
      let feet = null;
      if (Math.abs(s.walkDirection) > .0001) {
        feet = footfall(s.walkProgress, s.walkDirection);
        for (const side of SIDES) {
          nativePose['foot' + side + 'X'] = base['foot' + side + 'X'] + feet[side].offset - s.actorX / scale;
          nativePose['foot' + side + 'Y'] = base['foot' + side + 'Y'] - feet[side].lift;
          const sign = side === 'Left' ? -1 : 1, swing = sign * Math.sin(s.walkProgress * 2 * Math.PI) * 3 * RAD;
          for (const joint of ['elbow', 'wrist']) {
            const dx = s[joint + side + 'X'] - s['shoulder' + side + 'X'], dy = s[joint + side + 'Y'] - s['shoulder' + side + 'Y'];
            nativePose[joint + side + 'X'] = s['shoulder' + side + 'X'] + dx * Math.cos(swing) - dy * Math.sin(swing);
            nativePose[joint + side + 'Y'] = s['shoulder' + side + 'Y'] + dx * Math.sin(swing) + dy * Math.cos(swing);
          }
        }
      }
      const gripAt = (side, x, y, grip, branch) => {
        // The authored approach uses the player's joint-angle interpolation.
        // Lock contact only once the paw has arrived, so an emerging grip
        // never replaces an approaching elbow with a different IK branch.
        if (grip < 1 - 1e-9) return;
        const p = toNative(x, y, s.actorX, s.actorY), current = nativePose;
        solveArm(current, side, mix(current['wrist' + side + 'X'], p.x, grip), mix(current['wrist' + side + 'Y'], p.y - current.lift, grip), branch);
      };
      if (s.ledgeGrip > 0) for (const side of SIDES) gripAt(side, 120 + (side === 'Left' ? -perchSpan : perchSpan), perchRim, s.ledgeGrip, -1);
      gripAt('Right', dragStartX + dragTravel * s.dragProgress, 156, s.dragGrip, 1);
      gripAt('Right', 186, 145 + 29 * s.scrollProgress, s.scrollGrip, 1);
      gripAt('Right', 186, tipStartY + tipTravel * s.tipOpen, s.tipGrip, 1);
      // The switch level is premultiplied by visibility: any generic reset
      // fades the prop without moving an unheld lever back through its arc.
      const switchLevel = s.switch > 1e-8 ? clamp(s.switchValue / s.switch) : 0;
      const contact = switchContact(switchLevel), rightLengthScale = 1 + overhead.extension * clamp(s.overheadStretch);
      if (s.switchGrip >= 1 - 1e-9) {
        const p = toNative(contact.x, contact.y, s.actorX, s.actorY);
        solveArm(nativePose, 'Right', p.x, p.y - nativePose.lift, 1, rightLengthScale);
        nativePose.pawRightAngle = -90 - Math.atan2(nativePose.wristRightY - nativePose.elbowRightY, nativePose.wristRightX - nativePose.elbowRightX) / RAD;
      }
      const project = (x, y) => ({ x: actor.x + (x - 120) * scale, y: actor.y + (y + nativePose.lift - 228) * scale });
      const anchors = Object.fromEntries(SIDES.map(side => [side.toLowerCase(), Object.fromEntries(['shoulder', 'elbow', 'wrist'].map(joint => [joint, project(nativePose[joint + side + 'X'], nativePose[joint + side + 'Y'])]))]));
      return { nativePose, actor, anchors, feet,
        stretch: { amount: clamp(s.overheadStretch), stand: clamp(s.overheadStand), rightLengthScale, leftLengthScale: 1,
          maxRightLengthScale: 1 + overhead.extension, neutralTop,
          // This support ellipse matches Monte's rear paws exactly and is a
          // close geometric proxy for the other two native curved paw shapes.
          groundContacts: Object.fromEntries(SIDES.map(side => {
            const support = rearSupport(nativePose['foot' + side + 'Angle'] * RAD);
            return [side.toLowerCase(), project(nativePose['foot' + side + 'X'] + support.x, nativePose['foot' + side + 'Y'] + support.y)];
          })),
          groundTargets: Object.fromEntries(SIDES.map(side => [side.toLowerCase(), {
            x: 120 + (base['foot' + side + 'X'] - 120) * scale,
            y: ground + (base['foot' + side + 'Y'] + (native.id === 'pipsqueak' ? 5.4 : native.id === 'carlo' ? 8.5 : 8) - 228) * scale
          }])) },
        props: {
        perch: { opacity: smooth(s.ledge / .28), grip: clamp(s.ledgeGrip), curl: clamp(s.ledgeCurl), x: 60, y: perchRim, width: 120, height: 231 - perchRim, rimY: perchRim, contacts: { left: { x: 120 - perchSpan, y: perchRim }, right: { x: 120 + perchSpan, y: perchRim } } },
        tip: { opacity: clamp(s.tip), open: clamp(s.tipOpen), contact: { x: 186, y: tipStartY + tipTravel * s.tipOpen } },
        demo: { opacity: clamp(s.demo), pressed: clamp(s.demoPress), contact: { x: 190, y: 156 } },
        drag: { opacity: clamp(s.drag), progress: clamp(s.dragProgress), grip: clamp(s.dragGrip), contact: { x: dragStartX + dragTravel * s.dragProgress, y: 156 } },
        scroll: { opacity: clamp(s.scroll), progress: clamp(s.scrollProgress), grip: clamp(s.scrollGrip), contact: { x: 186, y: 145 + 29 * s.scrollProgress } },
        switch: { opacity: clamp(s.switch), level: switchLevel, grip: clamp(s.switchGrip), contact,
          pivot: { ...switchPivot }, radius: switchRadius, x: 154, y: neutralTop - 33, width: 44, height: 34,
          neutralTop, rightLengthScale }
      } };
    }
    function rounded(ctx, x, y, w, h, radius, color) {
      ctx.beginPath(); ctx.roundRect(x, y, w, h, radius); ctx.fillStyle = color; ctx.fill();
    }
    function drawProps(ctx, props) {
      const border = '#9cb6a5', paper = '#f5f8ef', ink = '#547560';
      if (props.demo.opacity > 0) {
        const p = props.demo; ctx.save(); ctx.globalAlpha *= p.opacity;
        rounded(ctx, 183, 140, 43, 32, 6, border);
        rounded(ctx, 183 + p.pressed * 2, 140 + p.pressed, 43 - p.pressed * 2, 29, 6, '#e1edda');
        ctx.save(); ctx.globalAlpha *= p.pressed; rounded(ctx, 183 + p.pressed * 2, 140 + p.pressed, 43 - p.pressed * 2, 29, 6, '#c6dec6'); ctx.restore();
        ctx.strokeStyle = ink; ctx.lineWidth = 1.7; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(207, 149); ctx.lineTo(207, 161); ctx.moveTo(201, 155); ctx.lineTo(213, 155); ctx.stroke(); ctx.restore();
      }
      if (props.drag.opacity > 0) {
        const p = props.drag; ctx.save(); ctx.globalAlpha *= p.opacity;
        rounded(ctx, dragStartX - 5, 143, 60, 27, 5, '#e3ebe1');
        ctx.setLineDash([2, 2]); ctx.strokeStyle = border; ctx.lineWidth = 1; ctx.strokeRect(dragStartX + dragTravel - 3, 148, 20, 16); ctx.setLineDash([]);
        rounded(ctx, p.contact.x - 3, 148, 20, 16, 4, '#779986');
        ctx.fillStyle = '#f5f8ef'; for (const x of [3, 7]) for (const y of [153, 158]) { ctx.beginPath(); ctx.arc(p.contact.x + x, y, .8, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
      if (props.scroll.opacity > 0) {
        const p = props.scroll; ctx.save(); ctx.globalAlpha *= p.opacity;
        rounded(ctx, 180, 130, 45, 58, 5, '#e5eee3');
        ctx.save(); ctx.beginPath(); ctx.rect(194, 135, 21, 47); ctx.clip(); ctx.strokeStyle = '#9db5a1'; ctx.lineWidth = 2;
        for (let i = 0; i < 7; i++) { const y = 140 + i * 10 - p.progress * 21; ctx.beginPath(); ctx.moveTo(196, y); ctx.lineTo(i % 2 ? 212 : 216, y); ctx.stroke(); }
        ctx.restore(); rounded(ctx, 219, 136 + 27 * p.progress, 2, 15, 1, '#789981'); ctx.restore();
      }
      if (props.tip.opacity > 0) {
        const p = props.tip; ctx.save(); ctx.globalAlpha *= p.opacity;
        rounded(ctx, 176, 136, 50, 45, 5, '#dce8d5');
        ctx.fillStyle = '#7e9b78'; for (const [y, w] of [[150, 29], [157, 32], [164, 21]]) ctx.fillRect(184, y, w, 2);
        ctx.save(); ctx.beginPath(); ctx.rect(176, 136, 50, 45); ctx.clip();
        rounded(ctx, 176, 136 + tipTravel * p.open, 50, 45, 5, paper);
        ctx.strokeStyle = border; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(179, 140 + tipTravel * p.open); ctx.lineTo(223, 140 + tipTravel * p.open); ctx.stroke(); ctx.restore();
        rounded(ctx, 181, p.contact.y - 5, 10, 8, 2, '#8fae88'); ctx.restore();
      }
      if (props.switch.opacity > 0) {
        const p = props.switch; ctx.save(); ctx.globalAlpha *= p.opacity;
        rounded(ctx, p.x, p.y + 1, p.width, p.height, 6, '#c8d8c7');
        rounded(ctx, p.x, p.y, p.width, p.height - 2, 6, '#e2ebdc');
        ctx.strokeStyle = '#b4c9b5'; ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(p.pivot.x, p.pivot.y, p.radius, -125 * RAD, -55 * RAD); ctx.stroke();
        ctx.beginPath(); ctx.arc(p.x + 7, p.y + 7, 2.2, 0, Math.PI * 2); ctx.fillStyle = '#d2b36d'; ctx.fill();
        ctx.save(); ctx.globalAlpha *= smooth(p.level); ctx.beginPath(); ctx.arc(p.x + 7, p.y + 7, 2.2, 0, Math.PI * 2); ctx.fillStyle = '#5c9270'; ctx.fill(); ctx.restore();
        ctx.strokeStyle = '#567760'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(p.pivot.x, p.pivot.y); ctx.lineTo(p.contact.x, p.contact.y); ctx.stroke();
        ctx.beginPath(); ctx.arc(p.pivot.x, p.pivot.y, 3.6, 0, Math.PI * 2); ctx.fillStyle = '#78967d'; ctx.fill();
        rounded(ctx, p.contact.x - 4.5, p.contact.y - 3.5, 9, 7, 3, '#4b7059');
        ctx.restore();
      }
    }
    function nativeTransform(ctx, actor) {
      ctx.translate(actor.x, actor.y); ctx.scale(actor.scale, actor.scale); ctx.translate(-120, -228);
    }
    function draw(ctx, state, images) {
      const p = inspect(state);
      ctx.save(); ctx.globalAlpha *= p.actor.opacity;
      drawProps(ctx, p.props);
      if (native.id === 'monte' && p.stretch.stand > 0) {
        // Monte's native seated drawing has no exposed hind shins. These
        // short bridges sit behind the unchanged torso and rear paws as the
        // character stands taller for this particular reach.
        ctx.save(); ctx.globalAlpha *= smooth(p.stretch.stand / .2);
        nativeTransform(ctx, p.actor); ctx.translate(0, p.nativePose.lift);
        ctx.lineCap = 'round'; ctx.lineWidth = 19; ctx.strokeStyle = '#f0dcc7';
        for (const side of SIDES) {
          const x = base['foot' + side + 'X'], foot = p.nativePose['foot' + side + 'Y'];
          ctx.beginPath(); ctx.moveTo(x, 211); ctx.quadraticCurveTo(x, 224, p.nativePose['foot' + side + 'X'], foot); ctx.stroke();
        }
        ctx.restore();
      }
      ctx.save(); nativeTransform(ctx, p.actor); native.draw(ctx, p.nativePose, images); ctx.restore();
      if (p.props.perch.opacity > 0) {
        const ledge = p.props.perch;
        ctx.save(); ctx.globalAlpha *= ledge.opacity;
        rounded(ctx, ledge.x, ledge.y, ledge.width, ledge.height, 5, '#d4e2d2');
        rounded(ctx, ledge.x, ledge.y, ledge.width, 5, 2, '#a7c1aa');
        ctx.strokeStyle = '#bbceba'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(82, ledge.rimY + 12); ctx.lineTo(158, ledge.rimY + 12); ctx.stroke(); ctx.restore();
        if (ledge.curl > 0) for (const side of SIDES) {
          const wrist = p.anchors[side.toLowerCase()].wrist;
          // The native paw above the rim is already visible. Curl starts
          // only after contact. On release its foreground region closes
          // continuously as the wrist lowers behind the opaque panel.
          const depth = Math.max(0, 8 * ledge.curl - 4 * Math.max(0, wrist.y - ledge.rimY));
          if (depth <= 0) continue;
          ctx.save(); ctx.beginPath();
          ctx.rect(ledge.x - 10, ledge.rimY, ledge.width + 20, depth); ctx.clip();
          nativeTransform(ctx, p.actor); native.drawPaws(ctx, p.nativePose, [side]); ctx.restore();
        }
      }
      ctx.restore();
    }
    const def = { id: native.id + '-behaviors', name: native.name, size: 240, states, labels,
      order: ['idle', ...directions.map(d => 'point-' + d + '-held'), 'waiting', 'hint-held', 'working-held', 'present-left-held', 'present-right-held', 'aside-left', 'aside-right', 'perched', 'tip-open', 'switch-touch', 'switch-flip', 'switch-settled', 'handoff-left-held', 'handoff-right-held', 'hidden'],
      actions, actionOrder: actionOrder.slice(), actionGroups, chains: native.chains, assets: native.assets, draw, inspect };
    cache.set(native, def); return def;
  }
  global.GuideBehaviors = Object.freeze({ createDefinition, directions: directions.slice(), actionGroups, actionOrder: actionOrder.slice(), version: '1.1.0' });
})(typeof window !== 'undefined' ? window : globalThis);
