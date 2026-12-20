# RecallDSA — UI/UX Architecture & Design Specification

**Target User:** BTech CSE student solving LeetCode & Striver's A2Z DSA Sheet in Java under tight time constraints.  
**Core Latency Budget:** Logging a solved problem + scheduling its revision must take **< 15 seconds** (target: 5–8 seconds via keyboard). Rating a due revision takes **1 click or 1 keystroke**.  
**Surface Mode:** **Operate** — precision developer productivity tool (Linear / Raycast / GitHub discipline). The interface recedes behind the data; familiarity and scanability outrank visual ornament.  
**Stylesheet Contract:** Wave 2 shell (`src/index.css`) imports `./styles/theme.css` right after `@import "tailwindcss";`. All `:root` tokens and `@layer components` primitives in `src/styles/theme.css` are authoritative — **do not hardcode hex colors in components**.

---

## 1. Anti-Slop Contract (Non-Negotiable Bans)

Every Wave 2 UI author MUST enforce these rules without exception:

1. **No purple/indigo/violet accents** (`#7c3aed`, `#8b5cf6`, `#6366f1`, etc.). Primary interactive accent is restrained cobalt/steel blue (`--accent: #4c9aff`, `--accent-solid: #2563eb`).
2. **No decorative gradients or neon halos** (no gradient text, no gradient card backgrounds, no glowing `0 0 20px` shadows).
3. **No glassmorphism** (no `backdrop-filter: blur(...)` on cards, navbars, or panels; opaque obsidian surfaces only).
4. **Max border-radius is `6px`** (`--radius-sm: 4px` for buttons, inputs, tags, `.kbd`, rating segments; `--radius-md: 6px` for panels, containers, modals, code blocks; `--radius-dot: 9999px` is restricted solely to `6px` `.status-dot` indicators — never pill cards or oversized pill buttons).
5. **No eyebrow / kicker labels above headings** (never place small uppercase text like `TODAY'S OVERVIEW` above a section or view heading).
6. **No decorative section numbers** (`01`, `02`, `03`).
7. **No one-sided accent bars on boxes** (never put `border-left: 3px solid ...` on rounded panels, banners, or rows; communicate state via full 1px semantic border, subtle tint, leading `.status-dot`, or explicit tag).
8. **No nested bordered cards and no ghost cards** (never put bordered cards inside bordered cards; never combine a 1px border with a soft drop shadow on resting layout panels; elevation shadows exist strictly on floating overlays: popovers, drawers, `<dialog>` modals, toasts).
9. **No hero-metric templates, motivational fluff, or emoji icons** (no giant 48px numbers, no icon-in-tinted-square tiles, no `"Keep crushing it! 🔥"` copy; use `lucide-react` 14px–16px icons at `strokeWidth={1.75}` exclusively).
10. **No synthetic or fake AI insights** (every KPI, weak pattern, progress bar, and chart must compute strictly from real `ProblemRecord` / `AttemptRecord` data in IndexedDB; if insufficient history exists, render an honest minimal empty state).
11. **No gratuitous motion** (no staggered page-load entrances, no bounce springs, no hover-lift `translateY`, no pulsing notification dots; transitions strictly `120ms–160ms` on color/border/background/opacity, honoring `prefers-reduced-motion: reduce`).

---

## 2. Design Token System (`src/styles/theme.css`)

All text tokens are WCAG 2.1 AA verified (`>= 4.5:1` for text & placeholders; `>= 3:1` for scrollbars, focus outlines, and interactive indicators).

### 2.1 Surfaces & Borders

| Token | Hex | Contrast / Role |
|---|---|---|
| `--bg-canvas` | `#0b0d10` | Document root (`html`, `body`), page backdrop |
| `--bg-surface` | `#111419` | Primary panels, 48px topbar, Quick-Log bar, table wrapper, calendar grid, drawer/modal body |
| `--bg-elevated` | `#161a21` | Table `<thead>`, expanded recall interior, row hover, secondary buttons, tags |
| `--bg-active` | `#1c212b` | Active nav tab, selected table/calendar cell, keyboard cursor row (`data-cursor="true"`) |
| `--bg-input` | `#0e1116` | Recessed inputs, selects, textareas, segmented tracks, Java code canvas |
| `--border-subtle` | `#1b2029` | 1px row dividers (`:not(:last-child)`), internal panel hairlines |
| `--border-default` | `#242a35` | 1px structural frame for `.surface`, topbar bottom, calendar grid cells |
| `--border-control` | `#323a49` | 1px border on interactive controls (inputs, buttons, `.kbd`, popovers, dialogs) |
| `--border-strong` | `#465166` | Hover border for buttons/inputs, focused queue cursor inset |

### 2.2 Text & Accent

| Token | Hex | Contrast (on `#111419`) | Usage |
|---|---|---|---|
| `--text-primary` | `#e6edf3` | `15.6:1` | Headings, problem titles, primary cell values, active nav |
| `--text-secondary` | `#9aa5b6` | `7.4:1` | Notes, triggers, secondary metadata, inactive nav |
| `--text-muted` | `#7d889a` | `5.15:1` (`4.50:1` on `#1c212b`) | Table headers, placeholders, timestamps, counts, `.kbd` |
| `--text-inverse` | `#ffffff` | `5.17:1` on `#2563eb` | Text on solid primary & danger buttons |
| `--accent` | `#4c9aff` | `6.48:1` | `:focus-visible` outline, active tab underline, checkboxes (`accent-color`) |
| `--accent-text` | `#68acff` | `7.85:1` | Links (`leetcode.com`), selected date text, active filter counts |
| `--accent-solid` | `#2563eb` | `5.17:1` w/ white | Primary CTA (`Log`, `Save`, `Import Selected`); hover `#1d57d4`, active `#1a4cb8` |
| `--accent-subtle` / `--accent-border` | `#142133` / `#233d5e` | `6.80:1` w/ `#68acff` | Selected chips, calendar revision pills, `Remembered` state |

