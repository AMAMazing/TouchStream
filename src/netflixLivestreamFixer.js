Z(() => {
  const TS = (globalThis.__TouchStream = globalThis.__TouchStream || {});
  const C = TS.GESTURE_CONSTANTS;

  const CMD_EVENT = 'touchstream:nf-cmd';
  const REQ_ATTR = 'tsNfReq';
  const RES_ATTR = 'tsNfRes';
  const TIME_PAIR_RX = /^(\d+:\d{2}(?::\d{2})?)\s*\/\s*(\d+:\d{2}(?::\d{2})?)$/;
  const SINGLE_TIME_RX = /^\d+:\d{2}(?::\d{2})?$/;

  const TIME_SCAN_ROOT_SELECTORS = [
    '#mon-controleur-netflix',
    '.netflix-timeline-wrapper',
    '.netflix-bottom-row',
    '.watch-video--bottom-controls-container',
    '.PlayerControlsNeo__bottom-controls',
    '.watch-video',
    '.NFPlayer'
  ].join(',');

  function pad2(n) {
    return n < 10 ? `0${n}` : String(n);
  }

  function parseTimestamp(str) {
    if (typeof str !== 'string') return null;
    const parts = str.trim().split(':').map((p) => Number(p));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) {
      const [mins, secs] = parts;
      if (secs >= 60) return null;
      return mins * 60 + secs;
    }
    if (parts.length === 3) {
      const [hrs, mins, secs] = parts;
      if (mins >= 60 || secs >= 60) return null;
      return hrs * 3600 + mins * 60 + secs;
    }
    return null;
  }

  function formatTimestamp(totalSeconds, referenceTotalStr) {
    const sec = Math.max(0, Math.floor(totalSeconds));
    const useHours = typeof referenceTotalStr === 'string' && referenceTotalStr.split(':').length === 3;
    if (useHours) {
      const hrs = Math.floor(sec / 3600);
      const mins = Math.floor((sec % 3600) / 60);
      const rem = sec % 60;
      return `${hrs}:${pad2(mins)}:${pad2(rem)}`;
    }
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${pad2(mins)}:${pad2(rem)}`;
  }

  class NetflixLivestreamFixer {
    constructor({ videoDetector } = {}) {
      this.videoDetector = videoDetector || null;
      this.active = false;

      this.cachedTimeEl = null;
      this.timeObserver = null;
      this.cachedBarEl = null;
      this.barObserver = null;
      this.pollTimer = null;
      this.lastDomScanAt = 0;

      this.lastWrittenTimeText = null;
      this.lastWrittenBarWidth = null;
      this.lastSeekState = null;

      this._onMediaSync = this._handleMediaSync.bind(this);
      this._onMediaReset = this._handleMediaReset.bind(this);
      this._onButtonClick = this._handleButtonClick.bind(this);
    }

    init() {
      if (!this._isRelevantPage()) return;
      this.active = true;

      document.addEventListener('timeupdate', this._onMediaSync, true);
      document.addEventListener('loadedmetadata', this._onMediaSync, true);
      document.addEventListener('durationchange', this._onMediaSync, true);
      document.addEventListener('playing', this._onMediaSync, true);
      document.addEventListener('pause', this._onMediaSync, true);
      document.addEventListener('seeked', this._onMediaSync, true);
      document.addEventListener('emptied', this._onMediaReset, true);
      window.addEventListener('click', this._onButtonClick, true);

      this.pollTimer = setInterval(() => {
        this._syncDisplay();
      }, 350);

      this._syncDisplay();
    }

    _isRelevantPage() {
      return (
        TS.isNetflixHost() ||
        Boolean(
          document.getElementById('netflix-rewind-10') ||
            document.getElementById('netflix-forward-10') ||
            document.getElementById('netflix-temps')
        )
      );
    }

    _sendBridgeCommand(payload) {
      const root = document.documentElement;
      if (!root) return null;
      try {
        delete root.dataset[RES_ATTR];
        root.dataset[REQ_ATTR] = JSON.stringify(payload);
        window.dispatchEvent(new Event(CMD_EVENT));
        const raw = root.dataset[RES_ATTR];
        delete root.dataset[RES_ATTR];
        if (!raw) return null;
        return JSON.parse(raw);
      } catch {
        return null;
      }
    }

    _getPlayerState() {
      if (!TS.isNetflixHost()) return null;
      const res = this._sendBridgeCommand({ action: 'getState' });
      return res && res.ok ? res : null;
    }

    _getActiveVideo() {
      if (this.videoDetector?.videos) {
        let best = null;
        let bestArea = -1;
        for (const v of this.videoDetector.videos) {
          if (!v.isConnected) continue;
          const r = v.getBoundingClientRect();
          const area = r.width * r.height;
          if (area > bestArea) {
            bestArea = area;
            best = v;
          }
        }
        if (best) return best;
      }
      return document.querySelector('video');
    }

    _handleMediaReset(event) {
      if (event.target instanceof HTMLVideoElement) {
        if (this.lastSeekState?.video === event.target) {
          this.lastSeekState = null;
        }
        this.lastWrittenTimeText = null;
        this.lastWrittenBarWidth = null;
      }
    }

    _handleMediaSync(event) {
      const video = event.target instanceof HTMLVideoElement ? event.target : this._getActiveVideo();
      if (!video) return;
      this._syncDisplay(video);
    }

    _handleButtonClick(event) {
      if (!this.active) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const btn = target.closest('#netflix-rewind-10, #netflix-forward-10');
      if (!btn) return;

      const video = this._getActiveVideo();
      if (!video) return;
      const state = this.getLivestreamState(video);
      if (!state.glitched) return;

      const delta = btn.id === 'netflix-forward-10' ? C.SEEK_STEP_SECONDS : -C.SEEK_STEP_SECONDS;
      if (this.seekRelative(video, delta)) {
        if (event.cancelable) event.preventDefault();
        event.stopImmediatePropagation();
      }
    }

    _isTimePairElement(el) {
      if (!el || !(el instanceof Element)) return false;
      if (el.id === 'touchstream-root' || el.closest?.('#touchstream-root')) return false;
      const tag = el.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'INPUT' || tag === 'TEXTAREA') return false;
      const text = (el.textContent || '').trim();
      if (text.length < 7 || text.length > 32 || !text.includes('/')) return false;
      if (!TIME_PAIR_RX.test(text)) return false;

      for (const child of el.children) {
        if (TIME_PAIR_RX.test((child.textContent || '').trim())) return false;
      }
      return true;
    }

    _searchRootForTimeElement(root) {
      if (!root || typeof root.querySelectorAll !== 'function') return null;

      try {
        const direct = root.querySelector?.('#netflix-temps');
        if (direct && this._isTimePairElement(direct)) return direct;
      } catch {
        // Ignore query errors
      }

      try {
        const containers = root.querySelectorAll(TIME_SCAN_ROOT_SELECTORS);
        for (const container of containers) {
          if (this._isTimePairElement(container)) return container;
          const descendants = container.querySelectorAll('*');
          for (const el of descendants) {
            if (this._isTimePairElement(el)) return el;
          }
        }
      } catch {
        // Ignore selector errors
      }

      try {
        const all = root.querySelectorAll('span, div, p, time');
        if (all.length <= 2500) {
          for (const el of all) {
            if (this._isTimePairElement(el)) return el;
          }
        }
      } catch {
        // Ignore scan errors
      }
      return null;
    }

    _findTimeDisplayElement() {
      const direct = document.getElementById('netflix-temps');
      if (direct && direct.isConnected && this._isTimePairElement(direct)) {
        this._attachTimeObserver(direct);
        return direct;
      }

      if (this.cachedTimeEl && this.cachedTimeEl.isConnected && this._isTimePairElement(this.cachedTimeEl)) {
        return this.cachedTimeEl;
      }

      const now = Date.now();
      if (now - this.lastDomScanAt < 450) return null;
      this.lastDomScanAt = now;

      let found = this._searchRootForTimeElement(document);
      if (!found) {
        const all = document.querySelectorAll('*');
        if (all.length <= 2500) {
          for (const el of all) {
            if (!el.shadowRoot) continue;
            found = this._searchRootForTimeElement(el.shadowRoot);
            if (found) break;
          }
        }
      }

      if (found) {
        this._attachTimeObserver(found);
      }
      return found;
    }

    _findProgressBarElement() {
      const bar = document.getElementById('netflix-barre-progression');
      if (bar && bar.isConnected) {
        this._attachBarObserver(bar);
        return bar;
      }
      return null;
    }

    _attachTimeObserver(el) {
      if (this.cachedTimeEl === el && this.timeObserver) return;
      this.timeObserver?.disconnect();
      this.cachedTimeEl = el;
      this.timeObserver = new MutationObserver(() => {
        const current = (el.textContent || '').trim();
        if (this.lastWrittenTimeText && current === this.lastWrittenTimeText) return;
        this._syncDisplay();
      });
      this.timeObserver.observe(el, {
        characterData: true,
        childList: true,
        subtree: true
      });
    }

    _attachBarObserver(el) {
      if (this.cachedBarEl === el && this.barObserver) return;
      this.barObserver?.disconnect();
      this.cachedBarEl = el;
      this.barObserver = new MutationObserver(() => {
        if (this.lastWrittenBarWidth && el.style.width === this.lastWrittenBarWidth) return;
        this._syncDisplay();
      });
      this.barObserver.observe(el, {
        attributes: true,
        attributeFilter: ['style']
      });
    }

    _readDomTimeInfo(el) {
      if (!el || !el.isConnected) return null;
      const text = (el.textContent || '').trim();
      const match = TIME_PAIR_RX.exec(text);
      if (!match) return null;

      const leftStr = match[1];
      const rightStr = match[2];
      const leftSec = parseTimestamp(leftStr);
      const rightSec = parseTimestamp(rightStr);
      if (leftSec === null || rightSec === null || rightSec <= 0) return null;

      return {
        el,
        text,
        leftStr,
        rightStr,
        leftSec,
        rightSec,
        isOwnFixedText: Boolean(this.lastWrittenTimeText && text === this.lastWrittenTimeText)
      };
    }

    _rewriteTimeElement(el, formattedActual, totalStr) {
      const nextFullText = `${formattedActual} / ${totalStr}`;
      this.lastWrittenTimeText = nextFullText;

      if ((el.textContent || '').trim() === nextFullText) return;

      if (el.childElementCount === 0) {
        el.textContent = nextFullText;
        return;
      }

      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      let updated = false;
      while (node) {
        const rawVal = node.nodeValue || '';
        const trimmed = rawVal.trim();
        if (TIME_PAIR_RX.test(trimmed)) {
          node.nodeValue = rawVal.replace(TIME_PAIR_RX, nextFullText);
          updated = true;
          break;
        }
        if (SINGLE_TIME_RX.test(trimmed)) {
          node.nodeValue = rawVal.replace(SINGLE_TIME_RX, formattedActual);
          updated = true;
          break;
        }
        node = walker.nextNode();
      }
      if (!updated) {
        el.textContent = nextFullText;
      }
    }

    _rewriteProgressBar(barEl, actualSeconds, durationSeconds) {
      if (!barEl || !barEl.isConnected || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
        return;
      }
      const pct = TS.clamp((actualSeconds / durationSeconds) * 100, 0, 100);
      const widthStr = `${pct.toFixed(2)}%`;
      this.lastWrittenBarWidth = widthStr;
      if (barEl.style.width !== widthStr) {
        barEl.style.width = widthStr;
      }
    }

    getLivestreamState(video = null) {
      if (!this.active && !this._isRelevantPage()) {
        return { glitched: false };
      }

      const targetVideo = video || this._getActiveVideo();
      const timeEl = this._findTimeDisplayElement();
      const domInfo = this._readDomTimeInfo(timeEl);
      const bridge = this._getPlayerState();

      const videoCurrent =
        targetVideo && Number.isFinite(targetVideo.currentTime) ? targetVideo.currentTime : null;
      const videoDuration =
        targetVideo && Number.isFinite(targetVideo.duration) && targetVideo.duration > 0
          ? targetVideo.duration
          : null;

      const playerCurrent =
        bridge && Number.isFinite(bridge.currentTimeMs) ? bridge.currentTimeMs / 1000 : null;
      const playerDuration =
        bridge && Number.isFinite(bridge.durationMs) && bridge.durationMs > 60000
          ? bridge.durationMs / 1000
          : null;

      // Primary path: Netflix Cadmium API reports true playback position & duration,
      // while the underlying MSE <video> timeline is offset on finished livestreams.
      if (playerCurrent !== null && playerDuration !== null && playerDuration > 60) {
        const playerInRange = playerCurrent >= 0 && playerCurrent <= playerDuration + 5;
        const videoTimeDesynced =
          videoCurrent !== null && Math.abs(videoCurrent - playerCurrent) > 30;
        const videoExceedsDuration =
          (videoCurrent !== null && videoCurrent > playerDuration + 10) ||
          (videoDuration !== null && videoDuration > playerDuration + 30);
        const domTimeGlitched =
          Boolean(domInfo && !domInfo.isOwnFixedText) &&
          (domInfo.leftSec > playerDuration + 2 || Math.abs(domInfo.leftSec - playerCurrent) > 30);

        if (playerInRange && (videoTimeDesynced || videoExceedsDuration || domTimeGlitched)) {
          return {
            glitched: true,
            source: 'cadmium',
            durationSeconds: playerDuration,
            actualSeconds: TS.clamp(playerCurrent, 0, playerDuration),
            videoCurrent,
            videoDuration,
            domInfo
          };
        }

        return {
          glitched: false,
          source: 'cadmium',
          durationSeconds: playerDuration,
          actualSeconds: TS.clamp(playerCurrent, 0, playerDuration),
          domInfo
        };
      }

      // Fallback when Cadmium bridge is unavailable: detect raw DOM time > duration
      const fallbackDuration = domInfo?.rightSec > 60 ? domInfo.rightSec : null;
      const fallbackRaw =
        domInfo && !domInfo.isOwnFixedText ? domInfo.leftSec : videoCurrent;

      if (fallbackDuration !== null && fallbackRaw !== null && fallbackRaw > fallbackDuration + 2) {
        const multiple = Math.floor(fallbackRaw / fallbackDuration);
        const actualSeconds = TS.clamp(fallbackRaw - multiple * fallbackDuration, 0, fallbackDuration);
        return {
          glitched: true,
          source: 'fallback',
          durationSeconds: fallbackDuration,
          actualSeconds,
          videoCurrent,
          videoDuration,
          domInfo
        };
      }

      return { glitched: false, domInfo };
    }

    _syncDisplay(video = null) {
      if (!this.active) return;
      const state = this.getLivestreamState(video);
      if (!state.glitched) {
        this.lastWrittenTimeText = null;
        this.lastWrittenBarWidth = null;
        return;
      }

      let displaySeconds = state.actualSeconds;
      const now = Date.now();
      if (
        this.lastSeekState &&
        now - this.lastSeekState.time <= 950 &&
        Math.abs(state.actualSeconds - this.lastSeekState.targetActual) > 3
      ) {
        displaySeconds = this.lastSeekState.targetActual;
      }

      const totalStr = state.domInfo?.rightStr || formatTimestamp(state.durationSeconds, '00:00');
      const formattedActual = formatTimestamp(displaySeconds, totalStr);

      if (state.domInfo?.el) {
        this._rewriteTimeElement(state.domInfo.el, formattedActual, totalStr);
      }

      const barEl = this._findProgressBarElement();
      if (barEl) {
        this._rewriteProgressBar(barEl, displaySeconds, state.durationSeconds);
      }
    }

    seekRelative(video, deltaSeconds) {
      if (!video || !video.isConnected) return false;
      const state = this.getLivestreamState(video);
      if (!state.glitched || !Number.isFinite(state.durationSeconds) || state.durationSeconds <= 0) {
        return false;
      }

      const now = Date.now();
      const chainWindowMs = C.SEEK_CHAIN_WINDOW_MS + 450;
      const useChainedBase =
        this.lastSeekState &&
        this.lastSeekState.video === video &&
        now - this.lastSeekState.time <= chainWindowMs;

      const baseActual = useChainedBase ? this.lastSeekState.targetActual : state.actualSeconds;
      const maxActual = Math.max(0, state.durationSeconds - 1);
      const targetActual = TS.clamp(baseActual + deltaSeconds, 0, maxActual);

      this.lastSeekState = {
        video,
        targetActual,
        time: now
      };

      let sought = false;
      if (TS.isNetflixHost()) {
        const res = this._sendBridgeCommand({
          action: 'seek',
          targetMs: Math.round(targetActual * 1000)
        });
        if (res && res.ok) {
          sought = true;
        }
      }

      if (sought) {
        const totalStr = state.domInfo?.rightStr || formatTimestamp(state.durationSeconds, '00:00');
        const formattedTarget = formatTimestamp(targetActual, totalStr);
        if (state.domInfo?.el) {
          this._rewriteTimeElement(state.domInfo.el, formattedTarget, totalStr);
        }
        const barEl = this._findProgressBarElement();
        if (barEl) {
          this._rewriteProgressBar(barEl, targetActual, state.durationSeconds);
        }
      }

      return sought;
    }

    destroy() {
      this.active = false;
      document.removeEventListener('timeupdate', this._onMediaSync, true);
      document.removeEventListener('loadedmetadata', this._onMediaSync, true);
      document.removeEventListener('durationchange', this._onMediaSync, true);
      document.removeEventListener('playing', this._onMediaSync, true);
      document.removeEventListener('pause', this._onMediaSync, true);
      document.removeEventListener('seeked', this._onMediaSync, true);
      document.removeEventListener('emptied', this._onMediaReset, true);
      window.removeEventListener('click', this._onButtonClick, true);
      this.timeObserver?.disconnect();
      this.timeObserver = null;
      this.barObserver?.disconnect();
      this.barObserver = null;
      if (this.pollTimer) {
        clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
      this.cachedTimeEl = null;
      this.cachedBarEl = null;
      this.lastSeekState = null;
    }
  }

  TS.NetflixLivestreamFixer = NetflixLivestreamFixer;
})();