# RecallDSA — Walkthrough & User Guide

**Live App (Cloud Sync):** https://recall-dsa.khansamar2005.workers.dev  
**Static Local-Only Mirror:** https://samarkhan86.github.io/dsa-tracker/

RecallDSA is a fast DSA revision tracker designed for Java / LeetCode / Striver's A2Z practice (with separate Java and Python tricks tabs). On Cloudflare Workers, your progress syncs automatically to Cloudflare D1 behind a login screen so data persists across browsers and devices; on static hosts like GitHub Pages, it runs in local-only IndexedDB mode.

---

## 1. Daily `<15s` Workflow (Revision Queue)

Open the app — you land directly on **Queue**, with the **Quick-Log bar** pinned at the top.

### Logging a solved problem
1. Choose **LeetCode** or **GFG** in the platform selector beside the search box (pasting a `leetcode.com` or `geeksforgeeks.org/problems/...` URL auto-switches it for you).
   - For **GFG**, a **Companies** toggle appears right next to the selector — turn it on to search by company (e.g. `google subarray`) and auto-attach company tags when saving, or turn it off to hide company tags without touching your manual tags.
2. Type a **LeetCode number** (`560`), **title** (`subarray sum`), or **paste a URL** (`https://leetcode.com/problems/contiguous-array/` or `https://www.geeksforgeeks.org/problems/subarray-with-given-sum-1587115621/1`).
   - Suggestions come from locally cached indexes of **4,151 LeetCode** and **2,921 GeeksforGeeks Practice** problems — instant and offline-friendly.
   - Difficulty is auto-assigned from the catalog (GFG `Basic` maps to `Easy`); override it manually anytime inside **More details**.
   - Non-indexed or Striver-only problems work manually too.
2. Add a **1-line Pattern Trigger / Why I got stuck** (for example: `Prefix sum + freq HashMap (count sum - k)`). This is the line shown when you revise later.
3. Choose **Solve mode** (`Independent` / `Hint`), **Confidence** (`1–5`), and optional **Time taken** (or start the built-in stopwatch while solving).
4. Pick a **Next Revision** preset (`1d`, `3d`, `1w`, `2w`, `1m`, or `Custom`). The app auto-suggests an interval from your solve mode and confidence until you override it.
5. Expand **More details** only when you want to save:
   - Personal notes & edge cases
   - Java solution (rendered with syntax highlighting)
   - Time & space complexity (`O(n)`, `O(1)`)
   - Striver A2Z step & custom tags
   - Related sibling problems (e.g. link LC 560, 525, and 304 together)
6. Press **`Ctrl+Enter`** or click **Save**.

> **Duplicate Guard:** If you type a problem you already logged, RecallDSA shows an inline `Already in library` notice and switches the button to **Log Revisit** — keeping one main record with full attempt history instead of duplicating rows.

### Revising due problems
- **1-click rating** directly on each row:
  - `Forgot` (`1`) → resets to **1 day**
  - `Hint` (`2`) → steps down one interval
  - `Remembered` (`3`) → holds/consolidates current interval
  - `Solved` (`4`) → advances along `1d → 3d → 7d → 14d → 30d`
- After rating, an inline bar lets you **override** the next date (`1d / 3d / 1w / 2w / 1m / Custom`) or click **Undo** (`u`).
- **Active recall:** Click a row (or press `Enter`) to reveal the **Pattern Trigger**, notes, and hidden **Java solution** (`Reveal Java solution` / key `s`).
- **Daily cap & Spread Overdue:** If due items exceed your cap (default `6/day`), a soft warning banner appears with a one-click **Spread Overdue** preview modal to redistribute missed dates without losing history.
- Revising a problem **never** changes its original `Date Solved` or inflates `Solved Today`.

---

## 2. Java DSA Tricks (Separate Revision List)

Open **Java Tricks** (`g` then `t`) to track reusable Java methods independently from DSA problem patterns — so you never have to re-log a whole LeetCode problem just to remember a method.

Your list comes pre-seeded once with:

| Method | Purpose | Category |
|---|---|---|
| `map.values()` | Returns a collection of all values in a HashMap. | HashMap / Map |
| `Arrays.toString(arr)` | Converts an array into its string representation. | Arrays |
| `map.putIfAbsent(key, value)` | Inserts a value only if the key is absent or mapped to null. | HashMap / Map |
| `new ArrayList<>(collection)` | Creates an ArrayList from an existing collection. | Collections / List |
| `map.get(key).add(s)` | Adds an element to a list stored inside a HashMap. | HashMap / Map |

