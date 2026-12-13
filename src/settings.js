(() => {
  const TS = (globalThis.__TouchStream = globalThis.__TouchStream || {});

  class SettingsManager {
    constructor() {
      this.current = { ...TS.DEFAULT_SETTINGS };
      this.listeners = new Set();
      this._boundOnChanged = this._handleStorageChange.bind(this);
    }

    async init() {
      try {
        if (chrome?.storage?.sync) {
          const stored = await chrome.storage.sync.get(TS.DEFAULT_SETTINGS);
          this.current = this._sanitize(stored);
          chrome.storage.onChanged.addListener(this._boundOnChanged);
        }
      } catch {
        this.current = { ...TS.DEFAULT_SETTINGS };
      }
      this._notify();
      return this.current;
    }

    _sanitize(raw) {
      const merged = { ...TS.DEFAULT_SETTINGS, ...(raw || {}) };
      merged.enabled =
        typeof merged.enabled === 'boolean' ? merged.enabled : TS.DEFAULT_SETTINGS.enabled;
      merged.onlyWhenPlaying = Boolean(merged.onlyWhenPlaying);
      merged.centerTapPlayPause = Boolean(merged.centerTapPlayPause);
      merged.centerTapControlsOverlay = Boolean(merged.centerTapControlsOverlay);
      merged.showBackButton = Boolean(merged.showBackButton);
      merged.blockVideoTouchThrough = Boolean(merged.blockVideoTouchThrough);
      merged.sideDoubleTapSeek = Boolean(merged.sideDoubleTapSeek);
      merged.safeControlMargins = Boolean(merged.safeControlMargins);
      merged.allowBrightnessBoost = Boolean(merged.allowBrightnessBoost);
      merged.showZoneHints = Boolean(merged.showZoneHints);
      merged.sensitivity = TS.clamp(Number(merged.sensitivity) || 1.0, 0.5, 2.0);
      merged.leftZoneRatio = TS.clamp(Number(merged.leftZoneRatio) || 0.30, 0.18, 0.40);
      merged.rightZoneRatio = TS.clamp(Number(merged.rightZoneRatio) || 0.30, 0.18, 0.40);
      merged.disabledHosts = Array.isArray(merged.disabledHosts)
        ? merged.disabledHosts
            .filter((h) => typeof h === 'string')
            .map((h) => h.toLowerCase())
        : [];
      return merged;
    }

    _handleStorageChange(changes, areaName) {
      if (areaName !== 'sync') return;
      const next = { ...this.current };
      let dirty = false;
      for (const [key, change] of Object.entries(changes)) {
        if (key in TS.DEFAULT_SETTINGS) {
          next[key] = change.newValue;
          dirty = true;
        }
      }
      if (dirty) {
        this.current = this._sanitize(next);
        this._notify();
      }
    }

    isEnabledForCurrentSite() {
      if (!this.current.enabled) return false;
      const host = TS.getHostname();
      if (!host) return true;
      return !this.current.disabledHosts.includes(host);
    }

    subscribe(fn) {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    }

    _notify() {
      for (const fn of this.listeners) {
        try {
          fn(this.current);
        } catch {
          // Ignore listener errors
        }
      }
    }

    destroy() {
      try {
        chrome?.storage?.onChanged?.removeListener(this._boundOnChanged);
      } catch {
        // Ignore cleanup errors
      }
      this.listeners.clear();
    }
  }

  TS.SettingsManager = SettingsManager;
})();