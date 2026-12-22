# RecallDSA — Progress & Architecture Log

## Product Summary
Cloud-synced, local-first Personal DSA Tracker & Revision Web App tailored for LeetCode and Striver's A2Z DSA Sheet practice in Java, with separate Java & Python DSA Tricks revision tabs. Hosted on Cloudflare Workers + D1 (`recall-dsa-db`) with automatic fallback to local-only IndexedDB on static hosts (GitHub Pages). Dark developer-tool aesthetic (`#0b0d10` canvas, `#111419` elevated surfaces, `#242a35` 1px hairline borders, max 6px radii).

## Chosen Stack
- **Runtime / UI**: React 19, TypeScript (strict), Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`
- **Persistence**: Cloudflare Workers + D1 (`recall-dsa-db`, `wrangler.jsonc`, `migrations/0001_initial.sql`) with IndexedDB offline cache via `idb` (`dsa-tracker-db`, v3)
- **Authentication**: PBKDF2-SHA256 password hashing (100k iterations, 16-byte salt), 30-day `HttpOnly; Secure; SameSite=Lax` session cookies stored as SHA-256 hashes, same-origin CSRF checks
- **Testing**: Vitest 5 + `jsdom` + `@testing-library/react` + `@testing-library/jest-dom` + `fake-indexeddb`
- **Calendar Integration**:
  - Dev-only Vite middleware (`vite-plugins/localCalendar.ts`, `apply: 'serve'`) serving `GET /__local/gcalendar` from gitignored `.local/gcalendar-snapshot.json`
  - Static production builds never bundle local calendar snapshots; RFC 5545 `.ics` import/export provides portable offline calendar integration

## Architecture Overview
- `src/types/models.ts`: Canonical strict TypeScript domain contracts (`ProblemRecord`, `AttemptRecord`, `LeetCodeProblemMeta`, `CalendarEventItem`, `AppSettings`, `ExportBundle`, `DEFAULT_APP_SETTINGS`).
- `src/lib/taxonomy.ts`: Curated `DSA_TOPICS` (22), topic-mapped `DSA_PATTERNS` (26 patterns with hints), and all 18 `STRIVER_A2Z_STEPS`.
- `src/lib/{dateUtils,revisionEngine,analyticsEngine,importExport,javaHighlight}.ts`: Pure timezone-safe date utilities, adaptive spaced-repetition ladder (`1/3/7/14/30d`) + Spread Overdue planner, strictly factual dashboard analytics, JSON/RFC 4180 CSV serialization + deduplicated merge, and zero-dep Java syntax tokenizer.
- `public/data/leetcode-index.json` + `src/lib/leetcodeSearch.ts`: Offline `<10ms` instant autocomplete & URL parser over 4,151 LeetCode problems (70KB gzip).
- `src/lib/calendarParser.ts` + `scripts/sync-gcalendar.mjs`: RFC 5545 ICS parser/generator, read-only Google Calendar event normalizer, noise classifier, and smart DSA reminder candidate extractor.
- `src/db/database.ts` + `src/hooks/{useTrackerStore,useLeetCodeIndex,useCalendarSync,useStopwatch}.ts`: Typed IndexedDB persistence, bidirectional related-problem syncing, Undo snapshot restoration, cached LeetCode loader, silent calendar bridge sync, and background-safe stopwatch.
- `DESIGN_SPEC.md` + `src/styles/theme.css` + `src/components/shared/*`: Restrained dark design system and reusable accessible primitives (`AppShell`, `JavaCodeViewer`, `TaxonomyPicker`, `RelatedProblemsPicker`, `ConfidencePicker`, `DifficultyTag`, `ConfirmDialog`, `ToastRegion`, `EmptyState`).
- `src/components/{queue,dashboard,library,calendar,data}/*` + `src/App.tsx`: Full 5-view workspace (`RevisionQueueView` + `QuickLogBar`, `DashboardView` + `ActivityHeatmap`, `ProblemLibraryView` + global `ProblemDetailDrawer`, `CalendarView` + `DsaReminderImportModal`, `DataSettingsView`).

## Milestones

### Phase 1 — Repository, Scaffold & Core Data Foundation (Completed)
- [x] Initialized git repo (`main`) with strict `.gitignore` excluding `node_modules/`, `dist/`, `.local/`, `*.ics`, `.env*`, `coverage/`, `.vite/`, `*.log`.
- [x] Created private GitHub repository (`SamarKhan86/dsa-tracker`, verified `PRIVATE`).
- [x] Configured Vite 8 + React 19 + TypeScript + Tailwind CSS v4 + Vitest 5 (`jsdom`).
- [x] Implemented `src/types/models.ts`, `src/lib/taxonomy.ts`, `src/db/database.ts`, and dev-only `vite-plugins/localCalendar.ts`.

### Phase 2 — LeetCode Index, Core Engines, Design System & Hooks (Completed)
- [x] Built compact 4,151-problem offline LeetCode index (`public/data/leetcode-index.json`) + instant autocomplete/URL parser (`src/lib/leetcodeSearch.ts`).
- [x] Implemented RFC 5545 ICS parser/exporter, read-only Google Calendar sync helper, and DSA reminder extractor (`src/lib/calendarParser.ts`, `scripts/sync-gcalendar.mjs`).
- [x] Implemented pure core logic engines (`dateUtils`, `revisionEngine`, `analyticsEngine`, `importExport`, `javaHighlight`) with unit tests.
- [x] Authored `DESIGN_SPEC.md`, `src/styles/theme.css`, all shared UI primitives (`src/components/shared/*`), and browser hooks (`useTrackerStore`, `useLeetCodeIndex`, `useCalendarSync`, `useStopwatch`).

### Phase 3 — Full 5-View UI & End-to-End Integration (Completed)
- [x] Built Revision Queue + Pinned `<15s` Quick-Log Bar + 1-click Row Ratings + Spread Overdue (`src/components/queue/*`).
- [x] Built Dashboard + 16-week Activity Heatmap + Library sortable table + Slide-Over Detail/Edit Drawer (`src/components/{dashboard,library}/*`).
- [x] Built read-only Calendar Month/Agenda view + DSA Reminder Import modal + Data/Settings backup view (`src/components/{calendar,data}/*`).
- [x] Wired complete `src/App.tsx` with global `ProblemDetailDrawer`, `ToastRegion` (1-click Undo), and full E2E reload-persistence test (`src/App.test.tsx`).
- [x] Authored practical `README.md` with quickstart, commands, privacy/deployment notes, and keyboard shortcuts.

### Phase 4 — Independent Security Audit, Live Chrome QA & Hardening (Completed)
- [x] Enforced strict `http:`/`https:` URL allowlisting (`src/lib/urlSafety.ts`) across JSON/CSV imports, store writes, Quick-Log, Library/Drawer Edit, Queue rows, and Calendar links (0 `javascript:`/`data:` XSS paths).
- [x] Preserved master `problem.notes` across revision ratings and revisits (`AttemptRecord.notes` strictly stores per-attempt notes); added direct `logRevisitById`.
- [x] Added React `ErrorBoundary`, guarded cleared custom override dates (`isValidDateString`), added in-flight rating lock, global `/` shortcut across all tabs, popover `Esc` isolation, midnight `today` refresh, and Drawer Edit sync (`ladderStep`, initial attempt date, `slug`, dirty-cancel guard).
- [x] Hardened JSON/CSV merge with non-duplicate ID collision regeneration, `relatedProblemIds` remapping, dangling/self stripping, and bidirectional symmetry.
- [x] Tracked calendar imports per `candidateKey` without inflating `Solved Today`, gated `/__local/gcalendar` behind `import.meta.env.DEV` (zero static prod 404s), lazy-loaded secondary tabs (0 Vite chunk warnings), and polished mobile `390px` rating grid & Dashboard heatmap balance.
- [x] Scrubbed all test fixtures & docs to 100% synthetic data and rebuilt clean private git history (`0` privacy leaks verified across all files, `dist/`, and git history).
- [x] Final verification: `npm run typecheck` PASS, `npm test` PASS (**21 files, 109/109 tests**), `npm run build` PASS (`dist/assets/index-*.js` ~395 kB / 119 kB gzip, 0 warnings).

### Phase 5 — Java & Python DSA Tricks, GitHub Pages & Cloudflare Workers + D1 Cloud Sync (Completed)
- [x] Fixed GitHub Pages static deployment (`base: './'` + `.github/workflows/deploy.yml`) as a local-only mirror at `https://samarkhan86.github.io/dsa-tracker/`.
- [x] Added separate **Java DSA Tricks** (`g t`, pre-seeded once with 5 HashMap/Array/List methods) and **Python DSA Tricks** (`g p`) revision tabs backed by shared `src/components/tricks/TricksView.tsx`, `pythonHighlight.ts`, Recall mode, 1-click rating + Undo, and IndexedDB v3 stores (`javaTricks`, `pythonTricks`) included in JSON backups.
- [x] Added Cloudflare Workers + D1 backend (`wrangler.jsonc`, `migrations/0001_initial.sql`, `worker/{types,auth,index}.ts`, `scripts/build-worker.mjs`) with 7 user-scoped tables, PBKDF2-SHA256 auth, write-through cloud sync (`src/lib/cloudApi.ts`, `src/db/database.ts`), `AuthScreen`, sidebar account pill, and one-click local-to-cloud migration banner.
- [x] Deployed live via Wrangler to `https://recall-dsa.khansamar2005.workers.dev` and verified `GET /api/health` (`200`, `{"ok":true,"storage":"cloudflare-d1"}`) and `GET /` (`200`).
- [x] Verified suite: `npm run typecheck` PASS, `npm test` PASS (**29 files, 132/132 tests**), `npm run build` PASS.