### 2.3 Semantic States (Never Conveyed by Color Alone)

Always pair semantic colors with explicit text (`Easy`/`Med`/`Hard`, `Forgot`/`Hint`/`Remembered`/`Solved`, `-3d`, `9/6 cap`) or distinct iconography:

| Semantic State | Model Mapping | Accent | Tinted Text | Tinted Bg | Tinted Border | Text-on-Bg CR |
|---|---|---|---|---|---|---|
| Easy / Solved / Success | `Difficulty: 'Easy'`, `RevisionRating: 'independent'` | `#3fb97a` (`--sem-green`) | `#4ec587` | `#13261d` | `#1f4a34` | `7.30:1` |
| Medium / Hint / Warning | `Difficulty: 'Medium'`, `RevisionRating: 'hint'`, `> dailyRevisionCap` | `#e0a53a` (`--sem-amber`) | `#e5ae49` | `#282014` | `#4a391c` | `8.02:1` |
| Hard / Forgot / Overdue | `Difficulty: 'Hard'`, `RevisionRating: 'forgot'`, overdue/delete | `#f06565` (`--sem-red`) | `#f47a7a` | `#2a171b` | `#4d252b` | `6.40:1` |
| Remembered / Study Cal | `RevisionRating: 'remembered'`, `category: 'study'` | `#58a6ff` (`--sem-blue`) | `#6cb0ff` | `#142133` | `#233d5e` | `7.17:1` |
| External Calendar Noise | `category: 'meeting' \| 'personal' \| 'other'` | — | `#9aa5b6` | `#181d26` | `#2d3544` | `6.75:1` |

### 2.4 Activity Heatmap & Java Syntax Highlighting

- **Heatmap Levels (`.heatmap-cell[data-level="0..4"]`)**: `0: #171c24` (border `#222834`), `1: #183628`, `2: #205239`, `3: #2a7852`, `4: #3fb97a`.
- **Java Syntax Classes (`.code-block` on `--bg-input: #0e1116`, every token `>= 5.35:1`)**:
  - `.java-tok-keyword` (`#e07a94`, 500), `.java-tok-type` (`#6ec4e8`), `.java-tok-function` (`#79b8ff`), `.java-tok-string` (`#85cf8f`), `.java-tok-number` (`#e0a96d`), `.java-tok-annotation` (`#d9b45b`), `.java-tok-comment` (`#7d899d`, italic), `.java-tok-operator` (`#a8b4c7`), `.java-tok-plain` (`#dce3ee`), `.code-line-num` (`#596375`, `user-select: none`).

---

## 3. Typography & Spacing Scale

- **Families:** `--font-sans` (`Inter`, system-ui) and `--font-mono` (`JetBrains Mono`, ui-monospace).
- **Fixed `rem` Scale** (no fluid `clamp()` headings in Operate mode):
  - `11px` (`--text-2xs`, LH `16px`): Uppercase table `<th>` (`letter-spacing: 0.04em`), `.kbd`, `.tag`, calendar overflow counts, heatmap axes.
  - `12px` (`--text-xs`, LH `16px`): Buttons, filters, rating controls, timestamps, metadata pills, Big-O badges, Striver short tags (`S3 · Arrays`).
  - `13px` (`--text-sm`, LH `20px`): **Primary UI body** — table cells, form inputs, Quick-Log controls, nav tabs, Java code (`line-height: 1.55`).
  - `14px` (`--text-base`, LH `20px`): Queue problem titles (`font-weight: 500`), section `<h2>` (`font-weight: 600`), drawer notes prose (`max-inline-size: 72ch`).
  - `16px` (`--text-lg`, LH `22px`): Page `<h1>` (`font-weight: 600`, `letter-spacing: -0.015em`), dialog/drawer `<h1>`.
  - `20px` (`--text-kpi`, LH `24px`): Dashboard KPI primary numerals ONLY (`.font-mono-tabular`, `font-weight: 600`).
- **Monospace Rule (Functional Only):** Apply `--font-mono` + `font-variant-numeric: tabular-nums` (`.font-mono-tabular`) exclusively to: LC# (`#560`), dates (`Dec 20`, `2026-12-20`, `+3d`, `-2d`), stopwatch (`14:22`), Big-O (`O(n log n)`), counts/rates (`4/6`, `67%`, `3×`), Java code, `.kbd`, and KPI numerals.
- **4px Spacing Rhythm:** `4 / 8 / 12 / 16 / 20 / 24 / 32px`. Always place more space above a section heading (`20px–24px`) than below it (`8px`).

---

## 4. App Shell & Navigation (`48px` Topbar)

- **Skip Link:** First focusable element `<a href="#main-content" class="skip-link visually-hidden">Skip to content</a>`.
- **Topbar (`.app-topbar`, `48px` sticky):**
  - Inner container: `max-width: 1360px`, centered, `padding-inline: 16px` (`12px` on mobile), horizontal flex `align-items: center; justify-content: space-between; gap: 12px`.
  - **Left:** Minimal wordmark `RecallDSA` (`14px`, `font-weight: 600`, crisp 15px `RotateCcw` or mono `[R]` mark — no gradient logo). Clicking routes to `Queue`.
  - **Center-Left (`<nav aria-label="Primary">` — desktop/tablet `>= 640px`):** 5 `.nav-tab` buttons:
    1. `Queue` — displays compact mono due count when `overdue + dueToday > 0` (`tag-overdue` tint only when `overdue > 0`, neutral `--text-muted` otherwise).
    2. `Dashboard`
    3. `Library`
    4. `Calendar`
    5. `Data`
    - Active tab sets `aria-current="page"` (renders `--bg-active` + bottom `2px` `--accent` hairline).
  - **Right Utility Slot:**
    - `+ Log` button (`.btn .btn-sm`) with subtle `<kbd class="kbd">n</kbd>` (desktop only): focuses Quick-Log input on `Queue`, or switches to `Queue` and focuses Quick-Log from any other view.
    - `?` icon button (`.btn .btn-ghost .btn-sm`, `aria-label="Keyboard shortcuts"`): opens Keyboard Shortcuts `<dialog>`.
