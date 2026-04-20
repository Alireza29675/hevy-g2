# Hevy G2 — Hevy workouts on Even Realities G2

Drive your Hevy routine from your G2 smart glasses. Pick a routine on the phone, then just glance at your glasses between sets: current exercise, target weight × reps, and what you lifted last time. One temple tap = set done, advance to next.

Built on the [Even Hub SDK](https://hub.evenrealities.com/docs) for G2 glasses. Uses the [Hevy public API](https://api.hevyapp.com/docs/) — requires a Hevy Pro subscription.

## What you see on the glasses

| Home | First-run tutorial | Superset |
|---|---|---|
| ![home](screenshots/01-picker.png) | ![tutorial](screenshots/02-tutorial.png) | ![superset](screenshots/05-session-superset.png) |

| Timer set (cardio / stretch) | Rep set (weight × reps) |
|---|---|
| ![timer](screenshots/03-session-timer.png) | ![plain](screenshots/04-session-plain.png) |

## Features

- **Routine picker on the phone.** Grouped by your Hevy folders.
- **Heads-up display while lifting.** Exercise name, set number, target, and last-session weight × reps — all glanceable on the glasses.
- **One tap per set.** No per-rep clicking. Single temple tap marks the set done and moves to the next.
- **Supersets handled.** Exercises that share a superset in Hevy round-robin correctly: A1 → B1 → A2 → B2 → …
- **Count-up timer** for duration / distance sets (stretches, cardio warmups) — runs on both the phone and the glasses in sync.
- **Last-session lookup.** Glasses show `Last: 20 kg × 12` from your most recent workout with that exercise (via `/v1/exercise_history`).
- **Double-tap to go back / exit.** Pops from session → picker, and from picker → host exit dialog (per Even Hub review guidelines).

## Requirements

- Even Realities G2 glasses + the Even Realities iOS/Android app (or the desktop simulator for dev)
- A Hevy account with **Pro** subscription — needed to get an API key at [hevy.com/settings?developer](https://hevy.com/settings?developer)
- Node 18+ for building from source

The API key is entered once on the phone WebView and stored via `bridge.setLocalStorage` — it never leaves your device.

## Install

### Sideload the prebuilt app

Download a `.ehpk` from Releases and install it through the Even Realities app's developer sideload flow (unlock by tapping the app version 7 times in the About screen).

### Build from source

```bash
git clone git@github.com:Alireza29675/hevy-g2.git
cd hevy-g2
npm install

npm run dev     # Terminal 1 — Vite on :5173
npm run sim     # Terminal 2 — desktop simulator (optional)
npm run qr      # Terminal 3 — sideload QR (edit -i in package.json to your LAN IP first)
```

Scan the QR from the Even Realities app, paste your Hevy API key in the phone WebView, and pick a routine.

## Scripts

- `npm run dev` — Vite dev server
- `npm run sim` — launches the desktop simulator at `http://localhost:5173`
- `npm run qr` — prints a sideload QR code (update `-i <your-ip>` in `package.json`)
- `npm run build` — typecheck + production build to `dist/`
- `npm run pack` — build, then pack into `hevy-g2.ehpk` for Even Hub upload

## How supersets work

In Hevy, exercises in the same routine with the same `superset_id` form a superset. When you run the routine here, the app flattens them into interleaved tracks:

```
Routine has Exercise A (3 sets), Exercise B (3 sets), same superset_id
→ Tracks: A1, B1, A2, B2, A3, B3
```

The glasses show `Superset A · Ex 1/2 · Round 1/3` while you're in one. Non-superset exercises are ordered normally (all sets of A, then all sets of B).

## Controls

| Input | Action |
|---|---|
| **Single tap** on temple | Mark the current set done → next set / exercise |
| **Double tap** (in session) | Back to routine picker |
| **Double tap** (on routine picker) | Invokes the host exit dialog |

## Project layout

```
src/
  main.ts       boot, route state, event routing, timer loop
  hevy.ts       Hevy API client + types + history→setIndex mapping
  session.ts    routine → tracks (superset round-robin), advance/goBack
  storage.ts    bridge-aware localStorage wrapper (bridge + window fallback)
  glasses.ts    2-container G2 layout, safe upgrade queue, view formatter
  phone.ts      phone WebView UI (setup → picker → session → done)
  styles.css    dark theme, mobile-first
app.json        Even Hub manifest (package_id, permissions, etc.)
```

## License

MIT — see [LICENSE](LICENSE).

## Not affiliated with Hevy or Even Realities

This is a personal project. Built on their public APIs and SDKs. No endorsement implied.
