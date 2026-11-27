# TouchStream

Native-feeling touch gestures (brightness, volume, play/pause controls, and double-tap seek) for web video in Chrome. Open-source, lightweight, zero-dependency, and tailored for 14-inch 2-in-1 laptops and tablets.

## Gestures

- **Left zone (default 30% width):** Slide up/down anywhere to adjust video brightness; double-tap to seek back 10s (keep tapping to chain -20s, -30s, ...).
- **Right zone (default 30% width):** Slide up/down anywhere to adjust video volume; double-tap to seek forward 10s (keep tapping to chain +20s, +30s, ...).
- **Center zone (default 40% width):** Tap to reveal the interactive Play/Pause button (plus optional top-right Back button) so you can press it intentionally, or switch to instant play/pause toggle in the popup. Dragging in the center yields cleanly to normal page scrolling.

## Default-On Smart Touch Options

1. **Tap middle to show Play / Pause (ON by default):** Tapping the middle zone reveals a floating Play (when paused) or Pause (when playing) button instead of immediately toggling playback. Tap the button to play/pause, or tap the middle again to dismiss.
2. **Top-right Back button (ON by default):** Displays a Back pill button in the top-right corner of the video while controls mode is shown (exits fullscreen first, or navigates back when not in fullscreen).
3. **Block touches above control bar (ON by default):** Shields touch events above the bottom control bar from leaking through to the underlying media element (preventing accidental YouTube context menus like Stats for Nerds or unwanted touch-hold popups) while keeping visible player controls and mouse input untouched.
4. **Double-tap sides to seek ±10s (ON by default):** Double-tap the left or right zone to jump -10s or +10s with multi-tap chaining, engineered to coexist cleanly with vertical brightness/volume slides.

## Smart Design for Large Touchscreens & Streaming Sites

- **Start anywhere (relative delta):** Sliding never snaps to the finger's absolute vertical position. Moving up increases and moving down decreases from the current level, with instant zero-slack re-anchoring if you hit 0% or 100% and reverse direction.
- **Ergonomic 14-inch scaling:** Full 0–100% adjustment maps to a comfortable clamped vertical stroke (155px–310px, customizable via the sensitivity slider), so you never need to drag across the entire screen.
- **Active media detection only:** Gestures activate only over real playing video sessions (and fullscreen or recently paused sessions so you can tap to resume). Decorative muted looping background videos and non-video pages are ignored.
- **YouTube, Netflix & HTML5 friendly:**
  - Cancels site press-and-hold timers (such as YouTube's 2x hold popup) and suppresses trailing click/contextmenu events.
  - Leaves interactive player controls (seekbar, settings menus, skip buttons) and configurable top/bottom safe margins untouched.
  - Uses a DRM-safe dimming scrim overlay for brightness (10%–100%) so Widevine/Netflix hardware video stays flicker-free, with an optional CSS boost up to 140% in the popup.
  - Shadow DOM floating HUD & controls automatically reparent into fullscreen containers so overlays remain visible in fullscreen mode.

## Install Locally (Load Unpacked)

1. Clone or download this repository.
2. Open `chrome://extensions` in Google Chrome.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `TouchStream` folder.
5. Open YouTube, Netflix, or any HTML5 video site and start using touch gestures on the player.

## Project Structure

- `manifest.json` — Chrome Extension Manifest V3 configuration
- `src/constants.js` — Defaults, gesture physics constants, and player control selectors
- `src/settings.js` — Synced extension settings manager with per-site toggles
- `src/videoDetector.js` — Active video session tracking, Shadow DOM scanning, and interactive control/shield area detection
- `src/brightnessController.js` — DRM-safe brightness dimmer overlay + optional CSS boost
- `src/hudOverlay.js` — Fullscreen-aware Shadow DOM glass HUD, interactive Play/Pause + Back overlay, and ±10s seek feedback
- `src/gestureEngine.js` — Relative-delta touch state machine, double-tap seek chaining, controls mode, and touch-through shielding
- `src/content.js` — Content script bootstrapper and popup message bridge
- `popup/` — Extension toolbar popup UI (`popup.html`, `popup.css`, `popup.js`)
- `icons/` — Extension icons (`16`, `48`, `128` px)

## License

MIT License — see `LICENSE`.