- **Mobile Navigation (`< 640px`):** Hide desktop `<nav>` tabs in topbar; render `.mobile-bottom-nav` (fixed 5-column bottom bar, `52px + safe-area-inset-bottom`, 16px Lucide icon + 10px label for `Queue`, `Dash`, `Library`, `Calendar`, `Data`; each item `>= 44px` tall).
- **Main Container (`<main id="main-content" tabindex="-1">`):**
  - `max-width: 1280px` (`1360px` on `Library`), centered.
  - Padding: `16px 20px 32px` (`>= 1024px`), `16px` (`768px–1023px`), `12px 12px 72px` (`< 640px` to clear bottom nav).

---

## 5. View-by-View Specifications

### 5.1 View 1: `Queue` (Default Landing Page)

#### A. Pinned Inline Quick-Log Bar (Top of Queue)
- Container: `.surface` (`padding: 10px 12px`). Sticky below topbar on desktop viewports with sufficient height (`@media (min-height: 760px) and (min-width: 1024px) { position: sticky; top: 56px; z-index: 20; }`), normal flow on shorter/mobile screens so it never crowds the list.
- **Primary Row (Single Compact Row on Desktop, `< 52px` resting height):**
  1. **LeetCode Autocomplete / URL Input** (`flex: 1 1 280px`, `.field-control`, `height: 32px`):
     - Accessible `<label class="visually-hidden" for="quick-log-input">Log LeetCode problem number, title, or URL</label>`.
     - Placeholder: `"Log LC #560, title, or paste leetcode.com URL…"`; shows `<kbd class="kbd">/</kbd>` inside right edge when empty & unfocused.
     - **Combobox Dropdown (`.popover-panel`, `z-index: 40`, max 8 items, `< 10ms` local lookup via `searchLeetCodeProblems`):**
       - `role="listbox"` with `aria-activedescendant`, keyboard `↑`/`↓`/`Enter`/`Esc`.
       - Option row (`32px`): mono `#560` (`48px`), truncated title (`flex: 1`), Difficulty `.tag`, plus `"In Library"` subtle `.tag-accent` if `findDuplicateProblem` matches.
       - Bottom fallback row when query has text: `Add custom problem: "<query>"`.
  2. **Solve Mode Segmented Control (`.segmented`, `height: 32px`):** `Solo` (`independent`, default) | `Hint` (`hint`).
  3. **Confidence Compact Picker (`1`–`5`):** Compact segmented 5-button strip (`1 2 3 4 5`, `24×26px` each inside `.segmented`, `aria-label="Confidence 1 to 5"`). Default: `3` (auto-suggests `2` when switching to `Hint` if untouched).
  4. **Optional Stopwatch Timer:** Compact toggle button (`.btn .btn-sm`, `min-width: 74px`, `.font-mono-tabular`): displays `Clock` icon + `00:00` (click starts/pauses; small `×` reset when > 0; direct click on elapsed minutes or `Details` allows typing minutes manually). When running, dot turns `--accent` (no pulsing animation). Commits `Math.max(1, Math.round(seconds / 60))` to `timeTakenMinutes` on save.
  5. **Interval Preset Chips:** Compact segmented/inline chips: `Auto` (shows computed next offset e.g. `Auto · 3d` based on solveMode + confidence), `1d`, `3d`, `1w`, `2w`.
  6. **`Details` Disclosure Button:** `.btn .btn-ghost .btn-sm` with chevron (`aria-expanded`) + subtle mono badge if optional fields are filled (e.g. `Details · 2`).
  7. **`Log` Primary CTA:** `.btn .btn-primary .btn-sm` (`min-width: 64px`; shortcut `Ctrl/Cmd+Enter`, or `Enter` in single-line fields). Disabled when title is empty.
