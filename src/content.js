(() => {
  const TS = (globalThis.__TouchStream = globalThis.__TouchStream || {});
  if (TS.initialized) return;
  TS.initialized = true;

  const settingsManager = new TS.SettingsManager();
  const videoDetector = new TS.VideoDetector();
  const brightnessController = new TS.BrightnessController();
  const hudOverlay = new TS.HudOverlay();
  const playerControlsRevealer = new TS.PlayerControlsRevealer();
  const netflixLivestreamFixer = new TS.NetflixLivestreamFixer({ videoDetector });
  const gestureEngine = new TS.GestureEngine({
    settingsManager,
    videoDetector,
    brightnessController,
    hudOverlay,
    playerControlsRevealer,
    netflixLivestreamFixer
  });

  function handleSettingsUpdate(settings) {
    if (!settingsManager.isEnabledForCurrentSite()) {
      hudOverlay.hideImmediate();
      playerControlsRevealer.releaseAll();
      brightnessController.resetAll();
      return;
    }

    if (!settings.centerTapPlayPause || !settings.centerTapControlsOverlay) {
      hudOverlay.hideControls();
      playerControlsRevealer.releaseAll();
    } else {
      hudOverlay.setBackButtonVisible(settings.showBackButton);
    }

    if (!settings.allowBrightnessBoost) {
      for (const video of videoDetector.videos) {
        if (brightnessController.getBrightness(video) > 1.0) {
          brightnessController.setBrightness(video, 1.0, settings);
        }
      }
    }
  }

  function getFrameMediaStatus() {
    videoDetector.scanForVideos();
    const settings = settingsManager.current;
    let totalVideos = 0;
    let eligibleVideos = 0;
    let playingVideos = 0;

    for (const video of videoDetector.videos) {
      if (!video.isConnected) continue;
      totalVideos += 1;
      if (videoDetector.isVideoEligible(video, settings)) {
        eligibleVideos += 1;
      }
      if (!video.paused && !video.ended && video.readyState >= 2) {
        playingVideos += 1;
      }
    }

    return {
      host: TS.getHostname(),
      enabledForSite: settingsManager.isEnabledForCurrentSite(),
      totalVideos,
      eligibleVideos,
      playingVideos
    };
  }

  async function bootstrap() {
    await settingsManager.init();
    videoDetector.init();
    brightnessController.init();
    hudOverlay.init();
    netflixLivestreamFixer.init();
    gestureEngine.init();
    settingsManager.subscribe(handleSettingsUpdate);

    if (chrome?.runtime?.onMessage) {
      chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
        if (!message || typeof message.type !== 'string') return false;
        if (message.type === 'TOUCHSTREAM_GET_STATUS') {
          sendResponse(getFrameMediaStatus());
          return false;
        }
        if (message.type === 'TOUCHSTREAM_RESET_BRIGHTNESS') {
          for (const video of videoDetector.videos) {
            brightnessController.resetVideo(video);
          }
          brightnessController.resetAll();
          hudOverlay.hideImmediate();
          playerControlsRevealer.releaseAll();
          sendResponse({ ok: true });
          return false;
        }
        return false;
      });
    }

    window.addEventListener('pagehide', () => {
      hudOverlay.hideImmediate();
      playerControlsRevealer.releaseAll();
    });
  }

  TS.app = {
    settingsManager,
    videoDetector,
    brightnessController,
    hudOverlay,
    playerControlsRevealer,
    netflixLivestreamFixer,
    gestureEngine
  };

  bootstrap();
})();