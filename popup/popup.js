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
    enabled: document.getElementById('enabled'),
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
    siteHost: document.getElementById('siteHost'),
    mediaStatus: document.getElementById('mediaStatus'),
    siteToggleBtn: document.getElementById('siteToggleBtn'),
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

  function render() {
    els.enabled.checked = settings.enabled;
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
        els.centerZoneTitle.textContent = 'Center Off';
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
      els.siteToggleBtn.disabled = true;
      els.siteToggleBtn.textContent = 'Unavailable';
      els.siteToggleBtn.classList.remove('off');
    } else {
      els.siteHost.textContent = activeHost;
      els.siteToggleBtn.disabled = false;
      const isDisabled = settings.disabledHosts.includes(activeHost);
      els.siteToggleBtn.textContent = isDisabled ? 'Paused here' : 'Active here';
      els.siteToggleBtn.classList.toggle('off', isDisabled);
    }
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
        els.mediaStatus.textContent = 'Open a video site to use gestures';
        els.mediaStatus.classList.remove('active');
        return;
      }

      const status = await chrome.tabs.sendMessage(activeTabId, {
        type: 'TOUCHSTREAM_GET_STATUS'
      });

      if (!status) {
        els.mediaStatus.textContent = 'Reload tab to activate';
        els.mediaStatus.classList.remove('active');
        return;
      }

      if (status.playingVideos > 0) {
        els.mediaStatus.textContent = 'Video playing — gestures active';
        els.mediaStatus.classList.add('active');
      } else if (status.eligibleVideos > 0) {
        els.mediaStatus.textContent = 'Video session ready';
        els.mediaStatus.classList.add('active');
      } else if (status.totalVideos > 0) {
        els.mediaStatus.textContent = 'Video paused / idle';
        els.mediaStatus.classList.remove('active');
      } else {
        els.mediaStatus.textContent = 'No video detected on page';
        els.mediaStatus.classList.remove('active');
      }
    } catch {
      els.mediaStatus.textContent = activeHost ? 'Reload tab to activate' : 'System page';
      els.mediaStatus.classList.remove('active');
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

    els.siteToggleBtn.addEventListener('click', () => {
      if (!activeHost) return;
      const set = new Set(settings.disabledHosts);
      if (set.has(activeHost)) {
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
    settings = { ...DEFAULT_SETTINGS, ...stored };
    bindEvents();
    render();
    await refreshTabStatus();
  }

  init();
})();