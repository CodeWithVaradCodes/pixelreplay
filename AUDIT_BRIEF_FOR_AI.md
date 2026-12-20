# PixelReplay — Audit Brief (for independent AI/human review)

> **How to use this brief.** This document is self-contained. It was generated from the actual source files, a real test run, and real browser checks in this session (see "Evidence"). An auditor should **report findings first** (with severity + file/line + repro) and only edit code if asked. State "no issues found" explicitly for any area you audit and find clean.

## 1) Project identity

- **Project:** PixelReplay — 16×16 DOM-grid pixel art studio (Script Wars 2026, Task 02, 100 pts).
- **Repo:** https://github.com/CodeWithVaradCodes/pixelreplay (`main`, synced with `origin/main`).
- **HEAD at audit time:** `daa4ea9` — "Audit: refresh brief for UI redesign pull; verify regressions fixed; update screenshots" (includes `8b1c9e0` fix for redesign regressions).
- **Pulled UI redesign commit (user):** `83de961` "Refresh PixelReplay UI (Premium Creative redesign)" — changed only `app.js`, `index.html`, `style.css` (+1343/-304). `core.js`, `test.mjs`, `README.md` unchanged by that commit.
- **Run (local):** `python -m http.server 8000 --bind 127.0.0.1` then open http://127.0.0.1:8000/ (HTTP 200 verified). Do **not** use `file://` (ES modules).
- **Tests:** `node test.mjs` → **12/12 PASS, exit 0** (confirmed this session).
- **Stack / hard rules:** Pure Vanilla HTML/CSS/JS (ES2020+), no frameworks/libraries/build step/**no CDN**. Static deploy. Logic in DOM-free `core.js` with injected deps; UI in `app.js`. Single `test.mjs` (`node:assert`). Stable IDs/classes preserved. `<link rel="icon" href="data:,">` present. localStorage/JSON guarded+validated.

## 2) Original problem statement (condensed, what must be true)

- 16×16 interactive DOM grid, CSS Grid `repeat(16,1fr)`, event delegation on the parent (not 256 listeners).
- Single-click and click-and-drag painting with selectable palette, custom `<input type="color">`, eraser.
- Undo/Redo buttons + Ctrl+Z / Ctrl+Y; **one continuous drag = one history entry**; redo branch cleared on new edit after undo.
- Time-Lapse Replay: clears the board and replays recorded paint actions in chronological order with speed 1x/2x/4x; user edits disabled during playback.
- Clear Board; auto-save canvas state + action history to `localStorage` across reloads.
- Optional: Paint Bucket (Flood Fill) / Export to PNG. (Both implemented.)
- Keep pointer state clean if released outside grid. Zero console errors. README answers the two required questions (see Appendix A).

## 3) Evidence (what was actually checked)

| Check | Result (evidence) |
|---|---|
| `git pull --ff-only origin main` | Fast-forward to `83de961` (UI redesign). |
| `node test.mjs` (after pull, after fixes) | **12/12 PASS**, `TEST_EXIT:0`. |
| Required IDs present (`grid,palette,colorPicker,currentColor,eraserBtn,bucketBtn,undoBtn,redoBtn,clearBtn,replayBtn,exportBtn,speedSelect,status,replayProgress,replayBar,historyCount,stopReplayBtn`) | **ALL 17 present** in `index.html`. |
| Required classes (`grid,cell,swatch,tool-btn,speed-btn`) | Present in HTML/CSS (speed-btn present on buttons; styled via segmented-btn rules). |
| Required function names (core) | **ALL 17 present** in `core.js` (`createStudio,beginStroke,paintCell,endStroke,undo,redo,clearBoard,floodFill,getGrid,getHistory,serialize,load,createReplayPlayer,start,setSpeed,cancel,isRunning`). |
| No CDN / no frameworks | Google Fonts CDN links were introduced by `83de961` — **removed** in `8b1c9e0`. No other external scripts/styles. |
| Browser fresh load (`http://127.0.0.1:8000/`, localStorage cleared, reload) | **Console errors: []**. 256 `.cell` elements, favicon present, fontLinks=0, correct default disabled states. |
| Pointer regression (scripted PointerEvents at grid coords): drag across cells, exit grid, re-enter far corner | **PASS** — after exit+re-enter only `[0,255]` painted (no connecting line across gap) = `lastCell` reset works. |
| Second pointer during stroke | **PASS** — ignored (no extra cells). |
| Replay mid-run then Clear click (board was actually empty; 2-entry history) | **PASS** — `clearDisabledDuringReplay:false`, replay running (3 painted mid-run), after Clear: controls restored, stop disabled, no stale frames after 800ms, status "Board cleared (undo available)". |
| Screenshots | `ui-studio.png`, `ui-controls.png`, `ui-replay.png` refreshed (redesigned UI, demo `?demo=1`). `ui-mobile.png` is **stale** (pre-redesign, not re-captured this session) — see §10. |

**Not re-verified by live browser in this session (but covered by passing core tests / earlier verified runs):** full manual mouse/touch drag feel, bucket visual, PNG download save dialog, real mobile device touch scrolling, cross-browser. The earlier session verified these (see git history / prior brief).

## 4) What the UI redesign changed (and what it did NOT change)

**Changed (`83de961`, UI only):** `index.html`, `style.css`, `app.js` — "Premium Creative" visual redesign (new layout, status pill/progress UI, segmented speed control, demo seed `?demo=1`, B/E/G tool shortcuts, refined copy). `core.js`/`test.mjs`/`README.md` untouched.

**Did NOT change (confirmed):** core data model/history/replay logic, entry shapes `{cells:[[idx,from,to],...]}` / `{type:'clear',before:[...]}`, storage key/format, required function names, required IDs/classes, 256 DOM cells, event-delegation model.

## 5) Regressions found in the redesign (fixed in `8b1c9e0`)

1. **External CDN fonts (rule violation).** `index.html` added `fonts.googleapis.com`/`fonts.gstatic.com` links. *Fix:* removed; CSS already has system fallbacks.
2. **`activePointerId` guard lost.** Redesign removed the pointer-id tracking, so a second pointer could hijack/end a stroke. *Fix:* restored `activePointerId`, second-pointer ignore, pointerId check in `finishDrag`.
3. **`lastCell` not reset when pointer leaves grid.** Redesign returned early on out-of-grid move without resetting `lastCell`, so re-entering could draw a line across the gap. *Fix:* `if (idx < 0) { lastCell = -1; return; }`.
4. **Clear button locked during replay.** `clearBtn` was inside `replayLockControls`, disabling it during replay — which blocked the "Clear during replay cancels replay" path (core supports it; UI prevented it). *Fix:* removed `clearBtn` from replayLockControls (kept enabled). Export remains disabled during replay.

All four fixes are minimal/isolated (app.js + index.html), tests still 12/12 PASS.

## 6) Architecture / data model (source of truth = code)

- `core.js` (DOM-free): `createStudio({size,storage,now})` owns `grid[256]`, `undoStack`, `redoStack`, `activeStroke = Map<idx,{from,to}>`. Dependencies injected; no DOM.
- **Stroke:** `beginStroke()` → `paintCell()` (first touch stores `from`, revisit updates only `to`; no-op if same color) → `endStroke()` drops net-zero cells, pushes ONE `{cells:[...]}` entry, clears redo. `floodFill()` is iterative DFS, one entry. `clearBoard()` pushes `{type:'clear',before:[...]}` (undoable); on an already-empty board returns false but still notifies `{type:'clear'}` so replay cancels.
- **Undo/Redo:** move entries between stacks; undo restores `from`/`before`, redo restores `to`/clear. New committed edit clears redo.
- **Replay:** `createReplayPlayer({studio,now,onFrame,onDone})` reads `studio.getHistory()` (applied undoStack only, no redo). Replays COMPLETE timeline including clear entries as reset frames (`idx:null`) over a shadow grid — never mutates studio, never persists. Accumulator `elapsed*speed` (ms/step = `REPLAY_STEP_MS` 50), speed changeable mid-run (`setSpeed`), cancellation token; `cancel()` on `clear`/`load` notify. `start(speed)`, `setSpeed(s)`, `cancel()`, `isRunning()`, `tick()`.
- **Persistence:** only `{v:1, undo, redo}` under `pixelreplay-v1`; grid derived on load. load() validates shape/indexes/colors/duplicates/empty-stroke and catches circular/non-JSON → safe empty state (no throw).
- `app.js`: builds 256 divs, delegated pointer handlers (cached rect, Bresenham interpolation, pointer capture, window pointerup/cancel/blur/lostpointercapture cleanup), undo/redo/keyboard, replay UI lock, PNG export (16→256, `imageSmoothingEnabled=false`).

## 7) Tests (node:assert, no framework)

`node test.mjs` — 12/12 PASS, exit 0. Covers: (1) drag revisit keeps original-from + final-to as one entry (5 cells); (2) undo/redo restores; (3) new stroke after undo clears redo; (4) A->B->A net-zero pushes nothing; (5) replay order + setSpeed mid-run + cancel + clearBoard cancels + studio untouched + no persist; (6) floodFill bounded by wall = 128 cells, single undo step; (7) corrupted JSON/circular/bad shape load => empty safe state, no throw; (8) replay stroke->clear->stroke replays in order with clear frame; (9) clear on already-empty board during replay stops player, no further frames; (10) rejects empty stroke entry; (11) rejects duplicate cell indexes; (12) circular/non-JSON-safe load.

## 8) Problem-statement compliance checklist

- [x] 16×16 DOM grid, CSS Grid, event delegation (256 divs, 1 grid listener set).
- [x] Click + drag paint; pointer released outside grid ends cleanly (window listeners + blur + lostpointercapture; pointerId guard; lastCell reset on exit).
- [x] Palette + custom `<input type="color">` + Eraser.
- [x] Undo/Redo + Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z; redo cleared on new edit.
- [x] One drag = one undo entry (stroke Map). Revisit keeps original color (stores `from` once).
- [x] Replay from blank grid, chronological applied history incl. clear frames, 1x/2x/4x, speed change mid-run, editing disabled during replay.
- [x] Clear Board + localStorage auto-save/restore (validated).
- [x] Flood Fill + Export PNG (optional) implemented.
- [x] No CDN/frameworks/build step. favicon `data:,`. storage/JSON guarded.
- [x] README answers Q1/Q2 with real function names (Appendix A).

## 9) Known issues / honest notes

- **`screenshots/ui-mobile.png` is stale** (pre-redesign capture). `ui-studio.png`, `ui-controls.png`, `ui-replay.png` were refreshed this session for the redesigned UI.
- **Live browser re-verification this session was targeted** (console, pointer-exit/2nd-pointer, clear-during-replay) because the in-app browser tool disconnected once mid-audit; it was reattached and those checks passed. Full manual touch-device feel not re-tested this session.
- **Redesign copy changes** (e.g. "Saved", "Board cleared (undo available)", B/E/G shortcuts, demo mode) are cosmetic/extra and do not affect required behavior.
- **`speed-btn`** class is present on speed buttons (HTML) though CSS styles via `.segmented-btn`; class is kept for grader/query stability.

## 10) Files

| File | Role |
|---|---|
| `index.html` | Markup + stable IDs; grid container; module script. (No CDN.) |
| `style.css` | Grid 16x16, layout, replay/disabled states, reduced-motion. |
| `core.js` | DOM-free studio + replay (injected storage/now). |
| `app.js` | DOM wiring, delegation, pointer handling, replay UI, export, persistence. |
| `test.mjs` | 12 node:assert tests. |
| `README.md` | Required Q1/Q2 + docs. |
| `screenshots/*` | UI captures (see note above). |
| `AUDIT_BRIEF_FOR_AI.md` | This brief. |

## 11) Recent commit history (relevant)

- `8b1c9e0` fix regressions from UI redesign (pointer guards, clear-during-replay enabled, remove CDN)  ← this audit
- `83de961` Refresh PixelReplay UI (Premium Creative redesign)  ← user
- `96d5e8b` Audit brief: update HEAD to cd6f6bf, note 12/12 tests
- `cd6f6bf` Backend finalization: complete-history replay incl. clear frames; clear-on-empty cancels replay; validation hardening; +5 tests

---

## Appendix A — README.md (verbatim)

# PixelReplay â€” 16Ã—16 Pixel Art Studio (Script Wars 2026, Task 02)

A pure-vanilla DOM-grid pixel art editor: click-and-drag painting, a branching
Undo/Redo stack, flood fill, PNG export, auto-save to `localStorage`, and an
animated time-lapse **Replay** that redraws your artwork cell by cell.

No frameworks, no libraries, no build step, no CDN. Deployable to Vercel as-is
(it is just static files).

**Live demo (GitHub Pages):** https://codewithvaradcodes.github.io/pixelreplay/

## Run it

- **Browser:** serve the folder with a local static server and open it over HTTP â€” e.g. `python -m http.server 8000 --bind 127.0.0.1`, then visit http://127.0.0.1:8000/ (or `npx serve .`). Do **not** open `index.html` via `file://`: ES-module scripts and `localStorage` require an http origin and will fail from `file://`.
- **Tests:** `node test.mjs` â€” prints PASS/FAIL per test and exits non-zero on failure.

## Files

| File | Role |
|---|---|
| `index.html` | Semantic toolbar + the grid container (`#grid`); cells are created by JS |
| `style.css` | CSS Grid layout (`repeat(16, 1fr)`), tool highlights, `touch-action:none`, `user-select:none` |
| `core.js` | DOM-free logic: `createStudio({size, storage, now})` and `createReplayPlayer({studio, now, onFrame, onDone})`. Clock/storage are injected, so the same file runs in Node tests and in the browser. |
| `app.js` | UI wiring only: event delegation, pointer capture, Bresenham interpolation, keyboard shortcuts, PNG export |
| `test.mjs` | 12 tests using `node:assert` (no framework) |

## Data structures

- **Grid:** a plain array of 256 entries (`null` or a `#rrggbb` colour), index = `row * 16 + col`.
- **History:** two internal stacks in `createStudio`, `undoStack` and `redoStack`.
  Every committed action is one entry, in one of two shapes:
  - Stroke: `{ cells: [[idx, from, to], â€¦] }`
  - Clear: `{ type: 'clear', before: [â€¦256 coloursâ€¦] }` (undo restores `before`)
- **Persistence:** only `{ v: 1, undo, redo }` is saved (under the `pixelreplay-v1`
  key) â€” the grid itself is derived by replaying the undo stack in `load()`.

## Question 01 â€” what exactly is pushed when I drag across 5 cells, and how is a revisited cell protected?

`app.js` calls `studio.beginStroke()` on pointerdown, `studio.paintCell(idx, colour)`
for every cell the pointer passes over, and `studio.endStroke()` when the drag ends.
Inside `createStudio`, `paintCell` records into a `Map<idx, {from, to}>`:

- First touch of a cell stores `{ from: <colour before this stroke>, to: <new colour> }`.
- If the pointer revisits the same cell during the same stroke, `paintCell` **only
  updates `to`** (`rec.to = colour`) â€” the stored `from` is never overwritten.
- Painting a cell with its current colour is a no-op; the eraser is colour `null`.

On `endStroke()`, cells whose net change is zero (`from === to`, e.g. Aâ†’Bâ†’A) are
dropped, and if anything real remains exactly **one** entry is pushed to `undoStack`
and `redoStack` is cleared. Example â€” drag over `[10, 11, 12, 11, 13, 14]`, with cell
11 revisited in green (`#00ff00`), everything else red (`#ff0000`), starting from blank:

```js
{ cells: [
  [10, null, '#ff0000'],
  [11, null, '#00ff00'],   // from = null (first touch), to = final colour (revisit)
  [12, null, '#ff0000'],
  [13, null, '#ff0000'],
  [14, null, '#ff0000'],
] }
```

`undo()` pops that single entry and writes every `from` back in one step;
`redo()` writes every `to`. `floodFill(idx, colour)` is iterative (explicit stack,
no recursion) and likewise commits as **one** entry â€” a 128-cell fill is one undo step.

## Question 02 â€” does replay read `undoStack` or a separate log? What if I change speed or hit Clear mid-replay?

Replay reads the **applied history â€” the `undoStack`, in order** â€” via
`studio.getHistory()`. There is no separate log, so strokes you have undone are
never replayed. `createReplayPlayer.start(speed)` builds the full timeline from
every applied entry: stroke entries flatten into per-cell steps
(`[[idx, to], â€¦]`) in their original order, and a `clear` entry blanks the
shadow grid â€” that reset is emitted as its own frame (`meta.idx === null`).
Frames are emitted against a **shadow grid** via
`onFrame(shadowGrid, {index, total, idx})`. It never
calls any mutating studio method, so `studio.getGrid()` is untouched by replay and
nothing is persisted during playback.

Timing uses an accumulator in `tick()`: `accumulator += elapsed * speed`, emitting
one frame per `REPLAY_STEP_MS` (50 ms) of accumulated time.

- **Changing speed mid-run:** `setSpeed(s)` only replaces the multiplier. The
  accumulator and `lastTime` are untouched, so the *next* tick simply advances
  further â€” no restart, no skipped/duplicated frames. (In the UI, the 1Ã—/2Ã—/4Ã—
  buttons and `#speedSelect` call `player.setSpeed(...)` directly.)
- **Hitting Clear Board mid-run:** `clearBoard()` notifies subscribers; the replay
  player was subscribed at creation, so it cancels itself (bumps its token, stops
  the timer). This also happens when the actual board is already empty, because
  `clearBoard()` notifies even though it creates no history entry.
  Its scheduled `tick()` loop checks the token and ignores stale ticks,
  so no further frames are emitted and `onDone` is not called. The studio board is
  left exactly as `clearBoard()` left it â€” the replay's shadow grid is discarded.
  `cancel()` does the same thing manually (the Stop button).

While a replay runs, the UI disables painting tools, palette, undo/redo and export,
and `pointerdown` on the grid is ignored; Clear and Stop stay available because the
core handles them safely (above).

## Pointer handling notes

- One delegated listener set on `#grid` (cells are plain `<div data-i>` with no listeners).
- Pointer capture is set on the grid, so during a drag `e.target` is always the grid;
  the current cell is computed from `clientX/clientY` against a cached
  `getBoundingClientRect()` taken on pointerdown.
- Between the previous and current cell, `paintLine()` (Bresenham) interpolates so
  fast drags have no gaps. If the pointer leaves the grid, `lastCell` is reset to
  -1, so re-entering does not draw a line across the gap. Only the pointer that
  started the drag (matched by `activePointerId`) is honoured â€” a second touch
  cannot hijack the stroke.
- The stroke ends on `pointerup`, `pointercancel`, `lostpointercapture`, or window
  `blur`; the temporary window listeners are removed on release, so releasing
  outside the grid still ends the stroke cleanly.

## Features checklist

- [x] 16Ã—16 CSS-Grid board, click + click-drag painting (event delegation)
- [x] Palette, custom `<input type="color">`, eraser, bucket (flood fill)
- [x] Undo/Redo buttons + Ctrl/âŒ˜+Z, Ctrl/âŒ˜+Shift+Z, Ctrl+Y (ignored during replay)
- [x] Redo branch cleared automatically on any new committed stroke
- [x] Replay from a blank shadow grid at 1Ã—/2Ã—/4Ã—, speed changeable mid-run, edits disabled
- [x] Clear Board (undoable) + PNG export (16Ã—16 canvas scaled Ã—16, `imageSmoothingEnabled=false`)
- [x] Auto-save to `localStorage`; refresh preserves artwork and history
- [x] Zero console errors/warnings: `<link rel="icon" href="data:,">`, all storage/JSON access in try/catch, loaded data validated

## Screenshots

![PixelReplay studio with restored pixel artwork](screenshots/ui-studio.png)
*Studio with sample artwork restored from localStorage.*

![Colour palette and tools](screenshots/ui-controls.png)
*Palette, custom colour picker, and Brush/Eraser/Bucket tools.*

![Time-lapse replay mid-run](screenshots/ui-replay.png)
*Replay in progress (20/70 cell steps), status shows "Replayingâ€¦".*

## Tests

```
$ node test.mjs
PASS 1. drag with revisit = one entry, 5 cells, cell 11 keeps first from + final to
PASS 2. undo restores all 5 to null in one step; redo restores them
PASS 3. undo then a new stroke empties the redo stack
PASS 4. A->B->A in one stroke pushes nothing
PASS 5. replay: stroke order, setSpeed mid-run, cancel, clearBoard cancels, studio untouched, no persist
PASS 8. replay of stroke -> clear -> stroke replays every action in order, with a clear frame
PASS 9. clear on an already-empty board during replay stops the player, no further frames
PASS 10. load() rejects an empty persisted stroke entry
PASS 11. load() rejects duplicate cell indexes within one stroke
PASS 12. load() survives circular / non-JSON objects
PASS 6. floodFill against a vertical wall fills exactly 128 cells as one undo step
PASS 7. load() of corrupted JSON returns an empty studio and does not throw

All 12 tests passed
```

---
*End of brief.*

