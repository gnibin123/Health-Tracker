# CUT//TRACK

**Track smarter. Train stronger. Get leaner.**

A private, offline-first fitness and body-recomposition tracker that runs entirely in your browser. Daily check-ins in under a minute, honest energy-balance estimates, progressive-overload tracking for every lift, weight trends that ignore day-to-day noise, and weekly reviews written from your own data.

No account. No server. No tracking. Your data stays on your device — the only optional exception is syncing from your own Hevy account, which you switch on yourself.

## Run it

Requirements: Node.js 20+.

```bash
npm install
npm run dev          # http://localhost:5173
```

Production build (enables the service worker / offline mode):

```bash
npm run build
npx vite preview --port 4173   # http://localhost:4173
```

Service workers need a secure context: `localhost` works; on another device serve the `dist/` folder over HTTPS.

## Hosting on GitHub Pages (no npm needed to use it)

The workflow in `.github/workflows/deploy-pages.yml` runs the tests, builds the app for `https://<user>.github.io/<repo>/` and publishes it on every push to `main` or the development branch (or manually from the Actions tab).

One-time setup in GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**. Pages on a private repository needs a paid GitHub plan; on the free plan make the repository public (the code holds no personal data — your logs stay in your browser).

Deep links work via a `404.html` copy of the app, and after the first visit the service worker serves everything offline. Build the same thing locally with `BASE_PATH=/Health-Tracker/ npm run build:pages`.

## Install as an app
- **iPhone/iPad:** open in Safari → Share → *Add to Home Screen*.
- **Android:** Chrome → ⋮ → *Install app*.
- **Desktop:** Chrome/Edge → install icon in the address bar.

After the first load everything (fonts, icons, code) is cached, and the app works with no connection.

## Using it
1. **Onboarding** — three short steps (profile, goals, training week). Suggested values are pre-filled; change or skip anything.
2. **Today** — tap *Daily check-in* for weight, food and lifestyle. The energy gauge shows eaten vs. estimated burn; the hatched cyan segment is your estimated deficit.
3. **Nutrition** — log daily totals *or* individual meals (one source counts per day, never both). Save your common foods.
4. **Train** — start the day's session from your plan. Last time's numbers appear inline; new PRs light up as you log.
5. **Progress / Review** — trend weight, recomposition read-out, weekly and 30-day reviews.
6. **More → Data management** — back up regularly (the .zip includes photos). Browser storage can be cleared, so keep a copy elsewhere. Want to look around first? *Load sample data* fills eight weeks of example data on an empty install.

## Hevy sync (optional, Hevy Pro)
**More → Data management → Hevy sync**: paste the API key from hevy.com → Settings → Developer and tap **Connect**.
- Workouts import as completed sessions (warm-ups, RPE, supersets kept; drop/failure sets count as working sets). Pure cardio exercises become activity sessions.
- Exercises are matched to the library by name and equipment (e.g. "Bench Press (Barbell)" → Bench press, barbell); anything else becomes a custom exercise, so strength trends and PRs combine both apps.
- Later edits and deletions in Hevy carry over (incremental sync via Hevy's workout events).
- Body measurements (weight, body fat, tape) only fill days/fields you haven't entered yourself.
- Syncs on open (at most every 30 min, can be turned off) or with the sync button on Train. Your key stays on the device and is never put in backup files.

## How the numbers work
| Metric | Method |
| --- | --- |
| Energy balance | Intake − estimated expenditure (negative = estimated deficit). Shown separately from "remaining vs target". |
| Expenditure (TDEE) | Manual value (always wins) → trend-calibrated (≥18 complete intake days and ≥3 weekly weight averages in 28 days: avg intake − weight slope × 7,700 kcal/kg, with a stated range) → Mifflin-St Jeor × activity factor (±10%). |
| Exercise calories | Shown, but not added to expenditure unless you choose "add logged exercise calories" in Settings. |
| Weight trend | 7-day trailing average of available weigh-ins; rate = least-squares slope (≥4 weigh-ins over ≥10 days). |
| Volume | Σ reps × load over working sets (warm-ups excluded). Unilateral: load per side, ×2. Bodyweight: added load only. |
| Estimated 1RM | Epley, `weight × (1 + reps/30)`, for 1–12 reps only. |
| Strength trend | Fit over the last ≤4 comparable sessions; ±2.5% = maintaining. Needs 3 sessions. |
| Fat equivalent | Balance ÷ 7,700 kcal/kg — a labelled conversion, never measured fat loss. |

All coaching insights are deterministic rules over your logged data; when data is missing, the app says what it needs.

## Development
```bash
npm test             # unit + persistence tests (Vitest)
npm run e2e          # browser journeys (Playwright, builds and serves on :4173)
npx tsc -p . --noEmit
```
See `CLAUDE.md` for architecture and conventions, `PROGRESS.md` for status.
