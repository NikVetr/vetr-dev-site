/* GuideRig — continuous character geometry, vanilla Canvas2D and JavaScript. */
(function (global) {
  'use strict';

  const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n));
  const ease = t => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
  const now = () => global.performance?.now?.() ?? Date.now();
  const requestFrame = global.requestAnimationFrame?.bind(global) || (fn => setTimeout(() => fn(now()), 16));
  const cancelFrame = global.cancelAnimationFrame?.bind(global) || clearTimeout;
  const active = new Set();
  let frameId = null;

  function schedule(player) {
    active.add(player);
    if (frameId === null) frameId = requestFrame(tick);
  }
  function unschedule(player) {
    active.delete(player);
    if (!active.size && frameId !== null) { cancelFrame(frameId); frameId = null; }
  }
  function tick(time) {
    frameId = null;
    for (const player of [...active]) player._tick(time);
    if (active.size && frameId === null) frameId = requestFrame(tick);
  }
  function definition(character) {
    const result = typeof character === 'string' ? global.GuideRigDefinitions?.[character] : character;
    if (!result?.states?.idle || typeof result.draw !== 'function') throw new TypeError('An available character rig is required.');
    return result;
  }
  function mix(from, to, progress) {
    const t = clamp(Number(progress) || 0), result = {};
    for (const key of Object.keys(from)) {
      if (!Number.isFinite(from[key]) || !Number.isFinite(to[key])) throw new TypeError('Rig channels must be finite corresponding numbers: ' + key);
      result[key] = t === 0 ? from[key] : t === 1 ? to[key] : from[key] + (to[key] - from[key]) * t;
    }
    if (Object.keys(to).length !== Object.keys(from).length) throw new TypeError('Rig channel schemas must match.');
    return result;
  }
  // Two-link limbs move through joint angles, rather than shrinking along
  // Cartesian chords. The same blend serves playback, scrubbing and retargets.
  function blend(rig, from, to, progress) {
    const t = clamp(Number(progress) || 0), state = mix(from, to, t);
    if (t === 0 || t === 1) return state;
    const lerp = (a, b) => a + (b - a) * t;
    for (const chain of rig.chains || []) {
      const { root, joint, end, side } = chain;
      if ([root, joint, end].every(p => from[p + 'X'] === to[p + 'X'] && from[p + 'Y'] === to[p + 'Y'])) continue;
      const decode = s => {
        const ux = side * (s[joint + 'X'] - s[root + 'X']), uy = s[joint + 'Y'] - s[root + 'Y'];
        const lx = side * (s[end + 'X'] - s[joint + 'X']), ly = s[end + 'Y'] - s[joint + 'Y'];
        const angle = Math.atan2(ux, uy), min = chain.upperMin ?? -Math.PI / 2;
        return {
          upper: angle + 2 * Math.PI * Math.ceil((min - angle) / (2 * Math.PI)),
          bend: Math.atan2(lx * uy - ly * ux, lx * ux + ly * uy),
          upperLength: Math.hypot(ux, uy), lowerLength: Math.hypot(lx, ly)
        };
      };
      const a = decode(from), b = decode(to);
      const upper = lerp(a.upper, b.upper), lower = upper + lerp(a.bend, b.bend);
      const upperLength = lerp(a.upperLength, b.upperLength), lowerLength = lerp(a.lowerLength, b.lowerLength);
      const ex = state[root + 'X'] + side * Math.sin(upper) * upperLength;
      const ey = state[root + 'Y'] + Math.cos(upper) * upperLength;
      state[joint + 'X'] = ex; state[joint + 'Y'] = ey;
      state[end + 'X'] = ex + side * Math.sin(lower) * lowerLength;
      state[end + 'Y'] = ey + Math.cos(lower) * lowerLength;
    }
    return state;
  }
  function sample(character, from, to, progress, options = {}) {
    const rig = definition(character);
    const a = rig.states[from] || rig.states.idle, b = rig.states[to] || rig.states.idle;
    return blend(rig, a, b, options.eased ? ease(progress) : progress);
  }
  // An action is a short pose track on the same clock as an ordinary blend.
  // Its first frame can capture a live pose, so interruption never teleports.
  function actionTrack(rig, name, from) {
    name = String(name);
    const action = rig.actions?.[name], keys = action?.keyframes;
    if (!Array.isArray(keys) || keys.length < 2) throw new TypeError('An available action is required: ' + name);
    const frames = keys.map((key, i) => {
      if (!Number.isFinite(key.at) || key.at < 0 || key.at > 1 || (i && key.at <= keys[i - 1].at) || !rig.states[key.pose]) {
        throw new TypeError('Action keyframes require ordered times and available poses: ' + name);
      }
      if (key.easing !== undefined && (!Array.isArray(key.easing) || key.easing.length !== 2 || key.easing.some(n => !Number.isFinite(n) || n < 0 || n > 3))) {
        throw new TypeError('Action easing requires two endpoint slopes between zero and three: ' + name);
      }
      return { at: key.at, pose: key.pose, state: rig.states[key.pose], easing: key.easing };
    });
    if (frames[0].at !== 0 || frames[frames.length - 1].at !== 1) throw new TypeError('Action keyframes must span zero to one: ' + name);
    if (from !== undefined) {
      const state = typeof from === 'string' ? rig.states[from] : from;
      if (!state) throw new TypeError('An available action start pose is required.');
      frames[0] = { ...frames[0], pose: typeof from === 'string' ? from : frames[0].pose, state: mix(state, frames[0].state, 0) };
    }
    return { name, label: action.label || name, duration: Math.max(0, Number(action.duration) || 0), frames, pose: frames[frames.length - 1].pose };
  }
  // Optional destination-key slopes let a movement pass through a waypoint
  // without stopping. Omitted slopes retain the original quintic timing.
  function segmentEase(t, slopes) {
    if (!slopes) return ease(t);
    if (t === 0 || t === 1) return t;
    const [start, end] = slopes;
    return t * (start + t * (3 - 2 * start - end + t * (start + end - 2)));
  }
  function sampleTrack(rig, track, progress, eased) {
    const t = clamp(Number(progress) || 0), frames = track.frames;
    let segment = 0;
    while (segment < frames.length - 2 && t >= frames[segment + 1].at) segment++;
    const a = frames[segment], b = frames[segment + 1], segmentProgress = clamp((t - a.at) / (b.at - a.at));
    const easedSegmentProgress = eased ? segmentEase(segmentProgress, b.easing) : segmentProgress;
    return { state: blend(rig, a.state, b.state, easedSegmentProgress), segment, segmentProgress, easedSegmentProgress };
  }
  function sampleAction(character, name, progress, options = {}) {
    const rig = definition(character);
    return sampleTrack(rig, actionTrack(rig, name, options.from), progress, Boolean(options.eased)).state;
  }
  function loadImage(url, signal) {
    return new Promise((resolve, reject) => {
      const image = new global.Image();
      image.decoding = 'async';
      let settled = false;
      const finish = error => {
        if (settled) return;
        settled = true; clearTimeout(timeout); image.onload = image.onerror = null;
        signal?.removeEventListener('abort', onAbort);
        error ? reject(error) : resolve(image);
      };
      const onAbort = () => {
        finish(Object.assign(new Error('Character texture load canceled.'), { name: 'AbortError' }));
        image.removeAttribute('src');
      };
      const timeout = setTimeout(() => finish(new Error('Character texture timed out.')), 15000);
      if (signal?.aborted) { onAbort(); return; }
      signal?.addEventListener('abort', onAbort, { once: true });
      image.onerror = () => finish(new Error('Character texture could not load.'));
      image.src = url;
      if (typeof image.decode === 'function') image.decode().then(() => finish(), finish);
      else { image.onload = () => finish(); if (image.complete && image.naturalWidth) finish(); }
    });
  }

  class Player {
    constructor(host, options = {}) {
      if (!host?.ownerDocument || typeof host.appendChild !== 'function') throw new TypeError('An empty host element is required.');
      this.host = host; this.document = host.ownerDocument;
      this.character = definition(options.character);
      this.size = Number(options.size || this.character.size || 96);
      this.duration = Number(options.duration ?? 700);
      this.motion = options.motion || 'auto';
      if (!['auto', 'full', 'reduce'].includes(this.motion)) throw new TypeError('Motion must be auto, full, or reduce.');
      const initial = this.character.states[options.pose] ? options.pose : 'idle';
      this._state = { ...this.character.states[initial] };
      this._pose = initial; this._targetPose = initial;
      this._transition = null; this._serial = 0; this._queued = null; this._scrubTrack = null;
      this._destroyed = false; this._loaded = false; this._manualPaused = false; this._offscreen = false;
      this._framesRendered = 0; this._images = {};
      this._assetController = new global.AbortController();
      this._media = global.matchMedia?.('(prefers-reduced-motion: reduce)');
      this.canvas = this.document.createElement('canvas');
      this.canvas.className = 'guide-rig-canvas';
      this.canvas.setAttribute('aria-hidden', 'true');
      this.host.appendChild(this.canvas);
      this.host.classList.add('guide-rig');
      this.host.setAttribute('role', 'img');
      this.host.setAttribute('aria-label', this.character.name + ', ' + (this.character.labels?.[initial] || initial));
      this._context = this.canvas.getContext('2d', { alpha: true });
      if (!this._context) throw new Error('Canvas2D is unavailable.');
      this.setSize(this.size);
      this._activityChanged = () => this._syncScheduling();
      this.document.addEventListener('visibilitychange', this._activityChanged);
      this._media?.addEventListener('change', this._activityChanged);
      if (global.IntersectionObserver) {
        this._observer = new global.IntersectionObserver(entries => {
          this._offscreen = !entries[0].isIntersecting; this._syncScheduling();
        }, { rootMargin: '32px' });
        this._observer.observe(this.host);
      }
      const base = options.baseUrl
        ? new URL(options.baseUrl.replace(/\/?$/, '/'), this.document.baseURI).href
        : this.document.baseURI;
      this.ready = Promise.all(Object.entries(this.character.assets || {}).map(async ([key, source]) => {
        const image = await loadImage(new URL(options.assetUrls?.[key] || source, base).href, this._assetController.signal);
        if (!this._destroyed) this._images[key] = image;
      })).then(() => {
        if (this._destroyed) return { status: 'destroyed', pose: this._pose };
        this._loaded = true; this._render();
        return { status: 'completed', pose: this._pose };
      });
      this.ready.catch(error => this._emit('guideerror', { error }));
    }

    get pose() { return this._pose; }
    get targetPose() { return this._targetPose; }
    get action() { return this._transition?.action || null; }
    get animating() { return Boolean(this._transition); }
    get paused() { return this._manualPaused; }
    get reducedMotion() { return this.motion === 'reduce' || (this.motion === 'auto' && Boolean(this._media?.matches)); }
    get inactive() { return Boolean(this.document.hidden || this._offscreen); }
    get stats() { return { active: Boolean(this._transition), scheduled: active.has(this), textures: Object.keys(this._images).length, framesRendered: this._framesRendered, poseImageLayers: 0 }; }

    _emit(type, detail) {
      if (!this._destroyed) this.host.dispatchEvent(new global.CustomEvent(type, { detail }));
    }
    _render() {
      if (!this._loaded || this._destroyed) return;
      const ctx = this._context, scale = this.canvas.width / 240;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.save(); ctx.scale(scale, scale); ctx.imageSmoothingEnabled = true;
      this.character.draw(ctx, this._state, this._images);
      ctx.restore(); this._framesRendered++;
    }
    _at(time) {
      const transition = this._transition;
      if (!transition) return { state: { ...this._state }, progress: 1, easedProgress: 1 };
      const clock = transition.pausedAt ?? time;
      const progress = transition.duration ? clamp((clock - transition.start) / transition.duration) : 1;
      const easedProgress = ease(progress);
      if (transition.track) return { ...sampleTrack(this.character, transition.track, progress, true), progress, easedProgress };
      return { state: blend(this.character, transition.from, transition.to, easedProgress), progress, easedProgress };
    }
    sample() { return this._at(now()).state; }
    _capture() {
      if (this._transition) this._state = this._at(now()).state;
    }
    _cancel(status = 'superseded') {
      this._capture(); unschedule(this);
      const previous = this._transition; this._transition = null; this._scrubTrack = null;
      previous?.resolve({ status, pose: this._pose, ...(previous.action ? { action: previous.action } : {}) });
      if (this._queued) { this._queued.resolve({ status, pose: this._pose }); this._queued = null; }
    }
    _tick(time) {
      if (!this._transition || this._destroyed) { unschedule(this); return; }
      const transition = this._transition;
      const frame = this._at(time);
      this._state = frame.state; this._render();
      this._emit('rigframe', { progress: frame.progress, easedProgress: frame.easedProgress, targetPose: this._targetPose,
        ...(transition.action ? { action: transition.action, segment: frame.segment, segmentProgress: frame.segmentProgress, easedSegmentProgress: frame.easedSegmentProgress } : {}) });
      if (frame.progress >= 1) this._complete(transition);
    }
    _complete(expected) {
      const transition = this._transition;
      if (!transition || (expected && transition !== expected)) return;
      this._state = { ...transition.to }; this._transition = null; unschedule(this);
      this._pose = transition.pose; this._targetPose = transition.pose;
      this.host.setAttribute('aria-label', this.character.name + ', ' + (this.character.labels?.[this._pose] || this._pose));
      const action = transition.action ? { action: transition.action } : {};
      this._emit('posechange', { pose: this._pose, fallback: transition.fallback, ...action });
      transition.resolve({ status: 'completed', pose: this._pose, fallback: transition.fallback, ...action });
    }
    _finishNow() {
      if (!this._transition) return;
      const transition = this._transition;
      this._state = { ...transition.to }; this._render();
      const frame = transition.track ? sampleTrack(this.character, transition.track, 1, true) : null;
      this._emit('rigframe', { progress: 1, easedProgress: 1, targetPose: this._targetPose,
        ...(transition.action ? { action: transition.action, segment: frame.segment, segmentProgress: 1, easedSegmentProgress: 1 } : {}) });
      this._complete(transition);
    }
    _syncScheduling() {
      if (this._destroyed || !this._transition) return;
      if (this.reducedMotion) { this._finishNow(); return; }
      if (this._manualPaused || this.inactive) {
        if (this._transition.pausedAt === null) {
          const time = now(); this._state = this._at(time).state;
          this._transition.pausedAt = time; this._render();
        }
        unschedule(this);
      } else {
        if (this._transition.pausedAt !== null) {
          this._transition.start += now() - this._transition.pausedAt;
          this._transition.pausedAt = null;
        }
        schedule(this);
      }
    }
    _request(state, pose, options = {}, fallback = false, action = null) {
      if (this._destroyed) return Promise.resolve({ status: 'destroyed', pose: this._pose });
      const serial = ++this._serial;
      this._cancel(); this._targetPose = pose;
      return new Promise(resolve => {
        const request = { resolve }; this._queued = request;
        this.ready.then(() => {
          if (this._destroyed || serial !== this._serial) return;
          this._queued = null;
          const track = action ? actionTrack(this.character, action, this._state) : null;
          if (track) track.frames[0].pose = this._pose;
          const duration = Math.max(0, Number(options.duration ?? track?.duration ?? this.duration) || 0);
          const same = Object.keys(this._state).every(key => Math.abs(this._state[key] - state[key]) < 1e-10);
          this._transition = { from: { ...this._state }, to: { ...state }, pose, fallback, action, track, start: now(), duration, pausedAt: null, resolve };
          if ((!track && same) || this.reducedMotion || duration === 0) { this._finishNow(); return; }
          this.host.setAttribute('aria-label', this.character.name + ', ' + (track ? track.label : 'transitioning to ' + (this.character.labels?.[pose] || pose)));
          this._render(); this._syncScheduling();
        }, error => {
          if (this._queued === request) { this._queued = null; this._targetPose = this._pose; resolve({ status: 'error', pose: this._pose, error }); }
        });
      });
    }
    setPose(id, options = {}) {
      const fallback = !Object.prototype.hasOwnProperty.call(this.character.states, String(id));
      const pose = fallback ? 'idle' : String(id);
      return this._request(this.character.states[pose], pose, options, fallback);
    }
    playAction(name, options = {}) {
      const track = actionTrack(this.character, name);
      return this._request(this.character.states[track.pose], track.pose, options, false, track.name);
    }
    setParameters(values, options = {}) {
      const target = this.sample();
      for (const [key, value] of Object.entries(values)) {
        if (!Object.prototype.hasOwnProperty.call(target, key) || !Number.isFinite(value)) throw new TypeError('Unknown or nonnumeric rig channel: ' + key);
        target[key] = value;
      }
      return this._request(target, this._targetPose, options);
    }
    setGaze(x, y, options = {}) {
      const state = this.sample();
      const psychic = state.psychic > 0.5 && 'psychicGazeX' in state;
      return this.setParameters({ [psychic ? 'psychicGazeX' : 'gazeX']: clamp(Number(x) || 0, -1, 1), [psychic ? 'psychicGazeY' : 'gazeY']: clamp(Number(y) || 0, -1, 1) }, { duration: 250, ...options });
    }
    scrub(from, to, progress) {
      if (this._destroyed) return;
      ++this._serial; this._cancel();
      const t = clamp(Number(progress) || 0);
      this._state = sample(this.character, from, to, t);
      this._targetPose = this.character.states[to] ? to : 'idle';
      if (t === 0) this._pose = this.character.states[from] ? from : 'idle';
      if (t === 1) this._pose = this._targetPose;
      this._render();
      this.host.setAttribute('aria-label', `${this.character.name}, ${Math.round(t * 100)} percent between ${from} and ${to}`);
      return { ...this._state };
    }
    scrubAction(name, progress, options = {}) {
      if (this._destroyed) return;
      const priorTrack = this._transition?.action === String(name) ? this._transition.track : this._scrubTrack?.name === String(name) ? this._scrubTrack : null;
      const track = options.from === undefined && priorTrack ? priorTrack : actionTrack(this.character, name, options.from);
      ++this._serial; this._cancel();
      this._scrubTrack = track;
      const t = clamp(Number(progress) || 0);
      this._state = sampleTrack(this.character, track, t, options.eased !== false).state;
      this._targetPose = track.pose;
      if (t === 0) this._pose = track.frames[0].pose;
      if (t === 1) this._pose = track.pose;
      this._render();
      this.host.setAttribute('aria-label', `${this.character.name}, ${Math.round(t * 100)} percent through ${track.label}`);
      return { ...this._state };
    }
    pause() { this._manualPaused = true; this._syncScheduling(); return this; }
    resume() { this._manualPaused = false; this._syncScheduling(); return this; }
    setMotion(value) {
      if (!['auto', 'full', 'reduce'].includes(value)) throw new TypeError('Motion must be auto, full, or reduce.');
      this.motion = value; this._syncScheduling(); return this;
    }
    setSize(size) {
      if (!Number.isFinite(size) || size <= 0) throw new TypeError('Size must be positive.');
      this.size = size;
      // Presentation scale changes the native character's display footprint,
      // keeping the complete authored view visible. Scene wrappers omit this
      // metadata and size their actors within their own fixed scene viewport.
      const factor = Number(this.character.presentationScale);
      const displaySize = size * (Number.isFinite(factor) && factor > 0 ? factor : 1);
      const ratio = Math.min(3, Math.max(1, global.devicePixelRatio || 1));
      this.canvas.width = this.canvas.height = Math.ceil(displaySize * ratio);
      this.canvas.style.width = this.canvas.style.height = displaySize + 'px';
      this.host.style.width = this.host.style.height = displaySize + 'px';
      this._render(); return this;
    }
    destroy() {
      if (this._destroyed) return;
      ++this._serial; this._cancel('destroyed'); this._destroyed = true;
      this._assetController.abort();
      this._images = {}; this._observer?.disconnect();
      this.document.removeEventListener('visibilitychange', this._activityChanged);
      this._media?.removeEventListener('change', this._activityChanged);
      this.canvas.remove(); this.host.classList.remove('guide-rig');
      this.host.removeAttribute('role'); this.host.removeAttribute('aria-label');
    }
  }

  const api = { Player, mix, ease, sample, sampleAction, version: '2.3.1', get scheduledPlayers() { return active.size; } };
  global.GuideRig = Object.freeze(api);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
