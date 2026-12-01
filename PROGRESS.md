# Progress

## Status: all five phases implemented

### Phase 1 — Foundation ✅
Vite/React/TS/Tailwind v4 setup, design tokens, Dexie schema v2 with migration from v1, seed data (exercise library ~60 exercises, editable 5-day split + templates, example food presets), responsive shell (bottom nav on phones, sidebar on desktop, quick-action FAB), 3-step onboarding with editable suggested defaults and skip.

### Phase 2 — Daily tracking ✅
Today dashboard (energy-balance gauge, today's progress rings, metric tiles, coach card, week dots/streak, warnings, backup reminder). Quick check-in sheet (Body → Nutrition → Lifestyle, partial saves, draft autosave/restore, past dates, undo). Full daily log page with hideable metrics and supplement templates (same as yesterday / usual set). Nutrition: macro dashboard, totals vs meals source of truth, meal logging, saved foods/meals, repeat yesterday, protein priority card, trends (7/30/90 days, daily/weekly), energy balance view (7-day cumulative, 30-day average, TDEE explanation, fat-equivalent disclaimer). Measurements + custom sites.

### Phase 3 — Training ✅
Week calendar with statuses (done/planned/missed-after-day/rest/optional/skipped/bonus), reschedule, rest-day override, skip with reason, reset to plan. Multiple plans, reorderable days, templates. Session logger: template prefill from last performance, inline "last time", add/copy sets, warm-ups, RPE/RIR/notes, supersets, reorder/remove (undo), rest timer, autosave + refresh recovery, finish confirmation, live PR highlight, completion celebration, edit past sessions, save as template. Exercise library with filters and custom exercises. Strength analytics per exercise (latest/previous/best, e1RM, volume, trend, PRs).

### Phase 4 — Analytics ✅
Weight trend (7-day rolling average, ranges 7D–All, goal line, rate, ETA), recomposition interpretation, weekly review + 30-day overview with rule-based coach insights and achievement timeline, activity (steps, weekly steps, cardio minutes, heatmap, goals), recovery (observations, optional disclosed readiness, trends).

### Phase 5 — Finishing ✅
Milestones/badges/streaks/heatmap, JSON + ZIP (with photos) backup, validated import (merge/replace, transactional), CSV exports, per-day entry manager, delete-all with typed confirmation, PWA (manifest, icons, precached assets, offline shell, update prompt, install instructions), storage quota + persistence request, progress photos (local, compressed, timeline, before/after), code-split routes, accessibility pass (skip link, labelled controls, chart summaries + table views, reduced motion).

### Integrations ✅
Optional Hevy sync (Hevy Pro API): connect with key, workouts → sessions/activities, exercise matching by name+equipment, incremental updates/deletions via workout events, body measurements fill gaps only, auto-sync on open, key excluded from backups. Schema v3 adds Hevy id indexes.

## Test results (latest run)
- Vitest: **112 passed** (8 files) — calculations (dates, energy, TDEE, weight, strength, schedule, summaries, insights, recomposition, recovery, achievements) and persistence (repo CRUD, duplicates, nutrition modes, workouts, backup/import/validation, v1→v2→v3 migrations) and Hevy (mapping, first/incremental sync, deletions, no overwriting manual data, errors, disconnect, key never in backups).
- Playwright: **34 passed** (17 journeys × phone + desktop) — onboarding/validation, check-in + reload, drafts, past dates, undo, meals vs totals, workout logging + refresh recovery + edit, backup export/invalid import/valid import, delete all, every route renders without errors or horizontal overflow, empty states, navigation, offline after first visit, keyboard access, browser restart persistence, activity log + in-place edit, Hevy connect/sync with a mocked API.

## Known limitations / next ideas
- Hevy: a workout logged in both Hevy and CUT//TRACK appears twice (no cross-app de-duplication). Unilateral flag isn't available from Hevy, so imported per-side exercises count volume once.
- HealthifyMe has no public API; diet data must be entered here. Apple Health / Health Connect can't be read by a web app.
- Trend-calibrated TDEE needs ~3–4 weeks of consistent logs; before that the formula estimate (±10%) is used.
- Bodyweight exercises without added load use total reps for trends (no bodyweight-inclusive volume).
- Photo backups use ZIP; very large photo libraries may take a while to export on older phones.
- No multi-device sync by design (local-only). Move data between devices with a backup file.
