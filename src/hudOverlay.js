(() => {
  const TS = (globalThis.__TouchStream = globalThis.__TouchStream || {});
  const C = TS.GESTURE_CONSTANTS;

  const ICONS = {
    brightness:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
    volumeHigh:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
    volumeLow:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>',
    volumeMute:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
    play:
      '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.14v14l11-7-11-7z"/></svg>',
    pause:
      '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4.5" height="16" rx="1.4"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.4"/></svg>',
    back:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H6"/><path d="M12 18l-6-6 6-6"/></svg>',
    seekBack:
      '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11.5 7.2v9.6L4.5 12l7-4.8zm8 0v9.6l-7-4.8 7-4.8z"/></svg>',
    seekForward:
      '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4.5 7.2v9.6l7-4.8-7-4.8zm8 0v9.6l7-4.8-7-4.8z"/></svg>'
  };

  class HudOverlay {
    constructor() {
      this.root = null;
      this.shadow = null;
      this.sliderEl = null;
      this.iconEl = null;
      this.fillEl = null;
      this.valueEl = null;
      this.labelEl = null;
      this.edgeGlowEl = null;
      this.playEl = null;
      this.seekEl = null;
      this.seekIconEl = null;
      this.seekTextEl = null;
      this.ctrlPlayBtn = null;
      this.ctrlBackBtn = null;

      this.sliderTimer = null;
      this.playTimer = null;
      this.seekTimer = null;
      this.controlsTimer = null;

      this.controlsVisible = false;
      this.controlsVideo = null;
      this.controlsOptions = null;
      this.lastButtonTouchAt = 0;

      this._onFullscreenChange = this._handleFullscreenChange.bind(this);
      this._onLayoutChange = this._syncControlsPosition.bind(this);
      this._onVideoPlaybackChange = this._syncControlsIcon.bind(this);
    }

    init() {
      document.addEventListener('fullscreenchange', this._onFullscreenChange);
      window.addEventListener('resize', this._onLayoutChange, { passive: true });
      window.addEventListener('scroll', this._onLayoutChange, { passive: true, capture: true });
    }

    _getHost() {
      return document.fullscreenElement || document.documentElement || document.body;
    }

    _ensureMounted() {
      const host = this._getHost();
      if (!host) return false;

      if (!this.root) {
        this.root = document.createElement('div');
        this.root.id = 'touchstream-root';
        Object.assign(this.root.style, {
          position: 'fixed',
          inset: '0',
          pointerEvents: 'none',
          zIndex: '2147483647'
        });

        this.shadow = this.root.attachShadow({ mode: 'open' });
        this.shadow.innerHTML = `
          <style>
            :host {
              all: initial;
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
            }
            .ts-slider {
              position: fixed;
              width: 68px;
              padding: 14px 12px 12px;
              border-radius: 26px;
              background: rgba(15, 20, 30, 0.78);
              border: 1px solid rgba(255, 255, 255, 0.14);
              box-shadow: 0 14px 38px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.1);
              backdrop-filter: blur(16px) saturate(150%);
              -webkit-backdrop-filter: blur(16px) saturate(150%);
              display: flex;
              flex-direction: column;
              align-items: center;
              gap: 10px;
              opacity: 0;
              pointer-events: none;
              transform: translate(-50%, -50%) scale(0.92);
              transition: opacity 150ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
              will-change: opacity, transform;
              box-sizing: border-box;
            }
            .ts-slider.visible {
              opacity: 1;
              transform: translate(-50%, -50%) scale(1);
            }
            .ts-icon {
              width: 24px;
              height: 24px;
              color: #f8fafc;
              display: flex;
              align-items: center;
              justify-content: center;
            }
            .ts-icon svg {
              width: 22px;
              height: 22px;
            }
            .ts-track {
              position: relative;
              width: 10px;
              height: 132px;
              border-radius: 999px;
              background: rgba(255, 255, 255, 0.18);
              overflow: hidden;
            }
            .ts-fill {
              position: absolute;
              left: 0;
              right: 0;
              bottom: 0;
              height: 50%;
              border-radius: 999px;
              background: linear-gradient(180deg, #38bdf8 0%, #6366f1 100%);
              transition: height 35ms linear;
            }
            .ts-slider[data-type="brightness"] .ts-fill {
              background: linear-gradient(180deg, #fde047 0%, #38bdf8 100%);
            }
            .ts-slider[data-boost="true"] .ts-fill {
              background: linear-gradient(180deg, #fb923c 0%, #fde047 100%);
            }
            .ts-value {
              font-size: 13px;
              font-weight: 650;
              color: #f8fafc;
              font-variant-numeric: tabular-nums;
              letter-spacing: -0.01em;
              line-height: 1;
            }
            .ts-label {
              font-size: 9px;
              font-weight: 600;
              text-transform: uppercase;
              letter-spacing: 0.08em;
              color: rgba(226, 232, 240, 0.68);
              line-height: 1;
            }
            .ts-edge-glow {
              position: fixed;
              width: 4px;
              border-radius: 999px;
              background: rgba(255, 255, 255, 0.35);
              box-shadow: 0 0 18px rgba(56, 189, 248, 0.5);
              opacity: 0;
              pointer-events: none;
              transition: opacity 150ms ease;
            }
            .ts-edge-glow.visible {
              opacity: 1;
            }
            .ts-play {
              position: fixed;
              width: 82px;
              height: 82px;
              border-radius: 999px;
              background: rgba(15, 20, 30, 0.72);
              border: 1px solid rgba(255, 255, 255, 0.16);
              box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42);
              backdrop-filter: blur(14px);
              -webkit-backdrop-filter: blur(14px);
              display: flex;
              align-items: center;
              justify-content: center;
              color: #ffffff;
              opacity: 0;
              pointer-events: none;
              transform: translate(-50%, -50%) scale(0.76);
              transition: opacity 180ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
            }
            .ts-play.visible {
              opacity: 1;
              transform: translate(-50%, -50%) scale(1);
            }
            .ts-play svg {
              width: 34px;
              height: 34px;
            }
            .ts-seek {
              position: fixed;
              min-width: 96px;
              padding: 14px 18px;
              border-radius: 26px;
              background: rgba(15, 20, 30, 0.78);
              border: 1px solid rgba(255, 255, 255, 0.15);
              box-shadow: 0 14px 36px rgba(0, 0, 0, 0.45);
              backdrop-filter: blur(14px);
              -webkit-backdrop-filter: blur(14px);
              display: flex;
              flex-direction: column;
              align-items: center;
              gap: 6px;
              color: #f8fafc;
              opacity: 0;
              pointer-events: none;
              transform: translate(-50%, -50%) scale(0.84);
              transition: opacity 160ms ease, transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
              box-sizing: border-box;
            }
            .ts-seek.visible {
              opacity: 1;
              transform: translate(-50%, -50%) scale(1);
            }
            .ts-seek-icon svg {
              width: 28px;
              height: 28px;
              display: block;
            }
            .ts-seek-text {
              font-size: 14px;
              font-weight: 700;
              font-variant-numeric: tabular-nums;
              letter-spacing: -0.01em;
            }
            .ts-ctrl-play {
              position: fixed;
              width: 88px;
              height: 88px;
              border-radius: 999px;
              background: rgba(15, 20, 30, 0.78);
              border: 1.5px solid rgba(255, 255, 255, 0.22);
              box-shadow: 0 14px 40px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.14);
              backdrop-filter: blur(16px);
              -webkit-backdrop-filter: blur(16px);
              display: flex;
              align-items: center;
              justify-content: center;
              color: #ffffff;
              cursor: pointer;
              padding: 0;
              opacity: 0;
              pointer-events: none;
              touch-action: manipulation;
              -webkit-tap-highlight-color: transparent;
              transform: translate(-50%, -50%) scale(0.86);
              transition: opacity 160ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1), background 120ms ease;
            }
            .ts-ctrl-play.visible {
              opacity: 1;
              pointer-events: auto;
              transform: translate(-50%, -50%) scale(1);
            }
            .ts-ctrl-play:active {
              transform: translate(-50%, -50%) scale(0.92);
              background: rgba(56, 189, 248, 0.32);
            }
            .ts-ctrl-play svg {
              width: 38px;
              height: 38px;
              pointer-events: none;
            }
            .ts-ctrl-back {
              position: fixed;
              height: 46px;
              padding: 0 16px 0 13px;
              border-radius: 999px;
              background: rgba(15, 20, 30, 0.78);
              border: 1px solid rgba(255, 255, 255, 0.2);
              box-shadow: 0 10px 28px rgba(0, 0, 0, 0.44);
              backdrop-filter: blur(16px);
              -webkit-backdrop-filter: blur(16px);
              display: inline-flex;
              align-items: center;
              gap: 6px;
              color: #f8fafc;
              font-size: 13px;
              font-weight: 650;
              cursor: pointer;
              opacity: 0;
              pointer-events: none;
              touch-action: manipulation;
              -webkit-tap-highlight-color: transparent;
              transform: translate(-100%, 0) scale(0.92);
              transition: opacity 160ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1), background 120ms ease;
              box-sizing: border-box;
            }
            .ts-ctrl-back.visible {
              opacity: 1;
              pointer-events: auto;
              transform: translate(-100%, 0) scale(1);
            }
            .ts-ctrl-back:active {
              transform: translate(-100%, 0) scale(0.94);
              background: rgba(56, 189, 248, 0.28);
            }
            .ts-ctrl-back svg {
              width: 19px;
              height: 19px;
              pointer-events: none;
            }
          </style>
          <div class="ts-edge-glow"></div>
          <div class="ts-slider" data-type="volume" data-boost="false">
            <div class="ts-icon"></div>
            <div class="ts-track"><div class="ts-fill"></div></div>
            <div class="ts-value">100%</div>
            <div class="ts-label">VOL</div>
          </div>
          <div class="ts-play"></div>
          <div class="ts-seek">
            <div class="ts-seek-icon"></div>
            <div class="ts-seek-text">+10s</div>
          </div>
          <button type="button" class="ts-ctrl-play" data-ts-control="play" aria-label="Play or pause"></button>
          <button type="button" class="ts-ctrl-back" data-ts-control="back" aria-label="Go back">
            ${ICONS.back}
            <span>Back</span>
          </button>
        `;

        this.sliderEl = this.shadow.querySelector('.ts-slider');
        this.iconEl = this.shadow.querySelector('.ts-icon');
        this.fillEl = this.shadow.querySelector('.ts-fill');
        this.valueEl = this.shadow.querySelector('.ts-value');
        this.labelEl = this.shadow.querySelector('.ts-label');
        this.edgeGlowEl = this.shadow.querySelector('.ts-edge-glow');
        this.playEl = this.shadow.querySelector('.ts-play');
        this.seekEl = this.shadow.querySelector('.ts-seek');
        this.seekIconEl = this.shadow.querySelector('.ts-seek-icon');
        this.seekTextEl = this.shadow.querySelector('.ts-seek-text');
        this.ctrlPlayBtn = this.shadow.querySelector('.ts-ctrl-play');
        this.ctrlBackBtn = this.shadow.querySelector('.ts-ctrl-back');

        this._bindControlButton(this.ctrlPlayBtn, () => {
          if (!this.controlsVisible || !this.controlsVideo) return;
          this.controlsOptions?.onPlayPause?.(this.controlsVideo);
          this._syncControlsIcon();
          this._resetControlsTimer();
        });

        this._bindControlButton(this.ctrlBackBtn, () => {
          if (!this.controlsVisible) return;
          const video = this.controlsVideo;
          const cb = this.controlsOptions?.onBack;
          this.hideControls();
          cb?.(video);
        });
      }

      if (this.root.parentElement !== host) {
        host.appendChild(this.root);
      }
      return true;
    }

    _bindControlButton(btn, handler) {
      const stopOnly = (e) => {
        e.stopPropagation();
        e.stopImmediatePropagation();
      };
      btn.addEventListener('pointerdown', stopOnly);
      btn.addEventListener('mousedown', stopOnly);
      btn.addEventListener('touchstart', (e) => {
        e.stopPropagation();
        e.stopImmediatePropagation();
      }, { passive: false });
      btn.addEventListener('touchend', (e) => {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        this.lastButtonTouchAt = Date.now();
        handler();
      }, { passive: false });
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (Date.now() - this.lastButtonTouchAt < 450) return;
        handler();
      });
    }

    isEventFromControls(event) {
      if (!this.root) return false;
      const path = typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
      return path.includes(this.root) || path.includes(this.ctrlPlayBtn) || path.includes(this.ctrlBackBtn);
    }

    _handleFullscreenChange() {
      if (!this.root) return;
      const host = this._getHost();
      if (host && this.root.parentElement !== host) {
        host.appendChild(this.root);
      }
      this._syncControlsPosition();
    }

    showControls(video, options = {}) {
      if (!video || !video.isConnected || !this._ensureMounted()) return;
      this._detachVideoListeners();

      this.controlsVideo = video;
      this.controlsOptions = options;
      this.controlsVisible = true;

      video.addEventListener('play', this._onVideoPlaybackChange);
      video.addEventListener('pause', this._onVideoPlaybackChange);
      video.addEventListener('ended', this._onVideoPlaybackChange);

      this._syncControlsIcon();
      this._syncControlsPosition();

      this.ctrlPlayBtn.classList.add('visible');
      this.ctrlBackBtn.classList.toggle('visible', Boolean(options.showBackButton));
      this._resetControlsTimer(options.durationMs);
    }

    setBackButtonVisible(visible) {
      if (!this.controlsVisible || !this.ctrlBackBtn) return;
      this.ctrlBackBtn.classList.toggle('visible', Boolean(visible));
    }

    isControlsVisibleFor(video) {
      return this.controlsVisible && (!video || this.controlsVideo === video);
    }

    _syncControlsIcon() {
      if (!this.controlsVideo || !this.ctrlPlayBtn) return;
      const isPaused = this.controlsVideo.paused || this.controlsVideo.ended;
      this.ctrlPlayBtn.innerHTML = isPaused ? ICONS.play : ICONS.pause;
      this.ctrlPlayBtn.setAttribute('aria-label', isPaused ? 'Play video' : 'Pause video');
    }

    _syncControlsPosition() {
      if (!this.controlsVisible || !this.controlsVideo) return;
      if (!this.controlsVideo.isConnected) {
        this.hideControls();
        return;
      }
      const rect = this.controlsVideo.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        this.hideControls();
        return;
      }

      const cx = TS.clamp(rect.left + rect.width * 0.5, 56, Math.max(56, window.innerWidth - 56));
      const cy = TS.clamp(rect.top + rect.height * 0.5, 56, Math.max(56, window.innerHeight - 56));
      this.ctrlPlayBtn.style.left = `${cx}px`;
      this.ctrlPlayBtn.style.top = `${cy}px`;

      const insetX = TS.clamp(rect.width * 0.03, 14, 28);
      const insetY = TS.clamp(rect.height * 0.04, 14, 28);
      const backRightX = TS.clamp(rect.right - insetX, 110, Math.max(110, window.innerWidth - 12));
      const backTopY = TS.clamp(rect.top + insetY, 12, Math.max(12, window.innerHeight - 60));
      this.ctrlBackBtn.style.left = `${backRightX}px`;
      this.ctrlBackBtn.style.top = `${backTopY}px`;
    }

    _resetControlsTimer(durationMs = C.CONTROLS_HIDE_DELAY_MS) {
      if (this.controlsTimer) clearTimeout(this.controlsTimer);
      this.controlsTimer = setTimeout(() => {
        this.hideControls();
      }, durationMs);
    }

    _detachVideoListeners() {
      if (!this.controlsVideo) return;
      this.controlsVideo.removeEventListener('play', this._onVideoPlaybackChange);
      this.controlsVideo.removeEventListener('pause', this._onVideoPlaybackChange);
      this.controlsVideo.removeEventListener('ended', this._onVideoPlaybackChange);
    }

    hideControls() {
      if (this.controlsTimer) {
        clearTimeout(this.controlsTimer);
        this.controlsTimer = null;
      }
      this._detachVideoListeners();
      this.controlsVisible = false;
      this.controlsVideo = null;
      this.controlsOptions = null;
      this.ctrlPlayBtn?.classList.remove('visible');
      this.ctrlBackBtn?.classList.remove('visible');
    }

    showSlider(type, value, videoRect, options = {}) {
      if (!this._ensureMounted()) return;
      if (this.sliderTimer) {
        clearTimeout(this.sliderTimer);
        this.sliderTimer = null;
      }

      const maxVal = options.maxValue || 1.0;
      const pct = Math.round(value * 100);
      const fillPct = TS.clamp((value / maxVal) * 100, 0, 100);

      this.sliderEl.dataset.type = type;
      this.sliderEl.dataset.boost = String(type === 'brightness' && value > 1.01);

      if (type === 'brightness') {
        this.iconEl.innerHTML = ICONS.brightness;
        this.labelEl.textContent = 'BRI';
      } else {
        if (options.muted || pct <= 0) {
          this.iconEl.innerHTML = ICONS.volumeMute;
        } else if (pct < 45) {
          this.iconEl.innerHTML = ICONS.volumeLow;
        } else {
          this.iconEl.innerHTML = ICONS.volumeHigh;
        }
        this.labelEl.textContent = 'VOL';
      }

      this.fillEl.style.height = `${fillPct}%`;
      this.valueEl.textContent = `${pct}%`;

      const insetX = TS.clamp(videoRect.width * 0.16, 52, 140);
      const targetX = type === 'brightness' ? videoRect.left + insetX : videoRect.right - insetX;
      const targetY = videoRect.top + videoRect.height * 0.5;

      const safeX = TS.clamp(targetX, 46, Math.max(46, window.innerWidth - 46));
      const safeY = TS.clamp(targetY, 120, Math.max(120, window.innerHeight - 120));

      this.sliderEl.style.left = `${safeX}px`;
      this.sliderEl.style.top = `${safeY}px`;
      this.sliderEl.classList.add('visible');

      if (options.showZoneHints) {
        const glowH = TS.clamp(videoRect.height * 0.42, 100, 260);
        const glowTop = videoRect.top + (videoRect.height - glowH) / 2;
        const glowLeft = type === 'brightness' ? videoRect.left + 8 : videoRect.right - 12;
        this.edgeGlowEl.style.top = `${TS.clamp(glowTop, 16, window.innerHeight - glowH - 16)}px`;
        this.edgeGlowEl.style.height = `${glowH}px`;
        this.edgeGlowEl.style.left = `${TS.clamp(glowLeft, 4, window.innerWidth - 8)}px`;
        this.edgeGlowEl.classList.add('visible');
      } else {
        this.edgeGlowEl.classList.remove('visible');
      }
    }

    hideSliderSoon(delayMs = C.HUD_HIDE_DELAY_MS) {
      if (this.sliderTimer) clearTimeout(this.sliderTimer);
      this.sliderTimer = setTimeout(() => {
        this.sliderEl?.classList.remove('visible');
        this.edgeGlowEl?.classList.remove('visible');
        this.sliderTimer = null;
      }, delayMs);
    }

    showSeek(direction, totalSeconds, videoRect) {
      if (!this._ensureMounted()) return;
      if (this.seekTimer) {
        clearTimeout(this.seekTimer);
        this.seekTimer = null;
      }

      const isForward = direction === 'forward';
      const absSec = Math.max(1, Math.round(Math.abs(totalSeconds)));
      this.seekIconEl.innerHTML = isForward ? ICONS.seekForward : ICONS.seekBack;
      this.seekTextEl.textContent = `${isForward ? '+' : '-'}${absSec}s`;

      const insetX = TS.clamp(videoRect.width * 0.22, 68, 190);
      const targetX = isForward ? videoRect.right - insetX : videoRect.left + insetX;
      const targetY = videoRect.top + videoRect.height * 0.5;

      this.seekEl.style.left = `${TS.clamp(targetX, 60, Math.max(60, window.innerWidth - 60))}px`;
      this.seekEl.style.top = `${TS.clamp(targetY, 64, Math.max(64, window.innerHeight - 64))}px`;

      this.seekEl.classList.remove('visible');
      void this.seekEl.offsetWidth;
      this.seekEl.classList.add('visible');

      this.seekTimer = setTimeout(() => {
        this.seekEl?.classList.remove('visible');
        this.seekTimer = null;
      }, C.SEEK_HUD_DURATION_MS);
    }

    showPlayPause(isPlaying, videoRect) {
      if (!this._ensureMounted()) return;
      if (this.playTimer) {
        clearTimeout(this.playTimer);
        this.playTimer = null;
      }

      this.playEl.innerHTML = isPlaying ? ICONS.play : ICONS.pause;
      const cx = TS.clamp(videoRect.left + videoRect.width * 0.5, 56, window.innerWidth - 56);
      const cy = TS.clamp(videoRect.top + videoRect.height * 0.5, 56, window.innerHeight - 56);
      this.playEl.style.left = `${cx}px`;
      this.playEl.style.top = `${cy}px`;

      this.playEl.classList.remove('visible');
      void this.playEl.offsetWidth;
      this.playEl.classList.add('visible');

      this.playTimer = setTimeout(() => {
        this.playEl?.classList.remove('visible');
        this.playTimer = null;
      }, C.PLAY_HUD_DURATION_MS);
    }

    hideImmediate() {
      if (this.sliderTimer) clearTimeout(this.sliderTimer);
      if (this.playTimer) clearTimeout(this.playTimer);
      if (this.seekTimer) clearTimeout(this.seekTimer);
      this.sliderTimer = null;
      this.playTimer = null;
      this.seekTimer = null;
      this.sliderEl?.classList.remove('visible');
      this.edgeGlowEl?.classList.remove('visible');
      this.playEl?.classList.remove('visible');
      this.seekEl?.classList.remove('visible');
      this.hideControls();
    }

    destroy() {
      this.hideImmediate();
      document.removeEventListener('fullscreenchange', this._onFullscreenChange);
      window.removeEventListener('resize', this._onLayoutChange);
      window.removeEventListener('scroll', this._onLayoutChange, { capture: true });
      if (this.root && this.root.parentElement) {
        this.root.parentElement.removeChild(this.root);
      }
      this.root = null;
      this.shadow = null;
    }
  }

  TS.HudOverlay = HudOverlay;
})();