- **Row 2 (Contextual Fast-Capture Strip — auto-appears once a problem is selected/typed, `border-top: 1px solid var(--border-subtle)`, `margin-top: 8px`, `padding-top: 8px`):**
  - Inline flex (`gap: 8px`, wraps `< 768px`):
    - **Pattern Trigger 1-liner input** (`flex: 1 1 280px`, `.field-control .field-control-sm`): Placeholder `"Pattern trigger / why I got stuck (1 line)…"`.
    - **Topic Picker** (`min-width: 150px`, searchable popover or compact multi-select using `DSA_TOPICS`).
    - **Pattern Picker** (`min-width: 170px`, filtered/prioritized via `getPatternsForTopics(selectedTopics)` from `src/lib/taxonomy.ts`, showing each pattern's `hint` as muted subtext in dropdown).
- **Duplicate Notice (Inline inside Quick-Log bar when `findDuplicateProblem` matches):**
  - Compact 1-line `.tag-accent`-bordered strip (`padding: 6px 10px`, `border-radius: 4px`): `"Already tracked (2 attempts, last Dec 14). Logging appends a revisit attempt and updates schedule."` + inline `"View in Library"` link.
- **Expandable Details Drawer (Inline below Row 2 when `Details` toggled — NOT a modal):**
  - 2-column grid (`grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr)`, `gap: 12px`, single-column `< 768px`), `border-top: 1px solid var(--border-subtle)`, `padding-top: 10px`:
    - **Left Column:** Difficulty override (`Easy`/`Medium`/`Hard`), Striver A2Z Step (`<select>` from `STRIVER_A2Z_STEPS`, optional), Time Complexity (`O(n)` mono) & Space Complexity (`O(1)` mono) side-by-side, Manual Minutes (`number`), Custom Next Revision Date (`<input type="date">`), Custom Tags (comma-separated or chip input), Related Problems multi-picker (searches existing logged `ProblemRecord`s).
    - **Right Column:** Personal Notes (`<textarea>`, 3 rows, `max-width: 72ch`) + Java Solution (`<textarea>`, 6 rows, `font-family: var(--font-mono)`, `spellCheck={false}`, `placeholder="class Solution { ... }"`).

#### B. Queue Header & Soft Daily-Load Warning
- Compact 1-line bar (`margin-top: 20px`, `margin-bottom: 10px`):
  - Left: `<h1>` `"Revision Queue"` (`16px`, `font-weight: 600`) + inline muted tabular summary `"2 overdue · 4 due today · 5 upcoming"`.
  - Right: Section scope segmented toggle (`All` | `Overdue` | `Today` | `Upcoming`) when queue has items.
- **Soft Daily-Load Warning Banner (`.load-banner`, rendered ONLY when `overdueCount + dueTodayCount > settings.dailyRevisionCap`):**
  - Full 1px amber border (`--sem-amber-border`), `--sem-amber-bg` fill, NO left accent bar.
  - Left: `AlertTriangle` (14px) + `"${totalDue} revisions due (daily cap: ${cap}). Spread overdue items to keep today manageable."`
  - Right: 1-click **`Spread Overdue`** button (`.btn .btn-sm`) — redistributes overdue items across the next days respecting `dailyRevisionCap`, updating IndexedDB and showing a `.toast-bar` with **`Undo`** (`6s`).

#### C. Queue Sections (`Overdue`, `Due Today`, `Upcoming`)
- Sections render in order: `Overdue` (omitted when 0), `Due Today` (always shown; renders quiet caught-up bar when 0 due), `Upcoming` (next 7–14 days, defaults to showing first 6 items with `"Show all N upcoming"` button).
- Section header: `<h2>` (`12px`, `font-weight: 600`, `--text-secondary`, `margin-top: 16px; margin-bottom: 6px`) + tabular count badge (`.tag-overdue` for Overdue, neutral `.tag` for Today/Upcoming).
- List container: `.surface` with `overflow: visible` (so hover tooltips never clip), rows separated by `border-bottom: 1px solid var(--border-subtle)` via `:not(:last-child)`.

#### D. Queue Row — 1-Click Rating + Post-Click Override + Expandable Recall Panel
- **Collapsed Row (`min-height: 44px`, `padding: 8px 12px`, `.queue-row`, flex align-center, `gap: 10px`):**
  1. **Expand Toggle Button** (`24×24px`, `aria-expanded`, `aria-label="Toggle recall details for <title>"`, `ChevronRight` rotates `90deg` when open). Clicking title/pattern region also toggles expand.
  2. **LC Number** (`width: 46px`, `.font-mono-tabular`, `12px`, `--text-muted`, e.g. `#560` or `—`).
  3. **Title & Metadata (`flex: 1`, `min-width: 0`):**
     - Title (`14px`, `font-weight: 500`, `--text-primary`, single-line truncate).
     - Difficulty `.tag` (`Easy`, `Med`, `Hard` — `.tag-easy` / `.tag-medium` / `.tag-hard`).
     - Overdue age tag (Overdue section only): mono `-3d` (`.tag-overdue`, `aria-label="3 days overdue"`).
     - Primary Pattern chip (`.tag`, max 1–2 shown inline, `+N` if more).
  4. **Confidence & Revision Count** (hidden `< 768px`, mono `11px`, `--text-muted`): `C3 · R2` (with title `"Confidence 3/5 · 2 revisions"`).
  5. **1-Click Rating Cluster (Overdue & Due Today rows — ALWAYS visible, zero modal!):**
     - 4 `.btn-rating` buttons (`gap: 4px`):
       - `Forgot` (`data-rating="forgot"`, key `1`)
       - `Hint` (`data-rating="hint"`, key `2`)
       - `Remembered` (`data-rating="remembered"`, key `3`)
       - `Solved` (`data-rating="independent"`, key `4`)
     - **Immediate Adaptive Next-Date Preview:** Hovering or keyboard-focusing any rating button displays a compact floating or inline micro-preview directly above/beside the cluster (`role="status"`): e.g. `Next: Dec 21 (+1d)` / `Next: Dec 23 (+3d)` / `Next: Dec 27 (+7d)` / `Next: Jan 3 (+14d)` — computed live from the adaptive scheduler.
     - **Post-Click Inline Confirmation & Quick-Override Strip:** Immediately upon clicking any rating, the commit persists to IndexedDB and the row switches into a compact 1-line rated state (`min-height: 44px`, `background: var(--bg-elevated)`):
       - Left: Semantic rating tag (`Rated Solved`) + problem title (muted) + `→ Next: Jan 3 (+14d)` (mono).
       - Center/Right **Inline Quick-Override Chips** (`height: 24px`, `.btn .btn-xs`): `1d` | `3d` | `1w` | `2w` | `1m` | `Custom` (clicking `Custom` reveals an inline compact `<input type="date">` right next to it; clicking any preset immediately updates `nextRevisionDate` and reflects the new date!).
       - Far Right: `Undo` (`.btn .btn-ghost .btn-xs`) + `Done` / `×` dismiss (removes row from active due list; auto-settles after `8s` ONLY if user has not interacted with override controls).
     - **Upcoming Rows:** Replace the 4 rating buttons with mono due date (`Dec 23 · +3d`) + compact `"Review"` button (`.btn .btn-ghost .btn-xs`) which reveals the 4 rating buttons inline when clicked.
- **Expanded Recall Panel (Inside the row below header, `background: var(--bg-elevated)`, `border-top: 1px solid var(--border-subtle)`, `padding: 14px 16px 16px 46px` desktop, `12px` mobile):**
  - **Meta Bar (top, flex wrap, `gap: 6px`, `margin-bottom: 12px`):** External LeetCode link (`leetcode.com/problems/... ↗`), Striver A2Z `.tag` (`S3 · Arrays`), Topics, Patterns, Complexity mono tags (`T: O(n)`, `S: O(n)`), Custom tags, plus right-aligned `Edit` & `Open in Library` buttons.
  - **2-Column Body (`grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr)`, `gap: 16px`, stacks `< 960px`):**
    - **Left Column:**
      1. *Pattern Trigger / Why I Got Stuck*: Hairline `.surface` box (`padding: 10px 12px`) with muted `11px` label `Pattern trigger` and `13px` `--text-primary` text.
      2. *Personal Notes*: `13px` `--text-secondary`, `line-height: 1.55`, `.prose-measure` (`max-width: 72ch`), preserves line breaks.
      3. *Related Problems*: Clickable `.tag` chips (`#303 Range Sum Query`) that open that problem's detail drawer.
      4. *Revision History*: Compact mono timeline (`max-height: 160px`, `.scroll-thin`): `2026-12-18 · Revision · Hint · 18m · C3 → +3d`.
    - **Right Column (Java Solution — Active Recall Guard):**
      - `.code-frame` with header (`Java` + `O(n) / O(n)` + `Hide`/`Reveal` button + `Copy` button).
      - **Active-Recall Default in Queue:** When `javaSolution` exists, initially display a clean 1-line collapsed disclosure bar inside `.code-frame`: `"Java solution hidden for active recall"` + **`Reveal`** button (`<kbd class="kbd">s</kbd>`). Clicking reveals the syntax-highlighted `.code-block` with line numbers. If no solution saved, show subtle muted `"No Java solution saved — click Edit to paste code."`

---

### 5.2 View 2: `Dashboard` (Compact Analytical Overview)

- Page Header: `<h1>` `"Dashboard"` (`16px`, `font-weight: 600`) + subtle right-aligned timestamp/scope text (`"All time · Local IndexedDB"`).
- **Row 1 — Unified 4-Metric KPI Strip:**
  - Single `.surface` container with `display: grid; grid-template-columns: repeat(4, minmax(0, 1fr))` (`2×2` `< 768px`), internal `1px solid var(--border-subtle)` dividers (`padding: 12px 16px` per cell):
    1. `Solved Today`: `20px` mono numeral (`dateSolved === today`) + subtext (`"N revisions today"`).
    2. `Solved This Week`: `20px` mono numeral (last 7 days inclusive) + subtext (`"M revisions this week"`).
    3. `Revisions Due`: `20px` mono numeral (`overdueCount + dueTodayCount`) + subtext (`"X overdue · Y today"`, clickable → `Queue`).
    4. `Total Tracked`: `20px` mono numeral (`totalProblems`) + inline semantic breakdown (`"18E · 34M · 9H · R total revisions"`).
- **Row 2 — Primary Split (`grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr)`, `gap: 16px`, stacks `< 1024px`):**
  - **Left Panel — Weak Patterns (`.surface`, `padding: 14px 16px`):**
    - Header: `<h2>` `"Weak Patterns"` + right muted note `"Forgot/Hint rate & avg confidence"`.
    - Compact table (top 6–8 weakest patterns with `>= 1` problem, sorted by weakness score computed strictly from real `forgot`/`hint` rates and low `confidence`):
      - Columns: `Pattern` | `Probs` (mono) | `Forgot+Hint` (`"4/6 · 67%"`, red `>= 50%`, amber `25%–49%`) | `Avg Conf` (`"2.2/5"`) | `→` button (navigates to `Library` filtered to that pattern).
    - Honest empty state when no problems or no rated attempts exist yet.
  - **Right Panel — Upcoming 14-Day Schedule (`.surface`, `padding: 14px 16px`):**
    - Header: `<h2>` `"Upcoming 14 Days"` + right mono `"Cap: ${cap}/day"`.
    - Pure CSS/SVG 14-bar vertical chart (`height: 132px`):
      - Dashed `1px` horizontal reference line at `dailyRevisionCap`.
      - Each column: count numeral above bar (`11px` mono), crisp `border-radius: 2px 2px 0 0` bar (`--accent` if `<= cap`, `--sem-amber` if `> cap`, `--border-default` stub if `0`), bottom date tick (`20`, `21`, ... + weekday initial).
      - Clicking any day bar navigates to `Calendar` with that date selected.
- **Row 3 — Secondary Split (`grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)`, `gap: 16px`, stacks `< 1024px`):**
  - **Left Panel — Topic-Wise Progress (`.surface`, `padding: 14px 16px`):**
    - Header: `<h2>` `"Topics"` + toggle `"Active (${n})"` / `"All (22)"`.
    - Compact rows (`28px` height, max-height `280px` scrollable): Topic label (`13px`), `4px` segmented horizontal bar (`Easy` `--sem-green`, `Medium` `--sem-amber`, `Hard` `--sem-red` on `--bg-elevated` track), mono total (`14`), and mastered share (`"C≥4: 9"`). Clicking a topic opens `Library` filtered to that topic.
  - **Right Panel — Activity Heatmap & Recent Activity (`.surface`, `padding: 14px 16px`):**
    - **Top half — Compact Activity Heatmap:** Last 16 weeks (12 weeks `< 480px`), 7 rows × N cols of `.heatmap-cell`, `2px` gap, hover tooltip (`"Dec 19: 2 solves, 3 revisions"`), compact bottom legend `Less [0..4] More`.
    - **Bottom half (hairline top divider, `padding-top: 12px`, `margin-top: 12px`) — Recent Activity:** Last 6 `AttemptRecord` entries across all problems in `28px` mono-prefixed rows (`Dec 20 · #560 Subarray Sum Equals K · Solved · +14d`), clicking opens problem in Library drawer.

---

### 5.3 View 3: `Library` (Searchable Database + Slide-Over Detail Drawer)

- **Header:** `<h1>` `"Library"` + mono count (`"61 problems"` or `"18 of 61"` when filtered) + right actions: `Clear filters` (visible only when filters active) and `+ Log Problem` (`.btn .btn-primary .btn-sm`).
- **Multi-Filter Bar (`.surface`, `padding: 8px 10px`, flex wrap `gap: 8px`, `margin-bottom: 12px`):**
  - Search input (`flex: 1 1 220px`, `.field-control .field-control-sm`, shortcut `/`): matches LC#, title, pattern trigger, notes, custom tags.
  - Compact `<select>` controls (`.field-control .field-control-sm`, auto width `min-width: 112px`):
    1. `Topic` (`All Topics` + `DSA_TOPICS`)
    2. `Difficulty` (`All Diff` + `Easy` / `Medium` / `Hard`)
    3. `Pattern` (`All Patterns` + `DSA_PATTERNS`)
    4. `Confidence` (`All Conf`, `Weak (1–2)`, `Mid (3)`, `Strong (4–5)`, `1`..`5`)
    5. `Status` (`All Status`, `Overdue`, `Due Today`, `Upcoming`, `Mastered (C≥4, R≥2)`)
    6. `Striver A2Z` (`All`, `Any Striver Step`, + `STRIVER_A2Z_STEPS`)
    7. `Date Range` (`All time`, `Last 7d`, `Last 30d`, `Last 90d`, `Custom` with inline start/end date inputs)
  - Active filter chips row appears directly beneath only when `>= 1` filter is active, each chip removable via `×`.
- **Dense Sortable Table (1 main record per problem):**
  - Markup follows Modern Web Guidance: `<div tabindex="0" role="region" aria-label="Problem library" class="table-wrapper">` containing semantic `<table class="data-table">` with `<th scope="col" aria-sort="ascending|descending|none">` wrapping a native `<button>`.
  - **Columns (Desktop `>= 1280px`, `38px` row height):**
    1. `#` (`56px`, mono, sortable)
    2. `Problem` (`minmax(210px, 1.8fr)`, sortable by title; title + optional compact Striver `.tag` `S3`)
    3. `Diff` (`68px`, sortable; `.tag-easy` / `.tag-medium` / `.tag-hard`)
    4. `Topic / Pattern` (`minmax(160px, 1.3fr)`; primary topic + primary pattern `.tag`, `+N` overflow)
    5. `Conf` (`64px`, sortable; mono `3/5` + 5 micro dots)
    6. `Att` (`50px`, sortable by `attempts.length`; mono `3×`)
    7. `Next Rev` (`104px`, sortable; mono `Dec 20` or `Overdue 2d` in `--sem-red-text`)
    8. `Solved` (`88px`, sortable; mono `Dec 12`; hidden `< 1024px`)
    9. `Actions` (`92px`, right-aligned): icon buttons (`Revisit`, `Edit`, `Delete`), muted at rest and full contrast on row hover/focus-within (always full contrast on coarse pointers).
  - **Mobile Layout (`< 640px`):** Render compact 2-line stacked rows inside `.surface` with `1px solid var(--border-subtle)` dividers: Line 1 (`#560` + Title + Diff), Line 2 (Primary pattern + `C3` + `3×` + Next Rev date). Tapping opens full-width detail drawer.
- **Slide-Over Detail Drawer (`.drawer-panel`, `width: min(580px, 100vw)`):**
  - Opens on row click (or via related-problem chip / Dashboard activity link). Scrim backdrop (`--backdrop-scrim`); `Esc` or scrim click closes (if edit form is dirty, prompt before discarding).
  - **Sticky Header (`52px`, `padding: 0 16px`, `border-bottom: 1px solid var(--border-default)`):** Back chip (when navigated via related problem), mono `#560`, `<h1>` Title (`15px`), external LC link icon, `Revisit` button, `Edit`/`Save` toggle, `Delete` icon button, `×` Close button.
  - **Scrollable Body (`padding: 16px`, hairline-divided sections):**
    1. Metadata grid (Difficulty, Solve mode, Confidence 1–5, Time taken, Time/Space Complexity, Striver A2Z Step, Next Revision Date + quick `+1d/+3d/+1w` chips, Topics, Patterns, Custom tags).
    2. Pattern Trigger / Why I Got Stuck box.
    3. Personal Notes (`.prose-measure`).
    4. **Java Solution** (`.code-frame`, **visible by default** in Library reference mode with `Copy` button; editable mono `<textarea>` in Edit mode).
    5. Related Problems (clickable chips navigating inside drawer; searchable picker in Edit mode).
    6. Attempt Timeline (newest first, every `AttemptRecord`: date, kind, rating/solveMode, duration, confidence, interval chosen, notes).
  - **Delete Confirmation:** Native `<dialog>` (`showModal()`, `autofocus` on `Cancel`, destructive `.btn-danger` `Delete` button) displaying problem title and attempt count.

---

### 5.4 View 4: `Calendar` (Month Grid + Agenda Split + Read-Only GCal & ICS)

- **Header & Controls Bar (`margin-bottom: 12px`, flex wrap `justify-content: space-between; gap: 10px`):**
  - Left: `<h1>` `"Calendar"` + Month Controls (`<` `December 2026` `>` + `Today` button).
  - Right:
    - **Noise Filter Toggle (`.segmented`, bound to `settings.showAllCalendarEvents`):** `Study / DSA` (default: revisions + `dsa-reminder` + `study`) | `All events` (adds `meeting`, `personal`, `other` in muted `--cal-ext-*` style).
    - **`Import DSA Reminders`** button (`.btn .btn-sm`, displays `.tag-accent` count when unimported & undismissed candidates exist from `extractDsaReminderCandidates`).
    - **`Export .ics`** (downloads RFC 5545 revisions file via `generateRevisionsIcs`) & **`Import .ics`** (file input parsed via `parseIcsCalendar`).
- **Split Layout (`grid-template-columns: minmax(0, 1.55fr) 360px`, `gap: 16px`, stacks vertically `< 1024px`):**
  - **Left — 7-Column Month Grid (`.surface`, `overflow: hidden`):**
    - Weekday header (`Mon`–`Sun`, `28px`, `--bg-elevated`, `11px` `--text-muted`).
    - Day cells (`min-height: 92px` desktop, `66px` tablet, `48px` mobile; `1px` internal `--border-subtle` grid):
      - Header row: mono day number (`20×20px` `--accent-solid` white badge on today) + **Daily-Load Badge** on right when revision count > 0 (neutral mono when `<= cap`, `.tag-warning` amber when `> dailyRevisionCap`, `.tag-overdue` red when past due).
      - Desktop/tablet cell body (max 3 `18px` single-line chips + `+N more`):
        - Scheduled Revisions: `--accent-subtle` bg, `1px solid var(--accent-border)` (or `--sem-red-*` if overdue), `#560 Subarray Sum`.
        - Read-only `dsa-reminder` / `study` events: `--bg-elevated` bg, `1px dashed var(--border-control)`, muted calendar icon.
        - Other events (only in `All events` mode): `--cal-ext-bg` bg, `--cal-ext-text`, unobtrusive.
      - Mobile cell body (`< 640px`): compact dot + count markers (`●3` revisions, `○1` events) so 7 columns remain tappable; tapping updates Agenda below.
      - Selected cell: `background: var(--bg-active); box-shadow: inset 0 0 0 1px var(--accent);`.
  - **Right — Selected-Day Agenda Panel (`.surface`, `padding: 14px`):**
    - Header: Formatted date (`"Sun, Dec 20 · Today"`) + daily load ratio (`"4 / 6 cap"`, amber if over cap).
    - **Scheduled Revisions (`N`):** Compact list with `#`, title, diff tag, pattern trigger snippet, and quick actions (`Rate` inline or `Open`, plus compact reschedule `+1d` / `+3d` / date picker).
    - **Calendar Events (`N`, Read-Only):** Clearly labeled `Google Calendar (read-only)` or `ICS` with time (`09:30–10:30` or `All day`), category tag, and for unimported `dsa-reminder` items an inline `"Review import"` button.
    - Footer micro-line: Local sync status (`"Local Google Calendar synced Dec 20, 19:30 (read-only)"` or `"No local calendar snapshot — import .ics or run npm run sync:gcal locally."`).
- **"Import DSA Reminders" Review Modal (Native `<dialog>` via `showModal()`, `width: min(680px, calc(100vw - 24px))`):**
  - Header (`52px`, hairline bottom): `<h1>` `"Import DSA Reminders"` + candidate count + `×` Close.
  - Body (`max-height: 60dvh`, overflow auto): Checklist table of candidates from `extractDsaReminderCandidates`:
    - Checkbox (pre-checked for clean new LC matches; unchecked for topic-only notes or already-imported items).
    - Columns: `Date` (mono) | `Matched Problem / Note` (`#560 Subarray Sum Equals K` + Diff tag, OR `Topic Note: Bit Manipulation` badged `.tag` `Topic-only`) | `Status` (`New` / `Update schedule` / `Already imported`) | `Source Event` (muted original summary, e.g. `"121, 146, 200"`) | `Dismiss` action (persists to `settings.dismissedCalendarEventIds`).
  - Footer (hairline top): Left helper (`Select all new` / `Dismiss unselected`), right `Cancel` + primary `Import Selected (N)`.

---

### 5.5 View 5: `Data` (Export/Import, Preferences & Local Storage)

Single-column settings layout (`max-width: 780px`, stacked `.surface` panels with `16px` gap, `padding: 16px` each):
1. **Revision & Calendar Preferences:**
   - `Daily Revision Cap` (`settings.dailyRevisionCap`, range `1–25`, default `6`) with quick preset buttons (`4`, `6`, `8`, `10`).
   - `Default Calendar Filter` (`settings.showAllCalendarEvents`): segmented `Study / DSA only` vs `All events`.
2. **Export Backup:**
   - Live inventory summary (`"N problems · M attempts · ~X KB in IndexedDB"`).
   - Action row: `Export JSON` (primary, lossless `ExportBundle` v1), `Export CSV` (spreadsheet-safe flattened rows), `Export Revisions (.ics)`.
3. **Import & Restore (`.json` / `.csv`):**
   - File dropzone / picker (`border: 1px dashed var(--border-control)`, `border-radius: 6px`, `padding: 20px`).
   - Inline pre-commit **Validation & Duplicate Review Box**:
     - Shows valid count & exact field-level validation errors if malformed (never silently drops bad rows).
     - Duplicate strategy radio group (wired to `mergeImportedProblems` in `src/lib/importExport.ts`): `Merge (dedupe & merge attempts)` (default, safest) | `Replace all matching / existing` (with explicit confirmation count).
     - Explicit `Import N Problems` + `Cancel` buttons.
4. **Calendar Sync & Local Cache:**
   - Read-only local bridge indicator (`/__local/gcalendar` status, `syncedAt`, event count, and copyable `npm run sync:gcal` command hint if unavailable).
   - Cached `.ics` event count + `Clear Cached Calendar Events` button.
   - `Reset Dismissed Reminders (N)` button.
5. **Danger Zone (`.surface` with `border-color: var(--sem-red-border)`):**
   - `Clear All Problem Data` (`.btn .btn-danger-subtle`) opening a native `<dialog>` confirmation offering `"Download JSON backup first"` alongside `Cancel` (`autofocus`) and `Delete Everything` (`.btn-danger`).

---

## 6. Keyboard Shortcut Map

**Input Guard Rule:** Single-key and chord shortcuts MUST ignore key events when focus is inside `<input>`, `<textarea>`, `<select>`, `[contenteditable="true"]`, or an open modal `<dialog>` (exceptions: `Esc` always dismisses/blurs; `Ctrl/Cmd+Enter` submits active form).

| Context | Shortcut | Action |
|---|---|---|
| Global | `g` then `q` / `d` / `l` / `c` / `s` | Navigate to `Queue` / `Dashboard` / `Library` / `Calendar` / `Data` (`700ms` chord window) |
| Global | `n` | Focus Quick-Log input (switching to `Queue` if on another view) |
| Global | `/` | Focus primary input on current view (Quick-Log on `Queue`, Search on `Library`) |
| Global | `?` | Open Keyboard Shortcuts `<dialog>` |
| Global | `Esc` | Close active dialog/drawer/popover, clear autocomplete, or blur input |
| Queue | `j` / `↓` and `k` / `↑` | Move keyboard row cursor (`data-cursor="true"`) down / up |
| Queue | `Enter` or `Space` | Expand / collapse focused Queue row |
| Queue | `1` / `2` / `3` / `4` | Rate focused row `Forgot` / `Hint` / `Remembered` / `Solved` |
| Queue | `s` | Toggle Reveal / Hide Java solution inside expanded Queue row |
| Queue | `u` | Undo most recent rating while confirmation strip or toast is active |
| Forms | `Ctrl+Enter` / `Cmd+Enter` | Submit Quick-Log form or Save Drawer edits |

---

## 7. States, Accessibility & Responsive Breakpoints

### 7.1 States Matrix
- **Loading:** Render `.skeleton` bars matching exact row dimensions (`44px` Queue rows, `38px` Library rows, `64px` KPI strip). Never show centered blocking spinners.
- **Empty States (Actionable, Zero Fluff):**
  - *Queue (0 problems tracked):* `"No problems logged yet. Press / and type a LeetCode number or title in the Quick-Log bar above."`
  - *Queue (all due cleared):* `"Queue clear — 0 overdue, 0 due today."` + `"Next revision: <date> (<n> problems)"`.
  - *Dashboard (insufficient history):* Show real zeros on KPIs; Weak Patterns shows `"Log and rate at least 3 problems to identify weak patterns from recall history."`
  - *Library (0 matches):* `"No problems match the current filters."` + inline `Reset filters` button.
  - *Calendar (empty day):* `"No revisions or calendar events on <date>."`
- **Error States:** Name exact cause and recovery action (e.g., `"Import failed: invalid JSON at problems[3] (missing title). Re-export a valid backup or fix the file."`). Announce via centralized polite toast (`aria-live="polite"`) or critical alert (`role="alert"`).

### 7.2 Accessibility Floor (Modern Web Guidance)
- **Landmarks & Headings:** One `<header>`, `<nav aria-label="Primary">`, one `<main id="main-content" tabindex="-1">`. Strictly one `<h1>` per view (and `<h1>` inside native modal `<dialog>`), sequential `<h2>`/`<h3>`, zero fake `<div>` headings.
- **Native Controls First:** Use native `<button>`, `<a href>`, `<label for>`, `<table>`/`<th scope="col" aria-sort>`, and native `<dialog>` via `.showModal()` (never add redundant `role="dialog"` or `aria-modal="true"` to native `<dialog>`).
- **Focus & Scroll:** Visible `2px solid var(--accent)` `:focus-visible` outlines (`theme.css`), `overscroll-behavior: contain` on `dialog:modal` and `dialog::backdrop`, focus returned naturally on modal close.
- **Live Regions:** One centralized `aria-live="polite"` announcer for save/rating/undo confirmations; avoid announcing noisy rapid-typing counts without debounce.

### 7.3 Responsive Breakpoints

| Breakpoint | Target Widths | Structural Adaptations |
|---|---|---|
| Desktop Wide | `>= 1280px` (`1440px`, `1280px`) | Full 48px topbar nav, single-row Quick-Log bar, full 9-col Library table, 2-col expanded Recall row, Month + 360px Agenda side-by-side, 4-col KPI strip |
| Compact Desktop | `1024px – 1279px` | Same structure; Library table hides `Solved` col or enables smooth `.table-wrapper` horizontal scroll |
| Tablet | `640px – 1023px` (`768px`) | Topbar remains single-row (hide `.kbd` hints); Quick-Log wraps neatly to 2 rows; 2×2 KPI strip; Dashboard & Calendar splits stack vertically; expanded Recall stacks to 1 col |
| Mobile | `< 640px` (`390px`) | Topbar keeps wordmark + `+ Log` + `?`; navigation moves to `.mobile-bottom-nav`; Queue row moves 4 rating buttons onto a dedicated 4-col sub-row (`36px` touch targets); Library renders compact 2-line stacked rows; Calendar cells show compact count dots above stacked Agenda; Drawer spans `100vw`; `@media (pointer: coarse)` expands all controls to `>= 36px` |
