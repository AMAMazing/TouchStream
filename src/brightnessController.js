(() => {
  const TS = (globalThis.__TouchStream = globalThis.__TouchStream || {});
  const C = TS.GESTURE_CONSTANTS;

  class BrightnessController {
    constructor() {
      this.levels = new WeakMap();
      this.originalFilters = new WeakMap();
      this.activeVideo = null;
      this.overlay = null;
      this.resizeObserver = null;
      this.rafId = null;

      this._onLayoutChange = this._scheduleSync.bind(this);
      this._onFullscreenChange = this._handleFullscreenChange.bind(this);
    }

    init() {
      window.addEventListener('resize', this._onLayoutChange, { passive: true });
      window.addEventListener('scroll', this._onLayoutChange, { passive: true, capture: true });
      document.addEventListener('fullscreenchange', this._onFullscreenChange);
    }

    getBrightness(video) {
      if (!video) return 1.0;
      const val = this.levels.get(video);
      return typeof val === 'number' ? val : 1.0;
    }

    setBrightness(video, value, settings) {
      if (!video || !video.isConnected) return 1.0;
      const maxVal = settings?.allowBrightnessBoost
        ? C.MAX_BRIGHTNESS_BOOST
        : C.MAX_BRIGHTNESS_SAFE;
      const clamped = TS.clamp(Math.round(value * 100) / 100, C.MIN_BRIGHTNESS, maxVal);
      this.levels.set(video, clamped);

      if (clamped < 1.0) {
        this._restoreVideoFilter(video);
        this._attachActiveVideo(video);
        this._ensureOverlay();
        this.overlay.style.opacity = String(TS.clamp(1 - clamped, 0, 0.92));
        this.overlay.style.display = 'block';
        this._syncOverlayRect();
      } else if (clamped > 1.0) {
        if (this.activeVideo === video) {
          this._hideOverlay();
        }
        this._applyBoostFilter(video, clamped);
      } else {
        this._restoreVideoFilter(video);
        if (this.activeVideo === video) {
          this._hideOverlay();
        }
      }

      return clamped;
    }

    _applyBoostFilter(video, level) {
      if (!this.originalFilters.has(video)) {
        this.originalFilters.set(video, video.style.filter || '');
      }
      const base = this.originalFilters.get(video);
      const cleaned = base.replace(/brightness\([^)]*\)/gi, '').trim();
      video.style.filter = cleaned ? `${cleaned} brightness(${level})` : `brightness(${level})`;
    }

    _restoreVideoFilter(video) {
      if (!this.originalFilters.has(video)) return;
      video.style.filter = this.originalFilters.get(video);
      this.originalFilters.delete(video);
    }

    _attachActiveVideo(video) {
      if (this.activeVideo === video) return;
      this._detachResizeObserver();
      this.activeVideo = video;
      if (typeof ResizeObserver === 'function') {
        this.resizeObserver = new ResizeObserver(this._onLayoutChange);
        this.resizeObserver.observe(video);
      }
    }

    _detachResizeObserver() {
      if (this.resizeObserver) {
        this.resizeObserver.disconnect();
        this.resizeObserver = null;
      }
    }

    _getOverlayHost() {
      return document.fullscreenElement || document.documentElement || document.body;
    }

    _ensureOverlay() {
      const host = this._getOverlayHost();
      if (!host) return;
      if (!this.overlay) {
        const el = document.createElement('div');
        el.id = 'touchstream-dimmer';
        el.setAttribute('aria-hidden', 'true');
        Object.assign(el.style, {
          position: 'fixed',
          top: '0px',
          left: '0px',
          width: '0px',
          height: '0px',
          background: '#000000',
          opacity: '0',
          pointerEvents: 'none',
          zIndex: '2147483645',
          display: 'none',
          transition: 'opacity 40ms linear',
          boxSizing: 'border-box'
        });
        this.overlay = el;
      }
      if (this.overlay.parentElement !== host) {
        host.appendChild(this.overlay);
      }
    }

    _hideOverlay() {
      if (this.overlay) {
        this.overlay.style.opacity = '0';
        this.overlay.style.display = 'none';
      }
      this._detachResizeObserver();
      this.activeVideo = null;
    }

    _handleFullscreenChange() {
      if (this.overlay && this.activeVideo) {
        this._ensureOverlay();
        this._scheduleSync();
      }
    }

    _scheduleSync() {
      if (!this.activeVideo || !this.overlay || this.overlay.style.display === 'none') return;
      if (this.rafId !== null) return;
      this.rafId = requestAnimationFrame(() => {
        this.rafId = null;
        this._syncOverlayRect();
      });
    }

    _syncOverlayRect() {
      if (!this.overlay || !this.activeVideo) return;
      if (!this.activeVideo.isConnected) {
        this._hideOverlay();
        return;
      }
      const rect = this.activeVideo.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        this.overlay.style.display = 'none';
        return;
      }
      this.overlay.style.display = 'block';
      this.overlay.style.left = `${rect.left}px`;
      this.overlay.style.top = `${rect.top}px`;
      this.overlay.style.width = `${rect.width}px`;
      this.overlay.style.height = `${rect.height}px`;
    }

    resetVideo(video) {
      if (!video) return;
      this.levels.delete(video);
      this._restoreVideoFilter(video);
      if (this.activeVideo === video) {
        this._hideOverlay();
      }
    }

    resetAll() {
      if (this.activeVideo) {
        this._restoreVideoFilter(this.activeVideo);
      }
      this._hideOverlay();
    }

    destroy() {
      window.removeEventListener('resize', this._onLayoutChange);
      window.removeEventListener('scroll', this._onLayoutChange, { capture: true });
      document.removeEventListener('fullscreenchange', this._onFullscreenChange);
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.resetAll();
      if (this.overlay && this.overlay.parentElement) {
        this.overlay.parentElement.removeChild(this.overlay);
      }
      this.overlay = null;
    }
  }

  TS.BrightnessController = BrightnessController;
})();