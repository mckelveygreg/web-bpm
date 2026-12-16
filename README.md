# Web BPM

[![License](https://img.shields.io/badge/license-GPL--3.0-blue.svg)](LICENSE)
[![Deploy](https://github.com/mckelveygreg/web-bpm/actions/workflows/deploy.yml/badge.svg)](https://github.com/mckelveygreg/web-bpm/actions/workflows/deploy.yml)

A mobile-first progressive web app for tracking beats per minute in realtime. Built for live musicians who want to monitor tempo while performing.

**[Launch App →](https://mckelveygreg.com/web-bpm/)**

## Features

- **One tap to start** — The whole screen is the Start button. No target or details needed first
- **Tempo at a glance** — The band's tempo as wide as the phone, to read from a few feet away. It is outlined while it may still be a guess and solid once it is steady. Works without drums
- **Tempo history** — The last 3 minutes sit below the number. Tap them for the paper strip, which leans right when you speed up and left when you slow down
- **Target** — Tap along, drag, or press plus and minus to set one, and change or clear it mid-session. Live says how far ahead or behind you are, and both views mark it
- **Silent metronome** — The whole screen pulses at the target until the band's tempo is steady. Above 180 BPM, or if your device asks for less motion, only a small dot flashes. Clicks are separate, and off until you turn them on
- **Floating window** — Keep the tempo in sight while you read music in another app, where the browser supports it
- **Saved sessions** — Each session opens as a paper strip. Drag along it to hear any moment, and add a name, notes and a star
- **Audio recording** — On by default, at a low bitrate. Turn it off in Settings, where you can also see the space used and delete unstarred sessions together
- **Tuner** — Listens as soon as it opens. The note is solid when it's in tune, with reference tones below
- **Offline first** — Works without an internet connection after the first load, and updates itself when no session is running
- **Installable** — Add it to your home screen for a native app experience
- **Screen wake lock** — Keeps your screen on during a session so you can glance at tempo hands-free

## Tech Stack

- [React](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- [Vite](https://vite.dev/) + [vite-plugin-pwa](https://vite-pwa-org.netlify.app/)
- Plain CSS and hand-drawn SVG, with the browser's own buttons and dialogs ([why](docs/adr/0001-plain-css-instead-of-material-ui.md))
- [League Gothic](public/fonts/league-gothic.LICENSE.txt), served with the app so it works offline
- [fft.js](https://github.com/indutny/fft.js) — Spectrum analysis for tempo tracking
- [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API) via [idb](https://github.com/jakearchibald/idb) — Client-side session storage

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) 26, the version in `.nvmrc`
- [Yarn](https://yarnpkg.com/) 4, through Corepack: run `npm install -g corepack`, then `corepack enable`

### Install & Run

```bash
# Clone the repo
git clone https://github.com/mckelveygreg/web-bpm.git
cd web-bpm

# Install dependencies
yarn install

# Start dev server
yarn dev
```

Open [http://localhost:5173/web-bpm/](http://localhost:5173/web-bpm/) in your browser.

### Build

```bash
yarn build
```

Output goes to `dist/`. Preview the production build with `yarn preview`.

### Check

```bash
yarn lint
yarn test
yarn test:browser
```

`yarn test:browser` builds the app and drives it in a headless browser, with a generated beat as the microphone. Run `yarn playwright install chromium` once first.

### Tempo tracking

`src/tempo-tracker.ts` takes microphone audio and, if there is one, a target tempo. It measures how strongly notes are attacked over time, then finds the tempo that best fits the last 8 seconds: within 15% of the target, or from 60 to 180 BPM without one. A longer window is steadier; a shorter one reacts faster.

`yarn accuracy` scores it against real recordings, with and without a target. They are private, so the `recordings/` folder is ignored by git and this check doesn't run in CI. A git worktree without its own copy uses the main checkout's. Each recording needs two files:

- `recordings/wav/<name>.wav`: 16-bit mono, for example from `afconvert -f WAVE -d LEI16@48000 -c 1 in.m4a out.wav`
- `recordings/beats/<name>.pulse.txt`: reference times in seconds, one per line, two per beat (the boom and the chuck)

## Deployment

Every push to `main` deploys to GitHub Pages once lint and tests pass. See [.github/workflows/deploy.yml](.github/workflows/deploy.yml).

## Browser Compatibility

| Feature | Chrome/Edge | Firefox | Safari (iOS 16.4+) |
|---|---|---|---|
| Microphone access | ✅ | ✅ | ✅ |
| AudioWorklet (BPM) | ✅ | ✅ | ✅ |
| MediaRecorder | ✅ webm/opus | ✅ webm/opus | ✅ mp4/aac |
| IndexedDB | ✅ | ✅ | ✅ (50MB cap) |
| PWA Install | ✅ auto-prompt | ✅ | ⚠️ manual only |
| Wake Lock | ✅ | ✅ | ✅ (16.4+) |

> **Note:** HTTPS is required for microphone access and service workers. GitHub Pages provides this by default.

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

## License

[GPL-3.0](LICENSE) — Copyright 2026 Greg McKelvey
