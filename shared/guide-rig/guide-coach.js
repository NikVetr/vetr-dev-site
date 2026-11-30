/* Optional website coordination for the native Canvas tutorial guides. */
(function (global) {
  'use strict';
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const area = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const rect = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height });
  const directions = ['right', 'down-right', 'down', 'down-left', 'left', 'up-left', 'up', 'up-right'];
  const directionTo = (x, y) => directions[(Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8];
  const request = fn => global.requestAnimationFrame ? global.requestAnimationFrame(fn) : global.setTimeout(fn, 16);
  const cancel = id => global.cancelAnimationFrame ? global.cancelAnimationFrame(id) : global.clearTimeout(id);
  const positionedContainers = new WeakMap();

  class Coach {
    constructor(options = {}) {
      this.document = options.container?.ownerDocument || options.target?.ownerDocument || global.document;
      this.container = options.container || this.document.body;
      if (!this.container?.appendChild || !global.GuideRig || !global.GuideBehaviors) throw new TypeError('A document, GuideRig, and GuideBehaviors are required.');
      this.size = Math.max(80, Number(options.size) || 160);
      this.gap = Math.max(0, Number(options.gap ?? 12));
      this.avoid = options.avoid || [];
      this.preferredPlacement = options.placement || 'auto';
      this.target = options.target || null;
      this.placement = null;
      this.status = 'ready';
      this._serial = 0; this._frame = null; this._destroyed = false; this._trackingPoint = false; this._hintTarget = null; this._hintOffered = false;
      this._cancelOperation = null; this._fixed = this.container === this.document.body;
      this._hidden = false; this._layoutHidden = false; this._animation = null;
      this._positionRecord = null;
      if (!this._fixed) {
        let record = positionedContainers.get(this.container);
        if (!record && global.getComputedStyle?.(this.container).position === 'static') {
          record = { count: 0, original: this.container.style.position || '' };
          positionedContainers.set(this.container, record); this.container.style.position = 'relative';
        }
        if (record) { record.count++; this._positionRecord = record; }
      }
      this.host = this.document.createElement('div'); this.host.className = 'guide-coach';
      Object.assign(this.host.style, { position: this._fixed ? 'fixed' : 'absolute', pointerEvents: 'none', zIndex: String(options.zIndex ?? 10), left: '0px', top: '0px' });
      this.container.appendChild(this.host);
      this.definition = global.GuideBehaviors.createDefinition(options.character || 'monte');
      this.player = new global.GuideRig.Player(this.host, { character: this.definition, size: this.size, motion: options.motion || 'auto' });
      // The application supplies the actual instructions and status in text.
      this.host.setAttribute('aria-hidden', 'true');
      this._requestLayout = () => {
        if (this._destroyed || this._frame !== null) return;
        this._frame = request(() => { this._frame = null; this.update(); });
      };
      this._poseChanged = () => { if (this._trackingPoint) this._requestLayout(); };
      global.addEventListener('resize', this._requestLayout);
      global.addEventListener('scroll', this._requestLayout, true);
      this.host.addEventListener('posechange', this._poseChanged);
      this._observer = global.ResizeObserver ? new global.ResizeObserver(this._requestLayout) : null;
      this._observer?.observe(this.container);
      if (this.target) this._observer?.observe(this.target);
      this.ready = this.player.ready.then(result => { if (!this._destroyed) this.update(); return result; });
      this.update();
    }

    _start(status) {
      ++this._serial;
      this._cancelOperation?.({ canceled: 'superseded' }); this._cancelOperation = null;
      this._trackingPoint = false;
      this._hintOffered = false;
      this._hidden = false; this.status = status;
      this.host.hidden = this._layoutHidden;
      this.player.resume();
      return this._serial;
    }

    _setTarget(target) {
      if (!target || typeof target.getBoundingClientRect !== 'function') throw new TypeError('A measurable page element is required.');
      if (target !== this.target) {
        if (this.target) this._observer?.unobserve?.(this.target);
        this.target = target; this.placement = null; this._observer?.observe(target);
      }
    }

    async _animate(method, name, options = {}) {
      const animation = { method, name, finish: null };
      this._animation = animation;
      try {
        const result = await this.player[method](name, this._layoutHidden ? { ...options, duration: 0 } : options);
        // If layout hid this guide, its zero-duration replacement completes
        // the same command. The application never waits on an offscreen cue.
        return animation.finish ? await animation.finish : result;
      } finally {
        if (this._animation === animation) this._animation = null;
      }
    }

    update() {
      if (this._destroyed || typeof this.container.getBoundingClientRect !== 'function') return null;
      const viewport = rect(0, 0, Number(global.innerWidth) || this.document.documentElement?.clientWidth || 1024, Number(global.innerHeight) || this.document.documentElement?.clientHeight || 768);
      const container = this.container.getBoundingClientRect();
      const bounds = this._fixed ? viewport : rect(Math.max(viewport.left, container.left), Math.max(viewport.top, container.top), Math.max(0, Math.min(viewport.right, container.right) - Math.max(viewport.left, container.left)), Math.max(0, Math.min(viewport.bottom, container.bottom) - Math.max(viewport.top, container.top)));
      const size = Math.min(this.size, Math.max(80, bounds.width - 16), Math.max(80, bounds.height - 16));
      if (Math.abs(this.player.size - size) > .1) this.player.setSize(size);
      let target = this.target?.getBoundingClientRect?.();
      if (this.target?.isConnected === false || (target && (!target.width || !target.height))) target = null;
      const avoid = [];
      for (const item of this.container.querySelectorAll?.('button,input,select,textarea,a[href],[contenteditable="true"]') || []) {
        if (item === this.host || item === this.target || item.hidden || typeof item.getBoundingClientRect !== 'function') continue;
        const box = item.getBoundingClientRect(); if (box.width && box.height) avoid.push(box);
      }
      if (target) avoid.unshift(rect(target.left - this.gap / 2, target.top - this.gap / 2, target.width + this.gap, target.height + this.gap));
      let anchor = target;
      for (const item of this.avoid) {
        const box = item?.getBoundingClientRect?.();
        if (!box || !box.width || !box.height) continue;
        avoid.push(box);
        if (target && area(box, target)) {
          anchor = { left: Math.min(anchor.left, box.left), top: Math.min(anchor.top, box.top), right: Math.max(anchor.right, box.right), bottom: Math.max(anchor.bottom, box.bottom) };
        }
      }
      const cx = target ? (target.left + target.right) / 2 : bounds.left + size / 2 + 8;
      const cy = target ? (target.top + target.bottom) / 2 : bounds.bottom - size / 2 - 8;
      let candidates = target ? [
        ['left', anchor.left - size - this.gap, cy - size * .55],
        ['right', anchor.right + this.gap, cy - size * .55],
        ['above', cx - size / 2, anchor.top - size - this.gap],
        ['below', cx - size / 2, anchor.bottom + this.gap],
        ['upper-left', anchor.left - size - this.gap, anchor.top - size - this.gap],
        ['upper-right', anchor.right + this.gap, anchor.top - size - this.gap],
        ['lower-left', anchor.left - size - this.gap, anchor.bottom + this.gap],
        ['lower-right', anchor.right + this.gap, anchor.bottom + this.gap]
      ] : [['rest', bounds.left + 8, bounds.bottom - size - 8]];
      if (this.preferredPlacement !== 'auto') candidates.sort((a, b) => Number(b[0] === this.preferredPlacement) - Number(a[0] === this.preferredPlacement));
      const measured = candidates.map(([side, x, y], index) => {
        const left = clamp(x, bounds.left + 4, Math.max(bounds.left + 4, bounds.right - size - 4));
        const top = clamp(y, bounds.top + 4, Math.max(bounds.top + 4, bounds.bottom - size - 4));
        const box = rect(left, top, size, size);
        const overlap = avoid.reduce((n, item) => n + area(box, item), 0);
        return { ...box, side, overlap, score: overlap * 100 + Math.abs(left - x) + Math.abs(top - y) + index * .1 };
      }).sort((a, b) => a.score - b.score);
      const best = measured[0], previous = measured.find(candidate => candidate.side === this.placement?.side);
      // A few pixels of extra clearance are preferable to hopping across a
      // control whenever rounding or a small resize changes a near tie.
      const previousFits = previous && previous.left >= bounds.left && previous.top >= bounds.top && previous.right <= bounds.right && previous.bottom <= bounds.bottom;
      const chosen = previousFits && previous.overlap <= .5 && best.overlap <= .5 && previous.score <= best.score + 12 ? previous : best;
      const direction = target ? directionTo(cx - (chosen.left + size / 2), cy - (chosen.top + size * .55)) : 'right';
      this.placement = { ...chosen, direction, target: target ? { left: target.left, top: target.top, width: target.width, height: target.height } : null, bounds };
      // A narrow or crowded layout can temporarily hide the illustration;
      // instructions and all real controls remain available.
      this._layoutHidden = bounds.width < 88 || bounds.height < 88 || chosen.overlap > .5 || Boolean(this.target && !target) || Boolean(target && !area(target, bounds));
      this.host.hidden = this._hidden || this._layoutHidden;
      const animation = this._animation;
      if (this._layoutHidden && animation && !animation.finish) {
        // Public player requests preserve manual pause and the motion setting.
        // Replacing a hidden request also settles an already queued animation.
        animation.finish = this.player[animation.method](animation.name, { duration: 0 });
      }
      const x = this._fixed ? chosen.left : chosen.left - container.left + (this.container.scrollLeft || 0) - (this.container.clientLeft || 0);
      const y = this._fixed ? chosen.top : chosen.top - container.top + (this.container.scrollTop || 0) - (this.container.clientTop || 0);
      this.host.style.left = x + 'px'; this.host.style.top = y + 'px';
      if (this._trackingPoint && !this.player.animating && this._pointDirection !== direction) {
        const pose = this.definition.actions['point-' + direction]?.keyframes.at(-1).pose;
        if (pose) { this._pointDirection = direction; this._animate('setPose', pose, { duration: 180 }); }
      }
      return this.placement;
    }

    async play(action, options = {}) {
      if (this._destroyed) return { status: 'destroyed' };
      if (!this.definition.actions[action]) throw new TypeError('Unknown tutorial action: ' + action);
      const token = this._start(action);
      this.update();
      const result = await this._animate('playAction', action, options);
      if (token !== this._serial || this._destroyed) return { status: this._destroyed ? 'destroyed' : 'superseded' };
      this.status = result.status === 'completed' ? action : result.status;
      return result;
    }

    async pointTo(target, options = {}) {
      if (this._destroyed) return { status: 'destroyed' };
      this._setTarget(target);
      if (options.placement && options.placement !== this.preferredPlacement) {
        this.preferredPlacement = options.placement; this.placement = null;
      }
      const token = this._start('pointing');
      this.update(); this._trackingPoint = true;
      const direction = this.placement?.direction || 'right';
      this._pointDirection = direction;
      const result = await this._animate('playAction', 'point-' + direction, options);
      if (token !== this._serial || this._destroyed) return { status: this._destroyed ? 'destroyed' : 'superseded' };
      this.status = 'pointing'; this.update();
      return { ...result, direction: this.placement?.direction || direction };
    }

    wait() { return this.play('wait'); }

    async offerHint(target = this.target, options = {}) {
      if (target) this._setTarget(target);
      const result = await this.play('hint', options);
      if (result.status === 'completed') { this._hintOffered = true; this._hintTarget = target; this.status = 'hint-offered'; }
      return result;
    }

    acceptHint() {
      if (!this._hintOffered) return Promise.resolve({ status: this._destroyed ? 'destroyed' : 'unavailable' });
      return this._hintTarget ? this.pointTo(this._hintTarget) : this.play('present-right');
    }

    async working(operation) {
      if (!operation || typeof operation.then !== 'function') throw new TypeError('Pass the real operation promise to working().');
      if (this._destroyed) return { status: 'destroyed' };
      const token = this._start('working');
      this.update();
      this._animate('playAction', 'working');
      const canceled = new Promise(resolve => { this._cancelOperation = resolve; });
      const settled = Promise.resolve(operation).then(value => ({ ok: true, value }), error => ({ ok: false, error }));
      const outcome = await Promise.race([settled, canceled]);
      if (outcome.canceled) return { status: outcome.canceled };
      if (token !== this._serial || this._destroyed) return { status: this._destroyed ? 'destroyed' : 'superseded' };
      this._cancelOperation = null;
      const animation = await this._animate('playAction', outcome.ok ? 'acknowledge' : 'correct');
      if (token !== this._serial || this._destroyed) return { status: this._destroyed ? 'destroyed' : 'superseded' };
      this.status = outcome.ok ? 'completed' : 'error';
      return outcome.ok ? { status: 'completed', value: outcome.value, animation } : { status: 'error', error: outcome.error, animation };
    }

    async show({ target } = {}) {
      if (this._destroyed) return { status: 'destroyed' };
      if (target) this._setTarget(target);
      this._start('ready'); this.update(); return this._animate('setPose', 'idle', { duration: 0 });
    }

    async dismiss({ animate = true, wave = true, duration } = {}) {
      if (this._destroyed) return { status: 'destroyed' };
      if (this._hidden) return { status: 'completed', pose: 'hidden' };
      const token = this._start('leaving');
      this.update();
      const timing = !animate ? { duration: 0 } : duration !== undefined ? { duration } : wave ? {} : { duration: 240 };
      const result = await this._animate(wave ? 'playAction' : 'setPose', wave ? 'farewell' : 'hidden', timing);
      if (token === this._serial && !this._destroyed && result.status === 'completed') {
        this._hidden = true; this.host.hidden = true; this.status = 'hidden';
      }
      return result;
    }

    pause() { this.player.pause(); return this; }
    resume() { this.player.resume(); return this; }
    setMotion(value) { this.player.setMotion(value); return this; }
    destroy() {
      if (this._destroyed) return;
      ++this._serial; this._destroyed = true; this.status = 'destroyed';
      this._cancelOperation?.({ canceled: 'destroyed' }); this._cancelOperation = null;
      if (this._frame !== null) cancel(this._frame); this._frame = null;
      global.removeEventListener('resize', this._requestLayout);
      global.removeEventListener('scroll', this._requestLayout, true);
      this.host.removeEventListener('posechange', this._poseChanged);
      this._observer?.disconnect(); this.player.destroy(); this.host.remove();
      if (this._positionRecord && --this._positionRecord.count === 0) {
        if (this.container.style.position === 'relative') this.container.style.position = this._positionRecord.original;
        positionedContainers.delete(this.container);
      }
    }
  }
  global.GuideCoach = Object.freeze({ Coach, create: options => new Coach(options), version: '1.1.0' });
})(typeof window !== 'undefined' ? window : globalThis);
