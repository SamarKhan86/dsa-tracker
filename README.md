# RecallDSA

A fast **DSA Tracker & Spaced-Repetition Revision Web App** built for solving LeetCode and Striver's A2Z DSA Sheet in Java (plus Python tricks).

- **Live App (Cloudflare Workers + D1 cloud sync):** https://recall-dsa.khansamar2005.workers.dev
- **Static Local-Only Mirror (GitHub Pages):** https://samarkhan86.github.io/dsa-tracker/
- **Usage Guide:** See [WALKTHROUGH.md](./WALKTHROUGH.md) for the daily workflow and keyboard-first tips.

## Highlights

- **Cloudflare Workers + D1 cloud sync**: Email/password accounts (PBKDF2-SHA256 hashing, 30-day `HttpOnly; SameSite=Lax` session cookies), automatic write-through sync to Cloudflare D1 (`recall-dsa-db`, 7-day Time Travel), IndexedDB offline cache, one-click migration of existing local browser data, plus full JSON, RFC 4180 CSV, and `.ics` import/export. Automatically falls back to local-only IndexedDB mode on static hosts (e.g., GitHub Pages).
- **<15-second logging**: Pinned Quick-Log bar on the home Revision Queue with a `LeetCode / GFG` platform selector, offline `<10ms` autocomplete across **4,151 LeetCode** and **2,921 GeeksforGeeks Practice** problems, a toggleable **Companies** tag filter/auto-tagger for GFG, URL paste autofill (with auto platform switching), live duplicate/revisit detection, optional stopwatch timer, and adaptive interval presets.
- **1-click spaced repetition**: Rate due problems (`Forgot`, `Hint`, `Remembered`, `Solved`) right on the queue row with live next-date preview, post-click quick overrides (`1d / 3d / 1w / 2w / 1m / Custom`), 1-click Undo, and soft daily-load capping with `Spread Overdue`.
- **Java & Python DSA Tricks**: Separate revision tabs (`g` then `t` / `g` then `p`) for reusable Java and Python methods/idioms with syntax highlighting, Recall mode, 1-click ratings + Undo, and JSON backup inclusion.
- **Active-recall review**: Expand any queue row to see your Pattern Trigger ("why I got stuck"), personal notes, syntax-highlighted Java solution (hidden by default in Queue for active recall; open in Library), Big-O complexity, Striver A2Z step, related problem links, and full attempt timeline.
- **Read-only Calendar integration**: Month + Agenda view combining scheduled revisions with optional read-only Google Calendar snapshots (local dev bridge only) or `.ics` imports, noise filtering (`Study / DSA only` vs `All events`), and a one-time DSA Reminder import wizard.

## Quickstart

Requires Node.js 20+ (verified on Node v26 / npm 12).

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`).

## Common Commands

| Command | Description |
|---|---|
| `npm run dev` | Start Vite dev server (includes dev-only `/__local/gcalendar` bridge if `.local/gcalendar-snapshot.json` exists) |
| `npm test` | Run the full Vitest + React Testing Library + `fake-indexeddb` test suite |
| `npm run typecheck` | Strict TypeScript type-check (`tsc --noEmit`) |
| `npm run build` | Type-check and build static production bundle into `dist/` |
| `npm run build:worker` | Bundle the Cloudflare Worker (`worker/index.ts` → `dist-worker/index.js`) |
| `npx wrangler deploy` | Deploy static assets (`dist/`) + Worker + D1 binding using `wrangler.jsonc` |
| `npx wrangler d1 migrations apply recall-dsa-db --remote` | Apply SQL migrations in `migrations/` to remote Cloudflare D1 |
| `npm run preview` | Preview the production `dist/` build locally |
| `npm run build:leetcode-index` | Refresh `public/data/leetcode-index.json` from LeetCode's public GraphQL metadata endpoint (no auth required) |
| `npm run build:gfg-index` | Refresh `public/data/gfg-index.json` from GeeksforGeeks Practice's public explore API (no auth required) |
| `npm run sync:calendar` | Optional: pull a **read-only** snapshot (`-30d` to `+90d`) via local `gcalendar readonly events` CLI into gitignored `.local/gcalendar-snapshot.json` |

## Privacy & Deployment

- **Cloudflare Workers + D1 (`wrangler.jsonc`)**: The primary deployment serves `dist/` alongside `worker/index.ts` and binds Cloudflare D1 (`recall-dsa-db`) using the schema in `migrations/0001_initial.sql`. User data is strictly isolated per authenticated account (`WHERE user_id = ?`) with PBKDF2-SHA256 password hashing and hashed session tokens.
- **Static fallback**: Deploying `dist/` to a static host (GitHub Pages, Netlify, Vercel) automatically detects the absence of `/api/auth/me` and runs cleanly in local-only IndexedDB mode (`dsa-tracker-db`) with zero errors.
- **Strict `.gitignore` boundary**: `.local/`, `*.ics`, `.env*`, `dist/`, and `dist-worker/` are gitignored. The local Google Calendar bridge (`vite-plugins/localCalendar.ts`) uses `apply: 'serve'` (`configureServer` only) so personal calendar snapshots are **never** bundled into `dist/`.

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `/` or `n` | Focus Quick-Log input (jumps to Queue from any tab) |
| `Ctrl/Cmd + Enter` | Save Quick-Log form (or Edit form in Detail Drawer) |
| `j` / `k` or `↓` / `↑` | Move selection cursor through Queue rows |
| `Enter` | Expand / collapse focused Queue row |
| `1` / `2` / `3` / `4` | 1-click rate focused Queue row (`Forgot` / `Hint` / `Remembered` / `Solved`) |
| `s` | Toggle hidden Java solution inside focused Queue row |
| `u` | Undo most recent revision rating |
| `g` then `q` / `t` / `p` / `d` / `l` / `c` / `s` | Navigate to Queue / Java Tricks / Python Tricks / Dashboard / Library / Calendar / Data |
| `?` | Open Keyboard Shortcuts modal |
| `Esc` | Close active popover, drawer, or modal |
