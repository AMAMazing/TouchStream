(() => {
  if (globalThis.__TouchStreamNetflixBridgeLoaded) return;
  globalThis.__TouchStreamNetflixBridgeLoaded = true;

  const CMD_EVENT = 'touchstream:nf-cmd';
  const REQ_ATTR = 'tsNfReq';
  const RES_ATTR = 'tsNfRes';

  function getNetflixPlayer() {
    try {
      const api = window.netflix?.appContext?.state?.playerApp?.getAPI?.();
      const vp = api?.videoPlayer;
      if (!vp || typeof vp.getAllPlayerSessionIds !== 'function') return null;
      const ids = vp.getAllPlayerSessionIds();
      if (!Array.isArray(ids) || ids.length === 0) return null;
      const watchId =
        ids.find((id) => typeof id === 'string' && id.startsWith('watch-')) || ids[ids.length - 1];
      return vp.getVideoPlayerBySessionId(watchId) || null;
    } catch {
      return null;
    }
  }

  function handleCommand(req) {
    const player = getNetflixPlayer();
    if (!player) {
      return { ok: false, hasPlayer: false };
    }

    if (req.action === 'getState') {
      let currentTimeMs = null;
      let durationMs = null;
      let isLive = null;

      try {
        if (typeof player.getCurrentTime === 'function') {
          const val = player.getCurrentTime();
          if (Number.isFinite(val)) currentTimeMs = val;
        }
      } catch {
        // Ignore player API read error
      }

      try {
        if (typeof player.getDuration === 'function') {
          const val = player.getDuration();
          if (Number.isFinite(val) && val > 0) durationMs = val;
        }
      } catch {
        // Ignore player API read error
      }

      try {
        if (typeof player.isLive === 'function') {
          isLive = Boolean(player.isLive());
        }
      } catch {
        // Ignore player API read error
      }

      return { ok: true, hasPlayer: true, currentTimeMs, durationMs, isLive };
    }

    if (req.action === 'seek') {
      const targetMs = Number(req.targetMs);
      if (!Number.isFinite(targetMs) || typeof player.seek !== 'function') {
        return { ok: false, hasPlayer: true };
      }
      try {
        player.seek(Math.max(0, Math.round(targetMs)));
        return { ok: true, hasPlayer: true };
      } catch {
        return { ok: false, hasPlayer: true };
      }
    }

    return { ok: false, hasPlayer: true };
  }

  window.addEventListener(CMD_EVENT, () => {
    const root = document.documentElement;
    if (!root) return;
    const raw = root.dataset[REQ_ATTR];
    delete root.dataset[REQ_ATTR];
    if (!raw) return;

    let res = { ok: false };
    try {
      const req = JSON.parse(raw);
      res = handleCommand(req || {});
    } catch {
      res = { ok: false };
    }

    try {
      root.dataset[RES_ATTR] = JSON.stringify(res);
    } catch {
      // Ignore dataset write failure
    }
  });
})();