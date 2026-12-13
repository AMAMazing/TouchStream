(() => {
  const TS = (globalThis.__TouchStream = globalThis.__TouchStream || {});
  const C = TS.GESTURE_CONSTANTS;

  class VideoDetector {
    constructor() {
      this.videos = new Set();
      this.videoState = new WeakMap();
      this.observer = null;
      this.scanScheduled = false;
    }

    init() {
      this.scanForVideos();
      this._startObserver();
      document.addEventListener('play', this._onGlobalMediaEvent, true);
      document.addEventListener('playing', this._onGlobalMediaEvent, true);
      document.addEventListener('emptied', this._onGlobalEmptied, true);
    }

    _onGlobalMediaEvent = (event) => {
      const target = event.target;
      if (target instanceof HTMLVideoElement) {
        this._trackVideo(target);
        const state = this._getState(target);
        state.everPlayed = true;
        state.lastPlayedAt = Date.now();
        state.pausedByTouchStream = false;
      }
    };

    _onGlobalEmptied = (event) => {
      const target = event.target;
      if (target instanceof HTMLVideoElement) {
        const state = this._getState(target);
        state.everPlayed = false;
        state.pausedByTouchStream = false;
      }
    };

    _startObserver() {
      if (this.observer || !document.documentElement) return;
      this.observer = new MutationObserver(() => {
        if (this.scanScheduled) return;
        this.scanScheduled = true;
        requestAnimationFrame(() => {
          this.scanScheduled = false;
          this.scanForVideos();
        });
      });
      this.observer.observe(document.documentElement, {
        childList: true,
        subtree: true
      });
    }

    scanForVideos() {
      const found = [];
      this._collectVideos(document, found);
      for (const video of found) {
        this._trackVideo(video);
      }
      for (const video of Array.from(this.videos)) {
        if (!video.isConnected) {
          this.videos.delete(video);
        }
      }
    }

    _collectVideos(root, out) {
      if (!root || typeof root.querySelectorAll !== 'function') return;
      const list = root.querySelectorAll('video');
      for (const v of list) out.push(v);

      // Lightweight open Shadow DOM check for modern custom web video players
      const elements = root.querySelectorAll('*');
      if (elements.length <= 2500) {
        for (const el of elements) {
          if (el.shadowRoot) {
            this._collectVideos(el.shadowRoot, out);
          }
        }
      }
    }

    _trackVideo(video) {
      if (this.videos.has(video)) return;
      this.videos.add(video);
      const state = this._getState(video);
      if (!video.paused && !video.ended && video.readyState >= 2) {
        state.everPlayed = true;
        state.lastPlayedAt = Date.now();
      }
    }

    _getState(video) {
      let state = this.videoState.get(video);
      if (!state) {
        state = {
          everPlayed: false,
          lastPlayedAt: 0,
          pausedByTouchStream: false
        };
        this.videoState.set(video, state);
      }
      return state;
    }

    markPausedByTouchStream(video, isPaused) {
      const state = this._getState(video);
      state.pausedByTouchStream = Boolean(isPaused);
      if (!isPaused) {
        state.everPlayed = true;
        state.lastPlayedAt = Date.now();
      }
    }

    isDecorativeBackgroundVideo(video) {
      if (TS.isKnownStreamingHost()) return false;
      const isMutedLoop = video.muted && video.loop && !video.controls;
      if (!isMutedLoop) return false;
      const shortOrNoAudio = !Number.isFinite(video.duration) || video.duration < 45;
      return shortOrNoAudio;
    }

    isVideoInFullscreen(video) {
      const fs = document.fullscreenElement;
      if (!fs) return false;
      return fs === video || fs.contains(video);
    }

    isVideoVisible(video, rect) {
      if (!video.isConnected) return false;
      if (rect.width < C.MIN_VIDEO_WIDTH || rect.height < C.MIN_VIDEO_HEIGHT) {
        return false;
      }
      if (
        rect.bottom <= 0 ||
        rect.right <= 0 ||
        rect.top >= window.innerHeight ||
        rect.left >= window.innerWidth
      ) {
        return false;
      }
      const style = window.getComputedStyle(video);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        parseFloat(style.opacity) === 0
      ) {
        return false;
      }
      return true;
    }

    isVideoEligible(video, settings) {
      if (!video || !video.isConnected) return false;
      if (video.readyState < 1 || video.videoWidth === 0 || video.videoHeight === 0) {
        return false;
      }
      if (this.isDecorativeBackgroundVideo(video)) return false;

      const rect = video.getBoundingClientRect();
      if (!this.isVideoVisible(video, rect)) return false;

      if (!settings.onlyWhenPlaying) {
        return true;
      }

      const isActivelyPlaying = !video.paused && !video.ended && video.readyState >= 2;
      if (isActivelyPlaying) {
        const state = this._getState(video);
        state.everPlayed = true;
        state.lastPlayedAt = Date.now();
        return true;
      }

      if (this.isVideoInFullscreen(video)) {
        return true;
      }

      // Allow resuming / adjusting a video that is already part of an active watch session
      const state = this._getState(video);
      const isKnownActiveSession = TS.isKnownStreamingHost() && video.readyState >= 2;
      if (
        (state.everPlayed || state.pausedByTouchStream || isKnownActiveSession) &&
        !video.ended &&
        video.currentTime > 0
      ) {
        return true;
      }

      return false;
    }

    findVideoAtPoint(clientX, clientY, settings) {
      this.scanForVideos();

      let bestVideo = null;
      let bestScore = -1;

      for (const video of this.videos) {
        if (!this.isVideoEligible(video, settings)) continue;
        const rect = video.getBoundingClientRect();
        if (
          clientX < rect.left ||
          clientX > rect.right ||
          clientY < rect.top ||
          clientY > rect.bottom
        ) {
          continue;
        }

        if (!this._isVideoExposedAtPoint(video, clientX, clientY)) {
          continue;
        }

        let score = rect.width * rect.height;
        if (this.isVideoInFullscreen(video)) score += 1e9;
        if (!video.paused) score += 1e8;

        if (score > bestScore) {
          bestScore = score;
          bestVideo = video;
        }
      }

      return bestVideo;
    }

    _isVideoExposedAtPoint(video, clientX, clientY) {
      if (typeof document.elementsFromPoint !== 'function') return true;
      const stack = document.elementsFromPoint(clientX, clientY);
      if (!stack || stack.length === 0) return true;

      const videoIdx = stack.indexOf(video);
      if (videoIdx === -1) {
        const top = stack[0];
        return !(top && top.closest && top.closest('[role="dialog"], dialog, [aria-modal="true"]'));
      }

      for (let i = 0; i < videoIdx; i++) {
        const el = stack[i];
        if (!el || el === document.documentElement || el === document.body) continue;
        if (el.id === 'touchstream-root') continue;
        if (el.closest && el.closest('[role="dialog"], dialog, [aria-modal="true"]')) {
          return false;
        }
      }
      return true;
    }

    getBottomControlMargin(videoRect) {
      return TS.clamp(videoRect.height * 0.14, 52, 96);
    }

    getTopControlMargin(videoRect) {
      return TS.clamp(videoRect.height * 0.10, 38, 70);
    }

    _isVisibleInteractiveElement(el) {
      try {
        const style = window.getComputedStyle(el);
        if (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          style.pointerEvents === 'none' ||
          parseFloat(style.opacity) === 0
        ) {
          return false;
        }
      } catch {
        // Default to interactive if style cannot be read
      }
      return true;
    }

    _isVideoSurfaceBackdrop(node, videoRect) {
      if (!videoRect || videoRect.width <= 0 || videoRect.height <= 0) return false;
      const tag = node.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'A') {
        return false;
      }

      const role = node.getAttribute('role');
      if (role !== 'button' && tag !== 'BUTTON') {
        return false;
      }

      try {
        if (
          node.matches(
            '.player-controls, .ytp-chrome-bottom, .ytp-chrome-top, .ytp-popup, .ytp-panel, .ytp-ad-skip-button-container, .ytp-endscreen-content, .vjs-control-bar, .plyr__controls, .shaka-controls-button-panel, [role="slider"], [role="menu"], [role="dialog"], [aria-modal="true"]'
          )
        ) {
          return false;
        }
      } catch {
        // Ignore selector errors
      }

      if ((node.textContent || '').trim().length > 0) {
        return false;
      }

      const rect = node.getBoundingClientRect();
      return (
        rect.width >= videoRect.width * 0.65 &&
        rect.height >= videoRect.height * 0.65 &&
        rect.left <= videoRect.left + videoRect.width * 0.2 &&
        rect.right >= videoRect.right - videoRect.width * 0.2 &&
        rect.top <= videoRect.top + videoRect.height * 0.2 &&
        rect.bottom >= videoRect.bottom - videoRect.height * 0.2
      );
    }

    isEventOnDomInteractiveControl(event, videoRect = null) {
      const path = typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
      for (const node of path) {
        if (!(node instanceof Element)) continue;
        if (node.tagName === 'VIDEO' || node === document.body || node === document.documentElement) {
          break;
        }
        if (node.id === 'touchstream-root' || node.hasAttribute('data-ts-control')) continue;
        try {
          if (node.matches(TS.INTERACTIVE_SELECTORS) && this._isVisibleInteractiveElement(node)) {
            if (this._isVideoSurfaceBackdrop(node, videoRect)) {
              continue;
            }
            return true;
          }
        } catch {
          // Ignore invalid selector matches
        }
      }
      return false;
    }

    isPointInShieldedMediaArea(event, videoRect, clientX, clientY) {
      if (
        clientX < videoRect.left ||
        clientX > videoRect.right ||
        clientY < videoRect.top ||
        clientY > videoRect.bottom
      ) {
        return false;
      }

      // Always keep the bottom control bar (seekbar, play, settings, fullscreen) directly touchable
      const bottomMargin = this.getBottomControlMargin(videoRect);
      if (clientY >= videoRect.bottom - bottomMargin) {
        return false;
      }

      // Never block visible interactive buttons, menus, skip-ad prompts, or overlays
      if (this.isEventOnDomInteractiveControl(event, videoRect)) {
        return false;
      }

      return true;
    }

    isTouchOnInteractiveControl(event, videoRect, clientX, clientY, settings) {
      if (settings.safeControlMargins) {
        const bottomMargin = this.getBottomControlMargin(videoRect);
        const topMargin = this.getTopControlMargin(videoRect);
        if (clientY >= videoRect.bottom - bottomMargin) return true;
        if (clientY <= videoRect.top + topMargin) return true;
      }

      return this.isEventOnDomInteractiveControl(event, videoRect);
    }

    destroy() {
      this.observer?.disconnect();
      this.observer = null;
      document.removeEventListener('play', this._onGlobalMediaEvent, true);
      document.removeEventListener('playing', this._onGlobalMediaEvent, true);
      document.removeEventListener('emptied', this._onGlobalEmptied, true);
      this.videos.clear();
    }
  }

  TS.VideoDetector = VideoDetector;
})();