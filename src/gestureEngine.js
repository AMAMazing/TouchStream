(() => {
  const TS = (globalThis.__TouchStream = globalThis.__TouchStream || {});
  const C = TS.GESTURE_CONSTANTS;

  const NETFLIX_SEEK_SELECTORS = Object.freeze({
    backward: [
      '#netflix-rewind-10',
      'button[data-uia="control-back10"]',
      '[data-uia="control-back10"]',
      'button[data-uia="control-seek-back-10"]',
      'button[title*="Rewind 10" i]',
      'button[aria-label*="Seek Back" i]',
      'button[aria-label*="Back 10" i]',
      'button[aria-label*="Rewind 10" i]'
    ],
    forward: [
      '#netflix-forward-10',
      'button[data-uia="control-forward10"]',
      '[data-uia="control-forward10"]',
      'button[data-uia="control-seek-forward-10"]',
      'button[title*="Forward 10" i]',
      'button[aria-label*="Seek Forward" i]',
      'button[aria-label*="Forward 10" i]'
    ]
  });

  class GestureEngine {
    constructor({
      settingsManager,
      videoDetector,
      brightnessController,
      hudOverlay,
      playerControlsRevealer,
      netflixLivestreamFixer
    }) {
      this.settingsManager = settingsManager;
      this.videoDetector = videoDetector;
      this.brightnessController = brightnessController;
      this.hudOverlay = hudOverlay;
      this.playerControlsRevealer = playerControlsRevealer || null;
      this.netflixLivestreamFixer = netflixLivestreamFixer || null;

      this.session = null;
      this.lastSideTap = null;
      this.pendingSingleTapTimer = null;
      this.isDispatchingInternalClick = false;
      this.suppressEventsUntil = 0;
      this.lastTouchAt = 0;
      this.lastTouchPointerId = null;
      this.lastTouchTarget = null;
      this.internalEvents = new WeakSet();
      this.playerControlsRevealer?.setInternalEvents(this.internalEvents);

      this._onTouchStart = this._handleTouchStart.bind(this);
      this._onTouchMove = this._handleTouchMove.bind(this);
      this._onTouchEnd = this._handleTouchEnd.bind(this);
      this._onTouchCancel = this._handleTouchCancel.bind(this);
      this._onPointerDown = this._handlePointerDown.bind(this);
      this._onSuppressableEvent = this._handleSuppressableEvent.bind(this);
      this._onContextMenu = this._handleContextMenu.bind(this);
    }

    init() {
      window.addEventListener('touchstart', this._onTouchStart, { capture: true, passive: false });
      window.addEventListener('touchmove', this._onTouchMove, { capture: true, passive: false });
      window.addEventListener('touchend', this._onTouchEnd, { capture: true, passive: false });
      window.addEventListener('touchcancel', this._onTouchCancel, { capture: true, passive: false });

      window.addEventListener('pointerdown', this._onPointerDown, { capture: true, passive: false });
      window.addEventListener('pointermove', this._onSuppressableEvent, { capture: true, passive: false });
      window.addEventListener('pointerup', this._onSuppressableEvent, { capture: true, passive: false });
      window.addEventListener('mousedown', this._onSuppressableEvent, { capture: true, passive: false });
      window.addEventListener('mouseup', this._onSuppressableEvent, { capture: true, passive: false });
      window.addEventListener('click', this._onSuppressableEvent, { capture: true, passive: false });
      window.addEventListener('dblclick', this._onSuppressableEvent, { capture: true, passive: false });
      window.addEventListener('contextmenu', this._onContextMenu, { capture: true, passive: false });
    }

    _clearPendingSingleTap() {
      if (this.pendingSingleTapTimer !== null) {
        clearTimeout(this.pendingSingleTapTimer);
        this.pendingSingleTapTimer = null;
      }
    }

    _scheduleSingleTap(video, tapTime) {
      this._clearPendingSingleTap();
      this.pendingSingleTapTimer = setTimeout(() => {
        this.pendingSingleTapTimer = null;
        if (!this.settingsManager.isEnabledForCurrentSite()) return;
        if (!video || !video.isConnected) return;
        if (this.session) return;
        const currentSettings = this.settingsManager.current;
        if (!currentSettings.centerTapPlayPause) return;
        if (this.lastSideTap && this.lastSideTap.time === tapTime && !this.lastSideTap.seeking) {
          this.lastSideTap = null;
        }
        this._handleCenterTap(video, currentSettings);
      }, C.DOUBLE_TAP_WINDOW_MS);
    }

    _isShieldedAtPoint(event, clientX, clientY) {
      if (!this.settingsManager.isEnabledForCurrentSite()) return false;
      const settings = this.settingsManager.current;
      if (!settings.blockVideoTouchThrough) return false;
      const video = this.videoDetector.findVideoAtPoint(clientX, clientY, settings);
      if (!video) return false;
      const rect = video.getBoundingClientRect();
      return this.videoDetector.isPointInShieldedMediaArea(event, rect, clientX, clientY);
    }

    _handlePointerDown(event) {
      if (this.isDispatchingInternalClick || this.internalEvents.has(event)) return;
      if (this.hudOverlay.isEventFromControls(event)) return;
      if (event.pointerType !== 'touch') return;

      this.lastTouchPointerId = event.pointerId;
      this.lastTouchTarget = event.target;
      this.lastTouchAt = Date.now();

      if (this._isShieldedAtPoint(event, event.clientX, event.clientY)) {
        event.stopImmediatePropagation();
      }
    }

    _handleTouchStart(event) {
      this._clearPendingSingleTap();
      if (this.hudOverlay.isEventFromControls(event)) return;

      this.lastTouchAt = Date.now();

      if (!this.settingsManager.isEnabledForCurrentSite()) {
        this.session = null;
        return;
      }

      // Multi-touch (pinch-zoom, two-finger scroll) immediately yields to browser/site
      if (event.touches.length !== 1) {
        if (this.session?.mode === 'sliding') {
          this.hudOverlay.hideSliderSoon(250);
        }
        this.lastSideTap = null;
        this.session = null;
        return;
      }

      const touch = event.touches[0];
      const settings = this.settingsManager.current;
      const video = this.videoDetector.findVideoAtPoint(touch.clientX, touch.clientY, settings);
      if (!video) {
        this.hudOverlay.hideControls();
        this.playerControlsRevealer?.releaseAll();
        this.session = null;
        return;
      }

      const rect = video.getBoundingClientRect();
      const isShielded =
        settings.blockVideoTouchThrough &&
        this.videoDetector.isPointInShieldedMediaArea(event, rect, touch.clientX, touch.clientY);

      const onInteractive = this.videoDetector.isTouchOnInteractiveControl(
        event,
        rect,
        touch.clientX,
        touch.clientY,
        settings
      );

      if (onInteractive) {
        if (isShielded) {
          event.stopImmediatePropagation();
          this.session = {
            touchId: touch.identifier,
            video,
            zone: 'shield',
            mode: 'shield-only',
            shielded: true,
            startX: touch.clientX,
            startY: touch.clientY,
            startTime: Date.now(),
            maxMove: 0,
            anchorY: touch.clientY,
            anchorValue: 1.0,
            fullTravelPx: 220,
            originalTarget: event.target
          };
          return;
        }
        // User touched the native control bar/UI: hand control cleanly back to the player
        this.playerControlsRevealer?.release(video, {
          dismiss: false,
          preserveFallbacks: true
        });
        this.session = null;
        return;
      }

      if (isShielded) {
        event.stopImmediatePropagation();
      }

      const relX = TS.clamp((touch.clientX - rect.left) / rect.width, 0, 1);
      let zone = 'center';
      if (relX <= settings.leftZoneRatio) {
        zone = 'left';
      } else if (relX >= 1 - settings.rightZoneRatio) {
        zone = 'right';
      }

      this.session = {
        touchId: touch.identifier,
        video,
        zone,
        mode: 'pending',
        shielded: isShielded,
        startX: touch.clientX,
        startY: touch.clientY,
        startTime: Date.now(),
        maxMove: 0,
        anchorY: touch.clientY,
        anchorValue: 1.0,
        fullTravelPx: 220,
        originalTarget: event.target
      };
    }

    _handleTouchMove(event) {
      if (this.hudOverlay.isEventFromControls(event)) return;
      if (!this.session) return;
      if (event.touches.length !== 1) {
        this._abortSession();
        return;
      }

      const touch = this._findTouch(event.touches, this.session.touchId);
      if (!touch) return;

      const s = this.session;
      const dx = touch.clientX - s.startX;
      const dy = touch.clientY - s.startY;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);
      s.maxMove = Math.max(s.maxMove, Math.hypot(dx, dy));

      if (s.mode === 'shield-only') {
        if (s.maxMove > C.MAX_TAP_MOVE_PX) {
          s.mode = 'ignored';
        } else if (s.shielded) {
          event.stopImmediatePropagation();
        }
        return;
      }

      if (s.zone === 'center') {
        if (s.maxMove > C.MAX_TAP_MOVE_PX) {
          // User is dragging in the center (e.g., scrolling page) -> yield cleanly
          s.mode = 'ignored';
        } else if (s.shielded) {
          event.stopImmediatePropagation();
        }
        return;
      }

      if (s.mode === 'ignored') return;

      if (s.mode === 'pending') {
        if (absDx > C.DEADZONE_PX && absDx > absDy * 1.15) {
          s.mode = 'ignored';
          return;
        }

        // Prevent page scroll early once clear vertical drag intent appears on side zones
        if (absDy >= 6 && absDy > absDx * 1.1 && event.cancelable) {
          event.preventDefault();
        }

        if (absDy >= C.DEADZONE_PX && absDy >= absDx * C.VERTICAL_DOMINANCE_RATIO) {
          this._enterSlidingMode(s, touch);
        } else {
          if (s.shielded) event.stopImmediatePropagation();
          return;
        }
      }

      if (s.mode === 'sliding') {
        if (event.cancelable) event.preventDefault();
        event.stopImmediatePropagation();
        this._applySlideDelta(s, touch.clientY);
      }
    }

    _enterSlidingMode(session, touch) {
      const settings = this.settingsManager.current;
      const rect = session.video.getBoundingClientRect();

      this._clearPendingSingleTap();
      this.lastSideTap = null;
      this.hudOverlay.hideControls();
      this.playerControlsRevealer?.release(session.video, { dismiss: false });

      session.mode = 'sliding';
      session.anchorY = touch.clientY;
      session.fullTravelPx =
        TS.clamp(rect.height * C.TRAVEL_HEIGHT_FRACTION, C.MIN_TRAVEL_PX, C.MAX_TRAVEL_PX) /
        settings.sensitivity;

      if (session.zone === 'left') {
        session.anchorValue = this.brightnessController.getBrightness(session.video);
      } else {
        session.anchorValue = session.video.muted ? 0 : session.video.volume;
      }

      // Cancel any site hold timer (e.g., YouTube's press-and-hold 2x speed or popup)
      this._cancelSitePointerHold(session.originalTarget);
    }

    _applySlideDelta(session, currentY) {
      const video = session.video;
      if (!video || !video.isConnected) {
        this._abortSession();
        return;
      }

      const settings = this.settingsManager.current;
      const rect = video.getBoundingClientRect();
      const delta = (session.anchorY - currentY) / session.fullTravelPx;

      if (session.zone === 'left') {
        const minVal = C.MIN_BRIGHTNESS;
        const maxVal = settings.allowBrightnessBoost
          ? C.MAX_BRIGHTNESS_BOOST
          : C.MAX_BRIGHTNESS_SAFE;
        const rawNext = session.anchorValue + delta;
        const clamped = TS.clamp(rawNext, minVal, maxVal);

        // Smart boundary re-anchoring: reversing direction responds immediately with zero slack
        if (rawNext <= minVal || rawNext >= maxVal) {
          session.anchorY = currentY;
          session.anchorValue = clamped;
        }

        const applied = this.brightnessController.setBrightness(video, clamped, settings);
        this.hudOverlay.showSlider('brightness', applied, rect, {
          maxValue: maxVal,
          showZoneHints: settings.showZoneHints
        });
      } else {
        const rawNext = session.anchorValue + delta;
        const clamped = TS.clamp(rawNext, 0, 1);

        if (rawNext <= 0 || rawNext >= 1) {
          session.anchorY = currentY;
          session.anchorValue = clamped;
        }

        const rounded = Math.round(clamped * 100) / 100;
        if (rounded > 0 && video.muted) {
          video.muted = false;
        }
        video.volume = rounded;
        if (rounded === 0 && !video.muted) {
          video.muted = true;
        }

        this.hudOverlay.showSlider('volume', rounded, rect, {
          maxValue: 1.0,
          muted: video.muted || rounded === 0,
          showZoneHints: settings.showZoneHints
        });
      }
    }

    _handleTouchEnd(event) {
      if (this.hudOverlay.isEventFromControls(event)) return;
      if (!this.session) return;

      const s = this.session;
      const ended = this._findTouch(event.changedTouches, s.touchId);
      if (!ended) return;

      const now = Date.now();
      const duration = now - s.startTime;
      const settings = this.settingsManager.current;
      const isQuickTap = duration <= C.MAX_TAP_DURATION_MS && s.maxMove <= C.MAX_TAP_MOVE_PX;

      if (s.mode === 'sliding') {
        if (event.cancelable) event.preventDefault();
        event.stopImmediatePropagation();
        this.suppressEventsUntil = now + C.CLICK_SUPPRESS_MS;
        this.hudOverlay.hideSliderSoon();
      } else if (s.mode === 'shield-only') {
        if (s.shielded) {
          if (event.cancelable) event.preventDefault();
          event.stopImmediatePropagation();
          this.suppressEventsUntil = now + C.CLICK_SUPPRESS_MS;
          if (isQuickTap && settings.centerTapPlayPause) {
            this._clearPendingSingleTap();
            this.lastSideTap = null;
            this._handleCenterTap(s.video, settings);
          }
        }
      } else if (s.mode === 'pending' && isQuickTap) {
        if (s.zone === 'center') {
          if (settings.centerTapPlayPause) {
            this._clearPendingSingleTap();
            this.lastSideTap = null;
            if (event.cancelable) event.preventDefault();
            event.stopImmediatePropagation();
            this.suppressEventsUntil = now + C.CLICK_SUPPRESS_MS;
            this._handleCenterTap(s.video, settings);
          } else if (s.shielded) {
            this._clearPendingSingleTap();
            this.lastSideTap = null;
            if (event.cancelable) event.preventDefault();
            event.stopImmediatePropagation();
            this.suppressEventsUntil = now + C.CLICK_SUPPRESS_MS;
          }
        } else if (s.zone === 'left' || s.zone === 'right') {
          if (settings.sideDoubleTapSeek) {
            const didSeek = this._handleSideTap(s.video, s.zone, ended.clientX, ended.clientY, now);
            if (didSeek) {
              this._clearPendingSingleTap();
              if (event.cancelable) event.preventDefault();
              event.stopImmediatePropagation();
              this.suppressEventsUntil = now + C.CLICK_SUPPRESS_MS;
            } else if (settings.centerTapPlayPause) {
              if (event.cancelable) event.preventDefault();
              event.stopImmediatePropagation();
              this.suppressEventsUntil = now + C.CLICK_SUPPRESS_MS;
              this._scheduleSingleTap(s.video, now);
            } else if (s.shielded) {
              if (event.cancelable) event.preventDefault();
              event.stopImmediatePropagation();
              this.suppressEventsUntil = now + C.CLICK_SUPPRESS_MS;
            }
          } else if (settings.centerTapPlayPause) {
            this._clearPendingSingleTap();
            this.lastSideTap = null;
            if (event.cancelable) event.preventDefault();
            event.stopImmediatePropagation();
            this.suppressEventsUntil = now + C.CLICK_SUPPRESS_MS;
            this._handleCenterTap(s.video, settings);
          } else if (s.shielded) {
            this._clearPendingSingleTap();
            this.lastSideTap = null;
            if (event.cancelable) event.preventDefault();
            event.stopImmediatePropagation();
            this.suppressEventsUntil = now + C.CLICK_SUPPRESS_MS;
          }
        } else if (s.shielded) {
          this._clearPendingSingleTap();
          this.lastSideTap = null;
          if (event.cancelable) event.preventDefault();
          event.stopImmediatePropagation();
          this.suppressEventsUntil = now + C.CLICK_SUPPRESS_MS;
        }
      } else if (s.mode === 'pending' && s.shielded) {
        // Long press inside shielded media area -> block underlying player hold/click/menu
        this._clearPendingSingleTap();
        this.lastSideTap = null;
        if (event.cancelable) event.preventDefault();
        event.stopImmediatePropagation();
        this.suppressEventsUntil = now + C.CLICK_SUPPRESS_MS;
      }

      this.session = null;
    }

    _handleCenterTap(video, settings) {
      if (settings.centerTapControlsOverlay) {
        if (this.hudOverlay.isControlsVisibleFor(video)) {
          this.hudOverlay.hideControls();
          this.playerControlsRevealer?.release(video, { dismiss: true });
        } else {
          this._showControlsOverlay(video, settings);
        }
      } else {
        this._togglePlayPause(video, true);
      }
    }

    _showControlsOverlay(video, settings) {
      this.playerControlsRevealer?.reveal(video, {
        durationMs: C.CONTROLS_HIDE_DELAY_MS
      });

      this.hudOverlay.showControls(video, {
        showBackButton: settings.showBackButton,
        onPlayPause: (targetVideo) => {
          this.suppressEventsUntil = Date.now() + C.CLICK_SUPPRESS_MS;
          this._togglePlayPause(targetVideo, false);
          this.playerControlsRevealer?.keepAlive(targetVideo, {
            durationMs: C.CONTROLS_HIDE_DELAY_MS
          });
        },
        onBack: (targetVideo) => {
          this.suppressEventsUntil = Date.now() + C.CLICK_SUPPRESS_MS;
          this.playerControlsRevealer?.release(targetVideo, { dismiss: false });
          this._handleBackAction(targetVideo);
        }
      });
    }

    _handleBackAction() {
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        document.exitFullscreen().catch(() => {
          if (window.history.length > 1) window.history.back();
        });
        return;
      }
      try {
        if (window.history.length > 1) {
          window.history.back();
        }
      } catch {
        // Ignore restricted history navigation in sandboxed frames
      }
    }

    _handleSideTap(video, zone, x, y, now) {
      const prev = this.lastSideTap;
      const windowMs = prev?.seeking ? C.SEEK_CHAIN_WINDOW_MS : C.DOUBLE_TAP_WINDOW_MS;
      const isDoubleTap =
        prev &&
        prev.video === video &&
        prev.zone === zone &&
        now - prev.time <= windowMs &&
        Math.hypot(x - prev.x, y - prev.y) <= C.DOUBLE_TAP_MAX_DIST_PX;

      if (isDoubleTap) {
        const direction = zone === 'right' ? 'forward' : 'backward';
        const step = direction === 'forward' ? C.SEEK_STEP_SECONDS : -C.SEEK_STEP_SECONDS;
        const totalSeconds = (prev.seeking ? prev.cumulativeSeconds : 0) + C.SEEK_STEP_SECONDS;

        this.lastSideTap = {
          video,
          zone,
          x,
          y,
          time: now,
          seeking: true,
          cumulativeSeconds: totalSeconds
        };

        this.hudOverlay.hideControls();
        this.playerControlsRevealer?.release(video, { dismiss: false });
        this._seekVideo(video, step, direction, totalSeconds);
        return true;
      }

      this.lastSideTap = {
        video,
        zone,
        x,
        y,
        time: now,
        seeking: false,
        cumulativeSeconds: 0
      };
      return false;
    }

    _shouldUseNetflixSeekControls() {
      return (
        TS.isNetflixHost() ||
        Boolean(
          document.getElementById('netflix-rewind-10') ||
            document.getElementById('netflix-forward-10')
        )
      );
    }

    _isClickableControl(el) {
      if (!el || !el.isConnected) return false;
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
      return true;
    }

    _findSelectorInRoot(root, selector) {
      if (!root || typeof root.querySelectorAll !== 'function') return null;
      try {
        const matches = root.querySelectorAll(selector);
        for (const el of matches) {
          if (this._isClickableControl(el)) return el;
        }
      } catch {
        // Ignore invalid selector errors
      }
      return null;
    }

    _findNetflixSeekButton(direction) {
      const selectors = NETFLIX_SEEK_SELECTORS[direction];
      if (!selectors) return null;

      for (const selector of selectors) {
        const found = this._findSelectorInRoot(document, selector);
        if (found) return found;
      }

      const elements = document.querySelectorAll('*');
      if (elements.length <= 2500) {
        for (const el of elements) {
          if (!el.shadowRoot) continue;
          for (const selector of selectors) {
            const found = this._findSelectorInRoot(el.shadowRoot, selector);
            if (found) return found;
          }
        }
      }
      return null;
    }

    _triggerElementClick(el) {
      if (!this._isClickableControl(el)) return false;
      this.isDispatchingInternalClick = true;
      try {
        if (typeof el.click === 'function') {
          el.click();
        } else {
          const clickEvt = new MouseEvent('click', {
            bubbles: true,
            cancelable: true,
            composed: true,
            view: window
          });
          this.internalEvents.add(clickEvt);
          el.dispatchEvent(clickEvt);
        }
        return true;
      } catch {
        return false;
      } finally {
        this.isDispatchingInternalClick = false;
      }
    }

    _dispatchNetflixArrowSeek(video, direction) {
      if (typeof KeyboardEvent !== 'function') return false;
      const isForward = direction === 'forward';
      const key = isForward ? 'ArrowRight' : 'ArrowLeft';
      const keyCode = isForward ? 39 : 37;
      const target =
        (document.activeElement && document.activeElement !== document.body
          ? document.activeElement
          : video) || document;
      try {
        const init = {
          key,
          code: key,
          keyCode,
          which: keyCode,
          bubbles: true,
          cancelable: true,
          composed: true
        };
        target.dispatchEvent(new KeyboardEvent('keydown', init));
        target.dispatchEvent(new KeyboardEvent('keyup', init));
        return true;
      } catch {
        return false;
      }
    }

    _triggerNetflixSeekControl(video, direction) {
      const btn = this._findNetflixSeekButton(direction);
      if (btn) {
        return this._triggerElementClick(btn);
      }
      if (TS.isNetflixHost()) {
        return this._dispatchNetflixArrowSeek(video, direction);
      }
      return false;
    }

    _seekVideo(video, deltaSeconds, direction, cumulativeSeconds) {
      if (!video || !video.isConnected) return;
      const rect = video.getBoundingClientRect();

      if (this._shouldUseNetflixSeekControls()) {
        if (this.netflixLivestreamFixer?.seekRelative(video, deltaSeconds)) {
          this.hudOverlay.showSeek(direction, cumulativeSeconds, rect);
          return;
        }
        const handled = this._triggerNetflixSeekControl(video, direction);
        if (handled) {
          this.hudOverlay.showSeek(direction, cumulativeSeconds, rect);
          return;
        }
      }

      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
      const maxTime = Number.isFinite(duration) ? Math.max(0, duration - 0.1) : Infinity;
      const current = Number.isFinite(video.currentTime) ? video.currentTime : 0;
      const nextTime = TS.clamp(current + deltaSeconds, 0, maxTime);

      try {
        video.currentTime = nextTime;
      } catch {
        // Ignore seek errors on unseekable live streams
      }

      this.hudOverlay.showSeek(direction, cumulativeSeconds, rect);
    }

    _handleTouchCancel() {
      this._abortSession();
    }

    _abortSession() {
      this._clearPendingSingleTap();
      if (this.session?.mode === 'sliding') {
        this.suppressEventsUntil = Date.now() + C.CLICK_SUPPRESS_MS;
        this.hudOverlay.hideSliderSoon(250);
      }
      this.session = null;
    }

    _togglePlayPause(video, showTransientHud = true) {
      if (!video || !video.isConnected) return;
      const rect = video.getBoundingClientRect();

      if (video.paused || video.ended) {
        this.videoDetector.markPausedByTouchStream(video, false);
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {});
        }
        if (showTransientHud) {
          this.hudOverlay.showPlayPause(true, rect);
        }
      } else {
        this.videoDetector.markPausedByTouchStream(video, true);
        video.pause();
        if (showTransientHud) {
          this.hudOverlay.showPlayPause(false, rect);
        }
      }
    }

    _cancelSitePointerHold(target) {
      const dispatchTarget = target || this.lastTouchTarget;
      if (!dispatchTarget || typeof PointerEvent !== 'function') return;
      try {
        const cancelEvt = new PointerEvent('pointercancel', {
          bubbles: true,
          cancelable: false,
          pointerId: this.lastTouchPointerId || 1,
          pointerType: 'touch'
        });
        this.internalEvents.add(cancelEvt);
        dispatchTarget.dispatchEvent(cancelEvt);
      } catch {
        // Ignore synthetic event errors on restricted targets
      }
    }

    _isRecentTouchEvent(event) {
      if (event.pointerType === 'touch') return true;
      if (event.sourceCapabilities?.firesTouchEvents) return true;
      return Date.now() - this.lastTouchAt < 1100;
    }

    _handleSuppressableEvent(event) {
      if (this.isDispatchingInternalClick || this.internalEvents.has(event)) return;
      if (this.hudOverlay.isEventFromControls(event)) return;
      if (event.type.startsWith('pointer') && event.pointerType !== 'touch') return;

      const isSliding = this.session?.mode === 'sliding';
      const inSuppressWindow = Date.now() < this.suppressEventsUntil;
      if (isSliding || inSuppressWindow) {
        if (event.cancelable) event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }

      if (
        this._isRecentTouchEvent(event) &&
        typeof event.clientX === 'number' &&
        typeof event.clientY === 'number' &&
        this._isShieldedAtPoint(event, event.clientX, event.clientY)
      ) {
        if (event.cancelable) event.preventDefault();
        event.stopImmediatePropagation();
      }
    }

    _handleContextMenu(event) {
      if (this.hudOverlay.isEventFromControls(event)) {
        if (event.cancelable) event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }

      const activeTouchGesture =
        this.session &&
        (this.session.mode === 'sliding' ||
          this.session.mode === 'pending' ||
          this.session.mode === 'shield-only');
      const inSuppressWindow = Date.now() < this.suppressEventsUntil;

      if (activeTouchGesture || inSuppressWindow) {
        if (event.cancelable) event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }

      const isTouchContextMenu =
        event.pointerType === 'touch' ||
        event.sourceCapabilities?.firesTouchEvents ||
        Date.now() - this.lastTouchAt < 1800;

      if (
        isTouchContextMenu &&
        typeof event.clientX === 'number' &&
        typeof event.clientY === 'number' &&
        this._isShieldedAtPoint(event, event.clientX, event.clientY)
      ) {
        if (event.cancelable) event.preventDefault();
        event.stopImmediatePropagation();
      }
    }

    _findTouch(touchList, id) {
      for (let i = 0; i < touchList.length; i++) {
        if (touchList[i].identifier === id) return touchList[i];
      }
      return null;
    }

    destroy() {
      window.removeEventListener('touchstart', this._onTouchStart, { capture: true });
      window.removeEventListener('touchmove', this._onTouchMove, { capture: true });
      window.removeEventListener('touchend', this._onTouchEnd, { capture: true });
      window.removeEventListener('touchcancel', this._onTouchCancel, { capture: true });

      window.removeEventListener('pointerdown', this._onPointerDown, { capture: true });
      window.removeEventListener('pointermove', this._onSuppressableEvent, { capture: true });
      window.removeEventListener('pointerup', this._onSuppressableEvent, { capture: true });
      window.removeEventListener('mousedown', this._onSuppressableEvent, { capture: true });
      window.removeEventListener('mouseup', this._onSuppressableEvent, { capture: true });
      window.removeEventListener('click', this._onSuppressableEvent, { capture: true });
      window.removeEventListener('dblclick', this._onSuppressableEvent, { capture: true });
      window.removeEventListener('contextmenu', this._onContextMenu, { capture: true });

      this._clearPendingSingleTap();
      this.playerControlsRevealer?.releaseAll();
      this.session = null;
      this.lastSideTap = null;
    }
  }

  TS.GestureEngine = GestureEngine;
})();