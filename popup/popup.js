(() => {
  const DEFAULT_SETTINGS = {
    enabled: true,
    onlyWhenPlaying: true,
    centerTapPlayPause: true,
    centerTapControlsOverlay: true,
    showBackButton: true,
    blockVideoTouchThrough: true,
    sideDoubleTapSeek: true,
    safeControlMargins: true,
    allowBrightnessBoost: false,
    showZoneHints: true,
    sensitivity: 1.0,
    leftZoneRatio: 0.30,
    rightZoneRatio: 0.30,
    disabledHosts: []
  };

  const els = {
    shell: document.getElementById('shell'),
    enabled: document.getElementById('enabled'),
    globalStateBadge: document.getElementById('globalStateBadge'),
    onlyWhenPlaying: document.getElementById('onlyWhenPlaying'),
    centerTapPlayPause: document.getElementById('centerTapPlayPause'),
    centerTapControlsOverlay: document.getElementById('centerTapControlsOverlay'),
    showBackButton: document.getElementById('showBackButton'),
    blockVideoTouchThrough: document.getElementById('blockVideoTouchThrough'),
    sideDoubleTapSeek: document.getElementById('sideDoubleTapSeek'),
    safeControlMargins: document.getElementById('safeControlMargins'),
    allowBrightnessBoost: document.getElementById('allowBrightnessBoost'),
    showZoneHints: document.getElementById('showZoneHints'),
    sensitivity: document.getElementById('sensitivity'),
    sensitivityVal: document.getElementById('sensitivityVal'),
    zoneWidth: document.getElementById('zoneWidth'),
    zoneWidthVal: document.getElementById('zoneWidthVal'),
    siteCard: document.getElementById('siteCard'),
    siteStatusDot: document.getElementById('siteStatusDot'),
    siteHost: document.getElementById('siteHost'),
    mediaStatus: document.getElementById('mediaStatus'),
    siteToggleLabel: document.getElementById('siteToggleLabel'),
    siteStateBadge: document.getElementById('siteStateBadge'),
    siteEnabled: document.getElementById('siteEnabled'),
    resetBrightnessBtn: document.getElementById('resetBrightnessBtn'),
    resetDefaultsBtn: document.getElementById('resetDefaultsBtn'),
    gestureMap: document.querySelector('.gesture-map'),
    leftZoneHint: document.getElementById('leftZoneHint'),
    centerZoneTitle: document.getElementById('centerZoneTitle'),
    rightZoneHint: document.getElementById('rightZoneHint'),
    centerControlsRow: document.getElementById('centerControlsRow'),
    backButtonRow: document.getElementById('backButtonRow')
  };

  let settings = { ...DEFAULT_SETTINGS };
  let activeTabId = null;
  let activeHost = '';
  let lastTabStatus = null;
  let tabStatusChecked = false;
  let tabStatusFailed = false;

  function renderMediaStatus() {
    if (!settings.enabled) {
      els.mediaStatus.textContent = 'Turned off globally';
      els.mediaStatus.className = 'status-pill off';
      return;
    }

    if (!activeHost) {
      els.mediaStatus.textContent = tabStatusFailed
        ? 'System page'
        : 'Open a video site to use gestures';
      els.mediaStatus.className = 'status-pill';
      return;
    }

    if (settings.disabledHosts.includes(activeHost)) {
      els.mediaStatus.textContent = 'Turned off on this site';
      els.mediaStatus.className = 'status-pill off';
      return;
    }

    if (!tabStatusChecked) {
      els.mediaStatus.textContent = 'Checking tab...';
      els.mediaStatus.className = 'status-pill';
      return;
    }

    if (tabStatusFailed || !lastTabStatus) {
      els.mediaStatus.textContent = 'Reload tab to activate';
      els.mediaStatus.className = 'status-pill';
      return;
    }

    if (lastTabStatus.playingVideos > 0) {
      els.mediaStatus.textContent = 'Video playing — gestures active';
      els.mediaStatus.className = 'status-pill active';
    } else if (lastTabStatus.eligibleVideos > 0) {
      els.mediaStatus.textContent = 'Video session ready';
      els.mediaStatus.className = 'status-pill active';
    } else if (lastTabStatus.totalVideos > 0) {
      els.mediaStatus.textContent = 'Video paused / idle';
      els.mediaStatus.className = 'status-pill';
    } else {
      els.mediaStatus.textContent = 'No video detected on page';
      els.mediaStatus.className = 'status-pill';
    }
  }

  function render() {
    const globalOn = Boolean(settings.enabled);
    els.enabled.checked = globalOn;
    els.shell?.classList.toggle('is-global-off', !globalOn);
    if (els.globalStateBadge) {
      els.globalStateBadge.textContent = globalOn ? 'ON' : 'OFF';
      els.globalStateBadge.className = `state-badge ${globalOn ? 'on' : 'off'}`;
    }

    els.onlyWhenPlaying.checked = settings.onlyWhenPlaying;
    els.centerTapPlayPause.checked = settings.centerTapPlayPause;
    els.centerTapControlsOverlay.checked = settings.centerTapControlsOverlay;
    els.showBackButton.checked = settings.showBackButton;
    els.blockVideoTouchThrough.checked = settings.blockVideoTouchThrough;
    els.sideDoubleTapSeek.checked = settings.sideDoubleTapSeek;
    els.safeControlMargins.checked = settings.safeControlMargins;
    els.allowBrightnessBoost.checked = settings.allowBrightnessBoost;
    els.showZoneHints.checked = settings.showZoneHints;

    els.sensitivity.value = String(settings.sensitivity);
    els.sensitivityVal.textContent = `${Number(settings.sensitivity).toFixed(1)}x`;

    const pct = Math.round(settings.leftZoneRatio * 100);
    els.zoneWidth.value = String(pct);
    els.zoneWidthVal.textContent = `${pct}%`;
    if (els.gestureMap) {
      els.gestureMap.style.gridTemplateColumns = `${pct}% ${100 - pct * 2}% ${pct}%`;
    }

    if (els.leftZoneHint) {
      els.leftZoneHint.textContent = settings.sideDoubleTapSeek ? 'Slide ↑↓ · 2× -10s' : 'Slide ↑ ↓';
    }
    if (els.rightZoneHint) {
      els.rightZoneHint.textContent = settings.sideDoubleTapSeek ? 'Slide ↑↓ · 2× +10s' : 'Slide ↑ ↓';
    }
    if (els.centerZoneTitle) {
      if (!settings.centerTapPlayPause) {
        els.centerZoneTitle.textContent = 'Tap Off';
      } else {
        els.centerZoneTitle.textContent = settings.centerTapControlsOverlay
          ? 'Show Controls'
          : 'Play / Pause';
      }
    }

    els.centerControlsRow?.classList.toggle('dimmed', !settings.centerTapPlayPause);
    els.backButtonRow?.classList.toggle(
      'dimmed',
      !settings.centerTapPlayPause || !settings.centerTapControlsOverlay
    );

    if (!activeHost) {
      els.siteHost.textContent = 'Unsupported page';
      els.siteEnabled.checked = false;
      els.siteEnabled.disabled = true;
      els.siteToggleLabel?.classList.add('disabled');
      els.siteStateBadge.textContent = 'N/A';
      els.siteStateBadge.className = 'state-badge neutral';
      els.siteStatusDot.className = 'status-dot neutral';
      els.siteCard.classList.remove('is-on', 'is-off');
    } else {
      const isSiteDisabled = settings.disabledHosts.includes(activeHost);
      const isActiveHere = globalOn && !isSiteDisabled;
      els.siteHost.textContent = activeHost;
      els.siteEnabled.disabled = !globalOn;
      els.siteEnabled.checked = isActiveHere;
      els.siteToggleLabel?.classList.toggle('disabled', !globalOn);
      els.siteStateBadge.textContent = isActiveHere ? 'ON' : 'OFF';
      els.siteStateBadge.className = `state-badge ${isActiveHere ? 'on' : 'off'}`;
      els.siteStatusDot.className = `status-dot ${isActiveHere ? 'on' : 'off'}`;
      els.siteCard.classList.toggle('is-on', isActiveHere);
      els.siteCard.classList.toggle('is-off', !isActiveHere);
    }

    renderMediaStatus();
  }

  async function savePatch(patch) {
    settings = { ...settings, ...patch };
    render();
    await chrome.storage.sync.set(patch);
  }

  async function refreshTabStatus() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) return;
      activeTabId = tab.id ?? null;

      if (tab.url && /^https?:\/\//i.test(tab.url)) {
        activeHost = new URL(tab.url).hostname.toLowerCase();
      } else {
        activeHost = '';
      }
      render();

      if (activeTabId === null || !activeHost) {
        tabStatusChecked = true;
        tabStatusFailed = false;
        lastTabStatus = null;
        renderMediaStatus();
        return;
      }

      const status = await chrome.tabs.sendMessage(activeTabId, {
        type: 'TOUCHSTREAM_GET_STATUS'
      });

      tabStatusChecked = true;
      tabStatusFailed = !status;
      lastTabStatus = status || null;
      renderMediaStatus();
    } catch {
      tabStatusChecked = true;
      tabStatusFailed = true;
      lastTabStatus = null;
      renderMediaStatus();
    }
  }

  function bindEvents() {
    const toggleKeys = [
      'enabled',
      'onlyWhenPlaying',
      'centerTapPlayPause',
      'centerTapControlsOverlay',
      'showBackButton',
      'blockVideoTouchThrough',
      'sideDoubleTapSeek',
      'safeControlMargins',
      'allowBrightnessBoost',
      'showZoneHints'
    ];

    for (const key of toggleKeys) {
      els[key].addEventListener('change', (e) => {
        savePatch({ [key]: e.target.checked });
      });
    }

    els.sensitivity.addEventListener('input', (e) => {
      const val = Math.round(Number(e.target.value) * 10) / 10;
      savePatch({ sensitivity: val });
    });

    els.zoneWidth.addEventListener('input', (e) => {
      const ratio = Number(e.target.value) / 100;
      savePatch({ leftZoneRatio: ratio, rightZoneRatio: ratio });
    });

    els.siteEnabled.addEventListener('change', (e) => {
      if (!activeHost || !settings.enabled) return;
      const set = new Set(settings.disabledHosts);
      if (e.target.checked) {
        set.delete(activeHost);
      } else {
        set.add(activeHost);
      }
      savePatch({ disabledHosts: Array.from(set) });
    });

    els.resetBrightnessBtn.addEventListener('click', async () => {
      if (activeTabId === null) return;
      try {
        await chrome.tabs.sendMessage(activeTabId, { type: 'TOUCHSTREAM_RESET_BRIGHTNESS' });
      } catch {
        // Ignore if content script is unavailable
      }
    });

    els.resetDefaultsBtn.addEventListener('click', async () => {
      await savePatch({ ...DEFAULT_SETTINGS });
    });
  }

  async function init() {
    const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
    settings = {
      ...DEFAULT_SETTINGS,
      ...stored,
      enabled: typeof stored.enabled === 'boolean' ? stored.enabled : true,
      disabledHosts: Array.isArray(stored.disabledHosts)
        ? stored.disabledHosts
            .filter((h) => typeof h === 'string')
            .map((h) => h.toLowerCase())
        : []
    };
    bindEvents();
    render();
    await refreshTabStatus();
  }

  init();
})();