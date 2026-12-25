# WatchMeter

A mobile-first Progressive Web App (PWA) for measuring and tracking wristwatch accuracy against NTP-synced reference time.

## Features

- **Tap-at-12 Measurement**: Captures the exact timestamp synchronously on `pointerdown` as your watch's second hand crosses 12, with Screen Wake Lock and haptic feedback.
- **Smart Target Prediction**: Automatically suggests the upcoming full minute (`HH:MM:00`) by rounding to the nearest minute, with prior-run drift prediction, with `−1m` / `+1m` steppers for watches drifted over ±30 seconds.
- **Browser NTP-over-HTTP Sync**: Performs multi-sample HTTPS time probes (`gettimeapi.dev`, `time.now`, `Cloudflare Edge`) with Cristian's RTT-compensation and monotonic `performance.now()` anchoring, plus graceful device-clock fallback when offline. Detects when the device slept and re-syncs before accepting a reading.
- **Runs, Baselines & OLS Best-Fit Rate**: Segments tracking sessions at watch resets/baselines and computes interval and ordinary least-squares (OLS) rates in seconds/day. An average rate appears once a run spans 12 hours; below that, tap jitter dominates.
- **History Charts & Spec Bands**: Custom SVG chart toggling between Rate (s/d) with a shaded COSC/custom spec band and cumulative Offset (s).
- **Reference Clock**: Live 60-tick horological dial with 0.1 s readout and sync diagnostics for accurately setting your watch.
- **Backup** (Clock tab): Export and import all watches and readings as JSON. Data is stored only in your browser.
- **Android Installable PWA**: Offline-capable Workbox service worker and Web App Manifest (`display: "standalone"`).

## Development

```bash
npm install
npm run dev      # Start local dev server
npm test         # Run Vitest unit tests
npm run lint     # Run oxlint
npm run build    # Type-check & build production PWA bundle
```

## Deploying to GitHub Pages & Installing on Android

1. Push `main` to GitHub and enable **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Open `https://<your-username>.github.io/WatchMeter/` in Chrome on Android.
3. Tap the browser menu (**⋮**) → **Add to Home screen** / **Install app**.

## License

[MIT](LICENSE). Bundled third-party packages and the font keep their own licenses, listed in `THIRD_PARTY_LICENSES.txt` in the build output.
