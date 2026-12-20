# RecallDSA

A fast, browser-only, local-first **DSA Tracker & Spaced-Repetition Revision Web App** built for solving LeetCode and Striver's A2Z DSA Sheet in Java.

- **Zero backend / static deployable**: All data lives in your browser's IndexedDB (`dsa-tracker-db`), with full JSON, RFC 4180 CSV, and `.ics` import/export.
- **<15-second logging**: Pinned Quick-Log bar on the home Revision Queue with offline `<10ms` autocomplete across 4,151 LeetCode problems, URL paste autofill, live duplicate/revisit detection, optional stopwatch timer, and adaptive interval presets.
- **1-click spaced repetition**: Rate due problems (`Forgot`, `Hint`, `Remembered`, `Solved`) right on the queue row with live next-date preview, post-click quick overrides (`1d / 3d / 1w / 2w / 1m / Custom`), 1-click Undo, and soft daily-load capping with `Spread Overdue`.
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
| `npm run preview` | Preview the production `dist/` build locally |
| `npm run build:leetcode-index` | Refresh `public/data/leetcode-index.json` from LeetCode's public GraphQL metadata endpoint (no auth required) |
| `npm run sync:calendar` | Optional: pull a **read-only** snapshot (`-30d` to `+90d`) via local `gcalendar readonly events` CLI into gitignored `.local/gcalendar-snapshot.json` |

## Privacy & Static Deployment

- **Local-only personal data**: Tracked problems, notes, Java solutions, and imported calendar events stay exclusively in your browser's IndexedDB.
- **Strict `.gitignore` boundary**: `.local/`, `*.ics`, `.env*`, and `dist/` are gitignored. The local Google Calendar bridge (`vite-plugins/localCalendar.ts`) uses `apply: 'serve'` (`configureServer` only) so personal calendar snapshots are **never** bundled into `dist/`.
- **Static hosting**: Deploy `dist/` to any static host (GitHub Pages, Cloudflare Pages, Netlify, Vercel). In static production builds without the local bridge, the Calendar view operates cleanly via `.ics` / JSON import & `.ics` export with zero errors.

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
| `g` then `q` / `d` / `l` / `c` / `s` | Navigate to Queue / Dashboard / Library / Calendar / Data |
| `?` | Open Keyboard Shortcuts modal |
| `Esc` | Close active popover, drawer, or modal |
