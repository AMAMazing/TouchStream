(() => {
  const TS = (globalThis.__TouchStream = globalThis.__TouchStream || {});
  const C = TS.GESTURE_CONSTANTS;

  const PLAYER_CONTAINER_SELECTORS = [
    '.html5-video-player',
    '#movie_player',
    '.watch-video',
    '[data-uia="player"]',
    '.NFPlayer',
    '.video-js',
    '.plyr',
    '.shaka-video-container',
    '.video-player__container',
    '.video-player',
    '.vp-player-layout',
    '.webPlayerUIContainer',
    '.atvwebplayersdk-player-container',
    '.btm-media-client-element',
    '.jwplayer',
    '.art-video-player',
    '.dplayer',
    '.bpx-player-container',
    '[data-testid="player"]',
    '.player-container'
  ].join(',');

  const PULSE_OFFSETS = [
    [0, 0],
    [4, 2],
    [-3, 3],
    [3, -2]
  ];

  class PlayerControlsRevealer {
    constructor() {
      this.internalEvents = new WeakSet();
      this.activeVideo = null;
      this.activeContainer = null;
      this.activeTargets = [];
      this.pulseStep = 0;
      this.rafId = null;
      this.keepAliveTimer = null;
      this.releaseTimer = null;
      this.fallbackTimer = null;
      this.appliedFallbacks = [];
    }

    setInternalEvents(weakSet) {
      if (weakSet instanceof WeakSet) {
        this.internalEvents = weakSet;
      }
    }

    reveal(video, options = {}) {
      if (!video || !video.isConnected) return;

      const durationMs = options.durationMs || C.CONTROLS_HIDE_DELAY_MS;
      if (this.activeVideo && this.activeVideo !== video) {
        this.release(this.activeVideo, { dismiss: false });
      }

      this._clearTimers();
      this.activeVideo = video;
      this.activeContainer = this._findPlayerContainer(video);

      this._dispatchWakeSequence(video, this.activeContainer, true);

      if (video.controls && !this.activeContainer) {
        this._focusNativeVideoSafely(video);
      }

      this.fallbackTimer = setTimeout(() => {
        this.fallbackTimer = null;
        if (this.activeVideo === video && video.isConnected) {
          this._applyFallbackIfStillHidden(this.activeContainer);
        }
      }, 120);

      if (durationMs >= 2000) {
        const pulseDelay = Math.min(1250, Math.floor(durationMs * 0.42));
        this.keepAliveTimer = setTimeout(() => {
          this.keepAliveTimer = null;
          if (this.activeVideo === video && video.isConnected) {
            this._dispatchWakeSequence(video, this.activeContainer, false);
          }
        }, pulseDelay);
      }

      this.releaseTimer = setTimeout(() => {
        this.releaseTimer = null;
        if (this.activeVideo === video) {
          this.release(video, { dismiss: false });
        }
      }, durationMs);
    }

    keepAlive(video, options = {}) {
      if (!video || !video.isConnected) return;
      const durationMs = options.durationMs || C.CONTROLS_HIDE_DELAY_MS;
      this.reveal(video, { durationMs });
    }

    release(video = null, options = {}) {
      if (video && this.activeVideo && this.activeVideo !== video) return;

      this._clearTimers();

      const targetVideo = this.activeVideo;
      const container = this.activeContainer;
      const targets = this.activeTargets.slice();

      this.activeVideo = null;
      this.activeContainer = null;
      this.activeTargets = [];

      if (options.preserveFallbacks) {
        this.appliedFallbacks = [];
      } else {
        this._restoreFallbacks();
      }

      if (options.dismiss && targetVideo && targetVideo.isConnected) {
        this._dispatchLeaveSequence(targetVideo, container, targets);
      }
    }

    releaseAll() {
      this.release(null, { dismiss: false });
    }

    _clearTimers() {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.keepAliveTimer) {
        clearTimeout(this.keepAliveTimer);
        this.keepAliveTimer = null;
      }
      if (this.releaseTimer) {
        clearTimeout(this.releaseTimer);
        this.releaseTimer = null;
      }
      if (this.fallbackTimer) {
        clearTimeout(this.fallbackTimer);
        this.fallbackTimer = null;
      }
    }

    _findPlayerContainer(video) {
      if (!video || typeof video.closest !== 'function') return null;
      try {
        const known = video.closest(PLAYER_CONTAINER_SELECTORS);
        if (known && known !== document.body && known !== document.documentElement) {
          return known;
        }
      } catch {
        // Ignore selector errors
      }

      const vRect = video.getBoundingClientRect();
      if (vRect.width <= 0 || vRect.height <= 0) return null;

      let cur = video.parentElement;
      let candidate = null;
      for (let depth = 0; depth < 6 && cur; depth++) {
        if (cur === document.body || cur === document.documentElement) break;
        const r = cur.getBoundingClientRect();
        const fitsBounds =
          r.width >= vRect.width * 0.9 &&
          r.height >= vRect.height * 0.9 &&
          r.width <= vRect.width * 1.4 &&
          r.height <= vRect.height * 1.4;
        if (!fitsBounds) break;

        const hint = `${cur.id || ''} ${typeof cur.className === 'string' ? cur.className : ''}`;
        if (/player|video|media|controls/i.test(hint) || cur.getAttribute('role') === 'application') {
          candidate = cur;
        }
        cur = cur.parentElement;
      }
      return candidate;
    }

    _isSafeHoverTarget(el, video, container) {
      if (!el || !(el instanceof Element)) return false;
      if (el === document.body || el === document.documentElement) return false;
      if (
        el.id === 'touchstream-root' ||
        el.id === 'touchstream-dimmer' ||
        el.hasAttribute('data-ts-control')
      ) {
        return false;
      }
      if (el.closest && el.closest('[role="dialog"], dialog, [aria-modal="true"]')) {
        return false;
      }
      try {
        if (el.matches(TS.INTERACTIVE_SELECTORS)) return false;
      } catch {
        // Ignore selector match errors
      }
      if (el === video) return true;
      if (container && container.contains(el)) return true;

      const vRect = video.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      return (
        eRect.width >= vRect.width * 0.5 &&
        eRect.height >= vRect.height * 0.5 &&
        eRect.left <= vRect.right &&
        eRect.right >= vRect.left &&
        eRect.top <= vRect.bottom &&
        eRect.bottom >= vRect.top
      );
    }

    _collectTargets(video, container, x, y) {
      const targets = [];
      const addUnique = (el) => {
        if (el && el.isConnected && !targets.includes(el)) {
          targets.push(el);
        }
      };

      if (typeof document.elementsFromPoint === 'function') {
        const stack = document.elementsFromPoint(x, y);
        for (const el of stack) {
          if (this._isSafeHoverTarget(el, video, container)) {
            addUnique(el);
            break;
          }
        }
      }

      addUnique(video);
      if (container) {
        const alreadyContained = targets.some((t) => container.contains(t));
        if (!alreadyContained) {
          addUnique(container);
        }
      }

      return targets;
    }

    _getBasePoint(video) {
      const rect = video.getBoundingClientRect();
      const x = TS.clamp(rect.left + rect.width * 0.5, 16, Math.max(16, window.innerWidth - 16));
      const y = TS.clamp(rect.top + rect.height * 0.5, 16, Math.max(16, window.innerHeight - 16));
      return { x, y };
    }

    _dispatchWakeSequence(video, container, includeEnter) {
      const base = this._getBasePoint(video);
      const offsetA = PULSE_OFFSETS[this.pulseStep % PULSE_OFFSETS.length];
      this.pulseStep = (this.pulseStep + 1) % PULSE_OFFSETS.length;
      const offsetB = PULSE_OFFSETS[this.pulseStep % PULSE_OFFSETS.length];
      this.pulseStep = (this.pulseStep + 1) % PULSE_OFFSETS.length;

      const x1 = base.x + offsetA[0];
      const y1 = base.y + offsetA[1];
      const x2 = base.x + offsetB[0];
      const y2 = base.y + offsetB[1];
      const dx = x2 - x1 || 2;
      const dy = y2 - y1 || 1;

      const targets = this._collectTargets(video, container, x1, y1);
      this.activeTargets = targets;

      if (includeEnter) {
        const enterTargets = container ? [container, ...targets] : targets;
        const seen = new Set();
        for (const t of enterTargets) {
          if (!t || !t.isConnected || seen.has(t)) continue;
          seen.add(t);
          this._emitPointerEvent(t, 'pointerenter', x1, y1, false);
          this._emitMouseEvent(t, 'mouseenter', x1, y1, 0, 0, false);
        }
        for (const t of targets) {
          this._emitPointerEvent(t, 'pointerover', x1, y1, true);
          this._emitMouseEvent(t, 'mouseover', x1, y1, 0, 0, true);
        }
      }

      for (const t of targets) {
        this._emitPointerEvent(t, 'pointermove', x1, y1, true);
        this._emitMouseEvent(t, 'mousemove', x1, y1, dx, dy, true);
      }

      // Second frame with distinct coordinates satisfies delta-checking players (e.g., YouTube, Netflix)
      this.rafId = requestAnimationFrame(() => {
        this.rafId = null;
        if (this.activeVideo !== video || !video.isConnected) return;
        for (const t of targets) {
          if (!t.isConnected) continue;
          this._emitPointerEvent(t, 'pointermove', x2, y2, true);
          this._emitMouseEvent(t, 'mousemove', x2, y2, dx, dy, true);
        }
      });
    }

    _dispatchLeaveSequence(video, container, targets) {
      const rect = video.getBoundingClientRect();
      const outX = Math.max(0, rect.left - 8);
      const outY = Math.max(0, rect.top - 8);

      const all = container ? [container, ...targets, video] : [...targets, video];
      const seen = new Set();
      for (const t of all) {
        if (!t || !t.isConnected || seen.has(t)) continue;
        seen.add(t);
        this._emitPointerEvent(t, 'pointerout', outX, outY, true);
        this._emitMouseEvent(t, 'mouseout', outX, outY, 0, 0, true);
        this._emitPointerEvent(t, 'pointerleave', outX, outY, false);
        this._emitMouseEvent(t, 'mouseleave', outX, outY, 0, 0, false);
      }
    }

    _emitPointerEvent(target, type, x, y, bubbles) {
      if (!target || typeof PointerEvent !== 'function') return;
      try {
        const evt = new PointerEvent(type, {
          bubbles,
          cancelable: false,
          composed: true,
          view: window,
          clientX: x,
          clientY: y,
          screenX: x,
          screenY: y,
          button: -1,
          buttons: 0,
          pointerId: 1,
          pointerType: 'mouse',
          isPrimary: true,
          width: 1,
          height: 1,
          pressure: 0
        });
        this.internalEvents.add(evt);
        target.dispatchEvent(evt);
      } catch {
        // Ignore synthetic event errors
      }
    }

    _emitMouseEvent(target, type, x, y, dx, dy, bubbles) {
      if (!target || typeof MouseEvent !== 'function') return;
      try {
        const evt = new MouseEvent(type, {
          bubbles,
          cancelable: false,
          composed: true,
          view: window,
          clientX: x,
          clientY: y,
          screenX: x,
          screenY: y,
          movementX: dx,
          movementY: dy,
          button: 0,
          buttons: 0
        });
        this.internalEvents.add(evt);
        target.dispatchEvent(evt);
      } catch {
        // Ignore synthetic event errors
      }
    }

    _focusNativeVideoSafely(video) {
      try {
        const active = document.activeElement;
        if (
          active &&
          (active.tagName === 'INPUT' ||
            active.tagName === 'TEXTAREA' ||
            active.isContentEditable)
        ) {
          return;
        }
        if (typeof video.focus === 'function') {
          video.focus({ preventScroll: true });
        }
      } catch {
        // Ignore focus errors
      }
    }

    _applyFallbackIfStillHidden(container) {
      if (!container || !container.isConnected) return;

      if (container.classList.contains('html5-video-player') && container.classList.contains('ytp-autohide')) {
        container.classList.remove('ytp-autohide');
        this.appliedFallbacks.push(() => {
          if (container.isConnected) container.classList.add('ytp-autohide');
        });
        return;
      }

      if (container.classList.contains('video-js') && container.classList.contains('vjs-user-inactive')) {
        container.classList.remove('vjs-user-inactive');
        container.classList.add('vjs-user-active');
        this.appliedFallbacks.push(() => {
          if (container.isConnected) {
            container.classList.remove('vjs-user-active');
            container.classList.add('vjs-user-inactive');
          }
        });
        return;
      }

      if (container.classList.contains('plyr') && container.classList.contains('plyr--hide-controls')) {
        container.classList.remove('plyr--hide-controls');
        this.appliedFallbacks.push(() => {
          if (container.isConnected) container.classList.add('plyr--hide-controls');
        });
        return;
      }

      const shakaControls = container.querySelector?.('.shaka-controls-container');
      if (shakaControls && !shakaControls.hasAttribute('shown')) {
        shakaControls.setAttribute('shown', 'true');
        this.appliedFallbacks.push(() => {
          if (shakaControls.isConnected) shakaControls.removeAttribute('shown');
        });
      }
    }

    _restoreFallbacks() {
      const list = this.appliedFallbacks.splice(0);
      for (const restore of list) {
        try {
          restore();
        } catch {
          // Ignore restore errors
        }
      }
    }

    destroy() {
      this.releaseAll();
    }
  }

  TS.PlayerControlsRevealer = PlayerControlsRevealer;
})();