### How to use it
- **Quick-Add:** Enter a method signature, a short purpose, pick a category and first review interval (`1d`–`1m`), and optionally expand **Example & notes** for a Java snippet or gotcha.
- **Recall Mode:** Toggle **Recall mode** to hide every method's purpose behind a **Reveal** button — test yourself first, then click `Forgot` / `Hint` / `Remembered` / `Solved`.
- **Filters:** Switch between `All`, `Due`, and `Upcoming`, filter by category, or search across methods/purposes/snippets.
- **Strict separation:** Java Tricks never affect your DSA `Solved Today`, Dashboard metrics, or Problem Library counts.

### Python DSA Tricks (`g` then `p`)
A matching separate tab for reusable Python methods and idioms (`defaultdict(list)`, `Counter(s)`, `heapq.heappush`, slicing, `bisect_left`, etc.) — starts cleanly empty, supports Python syntax highlighting on methods and snippets, Recall mode, 1-click ratings + Undo, its own IndexedDB store, and JSON backup inclusion.

---

## 3. Dashboard

Press `g` then `d` to check real, history-backed progress:
- **KPI Strip:** Solved Today, Solved This Week, Revisions Due (with overdue count), Total Tracked.
- **Activity Heatmap:** 16-week contribution grid showing daily solved & revised activity.
- **Weak Patterns:** Ranked strictly from actual `forgot` counts, `hint` counts, overdue items, and average confidence — with factual reason text. Clicking any pattern jumps straight to the filtered Library view.
- **Topic Progress & 14-Day Schedule:** See coverage per topic and spot overloaded revision days early.
- **Recent Activity:** Chronological feed distinguishing `Solved`, `Revised`, and `Revisited` entries.

---

## 4. Problem Library & Detail Drawer

Press `g` then `l` to search and filter your entire history:
- Filter by **Topic**, **Difficulty**, **Pattern**, **Confidence (`1–5`)**, **Revision Status**, **Striver A2Z step**, or **Date Solved** range.
- Sortable dense table showing one row per problem with an attempt-count badge (`3×`) when revised/revisited multiple times.
- Click any row to open the **Detail Drawer** with syntax-highlighted Java code, clickable **Related Problems** links, inline **Rate Revision / Log Revisit**, validated **Edit mode**, full attempt timeline, and guarded delete.

---

## 5. Calendar & Backups

### Calendar (`g` then `c`)
- Month grid + Selected-Day Agenda showing scheduled revisions with daily-cap warnings.
- **`.ics` Export / Import:** Export your revision schedule to any calendar app, or import `.ics` / Google Calendar JSON files read-only.
- **Noise Filter:** Defaults to **Study / DSA only** (hides birthdays and unrelated meetings); toggle **All events** anytime.
- **Local Dev Read-Only Sync:** When running locally (`npm run dev`), `npm run sync:calendar` saves a read-only snapshot to gitignored `.local/gcalendar-snapshot.json` and surfaces an **Import DSA reminders** review wizard.

### Data & Settings (`g` then `s`)
- **Cloud Sync & Account Login:** Sign up or sign in on `https://recall-dsa.khansamar2005.workers.dev` to sync problems, Java & Python tricks, settings, and calendar events to Cloudflare D1 (`recall-dsa-db`). Sign out anytime from the sidebar account pill. If you already have local browser data, use the one-click **Import to Cloud** banner after logging in.
- Static hosts (`localhost` and GitHub Pages) keep browser-local IndexedDB databases with no login required.
- **Export JSON** downloads problems, settings, **Java DSA Tricks, and Python DSA Tricks** in one backup file.
- **Import JSON / CSV** previews new vs. matching duplicates before committing in **Merge (deduplicate)** or **Replace** mode.
- Configure your **daily revision soft cap** (default `6/day`).

---

## 6. Keyboard Shortcuts

| Keys | Action |
|---|---|
| `g` then `q` / `t` / `p` / `d` / `l` / `c` / `s` | Go to Queue / Java Tricks / Python Tricks / Dashboard / Library / Calendar / Data |
| `/` or `n` | Focus Quick-Log bar (or Library search when on Library) |
| `Ctrl` + `Enter` | Submit Quick-Log, Java Trick, or save Drawer edits |
| `j` / `↓` and `k` / `↑` | Move cursor through Queue rows |
| `Enter` | Expand / collapse focused Queue row |
| `1` / `2` / `3` / `4` | Rate `Forgot` / `Hint` / `Remembered` / `Solved` on focused row |
| `s` | Reveal / hide Java solution in expanded Queue row |
| `u` | Undo most recent rating |
| `?` | Open Keyboard Shortcuts dialog |
| `Esc` | Close dialog, drawer, or popover |
