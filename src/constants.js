(() => {
  const TS = (globalThis.__TouchStream = globalThis.__TouchStream || {});

  TS.DEFAULT_SETTINGS = Object.freeze({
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
  });

  TS.GESTURE_CONSTANTS = Object.freeze({
    DEADZONE_PX: 14,
    VERTICAL_DOMINANCE_RATIO: 1.25,
    MAX_TAP_DURATION_MS: 280,
    MAX_TAP_MOVE_PX: 14,
    CLICK_SUPPRESS_MS: 450,
    DOUBLE_TAP_WINDOW_MS: 340,
    SEEK_CHAIN_WINDOW_MS: 680,
    DOUBLE_TAP_MAX_DIST_PX: 160,
    SEEK_STEP_SECONDS: 10,
    CONTROLS_HIDE_DELAY_MS: 3200,
    SEEK_HUD_DURATION_MS: 720,
    MIN_VIDEO_WIDTH: 220,
    MIN_VIDEO_HEIGHT: 130,
    MIN_TRAVEL_PX: 155,
    MAX_TRAVEL_PX: 310,
    TRAVEL_HEIGHT_FRACTION: 0.42,
    MIN_BRIGHTNESS: 0.10,
    MAX_BRIGHTNESS_SAFE: 1.0,
    MAX_BRIGHTNESS_BOOST: 1.40,
    HUD_HIDE_DELAY_MS: 850,
    PLAY_HUD_DURATION_MS: 620
  });

  TS.KNOWN_STREAMING_HOSTS = [
    'youtube.com',
    'youtu.be',
    'netflix.com',
    'primevideo.com',
    'amazon.com',
    'disneyplus.com',
    'hulu.com',
    'max.com',
    'hbomax.com',
    'twitch.tv',
    'vimeo.com',
    'crunchyroll.com',
    'bilibili.com',
    'plex.tv',
    'apple.com',
    'dailymotion.com',
    'peacocktv.com',
    'paramountplus.com',
    'myaew.com'
  ];

  // Interactive player UI selectors that TouchStream must never hijack
  TS.INTERACTIVE_SELECTORS = [
    'button',
    'a[href]',
    'input',
    'select',
    'textarea',
    'label',
    '[role="button"]',
    '[role="slider"]',
    '[role="menuitem"]',
    '[role="menuitemcheckbox"]',
    '[role="menuitemradio"]',
    '[role="checkbox"]',
    '[role="switch"]',
    '[role="tab"]',
    '[contenteditable="true"]',
    // YouTube controls & overlays
    '.ytp-chrome-bottom',
    '.ytp-chrome-top',
    '.ytp-popup',
    '.ytp-settings-menu',
    '.ytp-panel',
    '.ytp-ad-skip-button-container',
    '.ytp-skip-ad-button',
    '.ytp-ad-overlay-container',
    '.ytp-cards-teaser',
    '.ytp-ce-element',
    '.ytp-endscreen-content',
    '.ytp-autonav-endscreen-countdown-overlay',
    '.ytp-chapter-hover-container',
    '.ytp-progress-bar-container',
    // Netflix controls & prompts
    '[data-uia*="control"]',
    '[data-uia*="button"]',
    '[data-uia*="scrubber"]',
    '[data-uia*="timeline"]',
    '[data-uia*="skip"]',
    '[data-uia*="next-episode"]',
    '.watch-video--bottom-controls-container',
    '.watch-video--back-container',
    '.watch-video--flag-container',
    '.PlayerControlsNeo__bottom-controls',
    '.PlayerControlsNeo__top-controls',
    '.netflix-bottom-row',
    // Generic / Video.js / Plyr / Shaka / Twitch / Prime / Disney+
    '.vjs-control-bar',
    '.vjs-menu',
    '.plyr__controls',
    '.shaka-controls-button-panel',
    '.shaka-seek-bar-container',
    '[data-a-target="player-controls"]',
    '.player-controls',
    '.atvwebplayersdk-bottompanel-container',
    '.atvwebplayersdk-toppanel-container',
    '.btm-media-overlays-container .controls'
  ].join(',');

  TS.clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  TS.getHostname = () => {
    try {
      return (window.location.hostname || '').toLowerCase();
    } catch {
      return '';
    }
  };

  TS.isNetflixHost = () => {
    const host = TS.getHostname();
    return host === 'netflix.com' || host.endsWith('.netflix.com');
  };

  TS.isKnownStreamingHost = () => {
    const host = TS.getHostname();
    if (!host) return false;
    return TS.KNOWN_STREAMING_HOSTS.some(
      (domain) => host === domain || host.endsWith('.' + domain)
    );
  };
})();