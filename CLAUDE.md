# CUT//TRACK — project conventions

Private, offline-first personal fitness & body-recomposition PWA. Single user, no backend, no accounts, no analytics. All data lives in IndexedDB on the device.

The **only** network call is the optional, user-connected **Hevy sync** (`src/services/hevy`): off until the user pastes their own API key, talks only to `api.hevyapp.com`, key stored locally and stripped from backups (`stripSecrets`). Don't add other external calls.

## Commands
- `npm run dev` — dev server (service worker disabled in dev)
- `npm test` — Vitest unit/integration tests (jsdom + fake-indexeddb)
- `npm run e2e` — Playwright journeys against a production build on :4173 (`npx playwright test --trace off`). Kill any stray `vite preview` first: the config reuses an existing server.
- `npm run build` — typecheck + production build (+ service worker)
- `BASE_PATH=/<repo>/ npm run build:pages` — GitHub Pages build (sub-path `base`, adds `404.html` for deep links). CI: `.github/workflows/deploy-pages.yml`.
- `npx tsc -p . --noEmit` — typecheck only
- `node scripts/make-icons.mjs` — regenerate PWA PNG icons

## Stack
React 19, TypeScript, Vite 8, Tailwind CSS v4 (tokens in `src/styles/index.css` `@theme`), Recharts, Dexie (IndexedDB), lucide-react, vite-plugin-pwa, JSZip. Font: Archivo variable (bundled via @fontsource, uses width axis: `display` = 125% stretch for numbers/headings).

## Architecture
- `src/types` — domain types. `src/calculations` — **pure, tested** business logic (TDEE, energy balance, weight trends, strength, schedule, summaries, insights, recovery, achievements). No React here.
- `src/database` — Dexie schema (`db.ts`), seeds/defaults, `repo.ts` (all writes go through here; returns undo handles).
- `src/services` — backup/import/CSV, image compression, storage quota, drafts (localStorage), PWA, sample data.
- `src/hooks/useData.tsx` loads the whole dataset live into a `Snapshot`; screens derive everything with pure functions.
- `src/features/*` — screens. `src/components/*` — shared UI (forms, cards, charts, feedback, layout).

## Non-negotiable rules
- **Missing ≠ zero.** Optional numbers are `undefined` when not logged. `compact()` strips empties before writes. Never default a missing metric to 0 in calculations.
- **Local dates only**: `YYYY-MM-DD` via `utils/dates.ts` (local getters, noon-anchored parsing). Never `toISOString().slice(0,10)` for a log date.
- **Canonical units in storage**: kg, cm, km, minutes, hours. Convert only at the UI edge (`WeightField`, `LengthField`, `utils/units.ts`).
- **One record per day** for daily logs (PK `localDate`), weigh-ins and measurements (`&localDate` unique index).
- **Nutrition source of truth per day** (`nutritionMode`: `totals` | `meals`). Never add meal entries and daily totals together (`dayNutrition`).
- **Energy balance ≠ remaining**: balance = intake − estimated expenditure; remaining = target − intake. Label both separately.
- **Manual TDEE always overrides** estimates. All expenditure figures are labelled estimates with ranges.
- **Exercise calories are not added** to expenditure unless `calc.exerciseCalorieMode === 'add_logged'`.
- Strength comparisons only within the same exercise record (equipment is part of the exercise). Warm-ups excluded from volume. Epley 1RM only for 1–12 reps.
- Insights are deterministic rules over real data; say what is missing instead of inventing.
- Gamification rewards consistency only — never restriction, rapid loss or excess training.
- Schema changes: add a new `this.version(n)` with an `upgrade()` in `db.ts`; never edit old versions. Add a migration test.
- Charts: multi-series hues `CHART.series` were validated for the dark surface; keep a legend for ≥2 series, an sr-only summary and a table view (`ChartFrame`).
- Respect `prefers-reduced-motion`; keep tap targets ≥ 44px; numeric inputs use `NumberField` (numeric keyboard, inline validation).
- Hevy imports: stable ids (`hevy_<workoutId>`), exercise matching by name **and** equipment only, body data never overwrites values without `source: 'hevy'`. Spec: https://api.hevyapp.com/docs.json. Tests mock `fetch` with spec-shaped fixtures.
- Never hard-code absolute app URLs (`/assets`, `/index.html`): the app may run under a sub-path. Use router links, `import.meta.env.BASE_URL`, or relative manifest/SW paths.
- Horizontal scroll wrappers must be `relative` (absolutely-positioned `sr-only` children otherwise escape and widen the page).
