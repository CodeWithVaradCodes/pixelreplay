# PixelReplay — Full Brief for an Independent AI Audit

> **How to use this file:** Give this whole brief to another AI agent together
> with (or with access to) this repository. Everything needed to audit the
> project is below: the original task, the architecture, the exact data model,
> code essences, every non-obvious decision/deviation, the recent bug fixes,
> the full README (Appendix A), and a checklist of things to verify. The
> auditing AI should **report findings first** (severity, file/function,
> reproduction steps, suggested fix) and only edit code if the user asks.

---

## 1. Project identity

- **Name:** PixelReplay
- **Context:** Script Wars 2026, 24-hour hackathon, Task #02 (Easy, 100 points)
- **What it is:** A browser-based 16×16 pixel-art editor built from DOM divs,
  with click-and-drag painting, a branching Undo/Redo stack, an animated
  time-lapse Replay, flood fill, PNG export, and `localStorage` persistence.
- **GitHub:** https://github.com/CodeWithVaradCodes/pixelreplay
  (public, branch `main`, HEAD `cd6f6bf` "Backend finalization: complete-history
  replay incl. clear frames; clear-on-empty cancels replay; isValidEntry
  rejects empty/duplicate cells; load() guarded against circular data;
  5 new tests"); full log via `git log --oneline`:
  c06763d → 14b3141 → 37a8b6b → 7a5887a → 509336a → 79dc0da → cd6f6bf
- **Local run (required — do not use `file://`):** `python -m http.server 8000
  --bind 127.0.0.1` in the project folder, then open http://127.0.0.1:8000/.
  ES-module scripts and `localStorage` need an http origin; opening
  `index.html` via `file://` fails (module CORS / storage behaviour).
- **Tests:** `node test.mjs` (Node, no framework) — prints PASS/FAIL per test,
  exits non-zero on failure. Currently: **12/12 PASS, exit 0.**
- **Deploy target:** Vercel as-is (pure static files, no configuration needed).
  GitHub repo exists; Vercel import had not been done at time of writing.

## 2. Hard rules imposed by the user/hackathon (audit against these)

1. **Pure vanilla HTML/CSS/JavaScript (ES2020+).** No frameworks, no libraries,
   no build step, no CDN.
2. **Static deliverable:** `index.html` + `style.css` + ES-module `.js` files,
   deployable to Vercel unchanged.
3. **Architecture:** all logic lives in DOM-free ES modules (`core.js`) that take
   dependencies (clock, storage, callbacks) as injected arguments, so the same
   file runs in Node for tests and in the browser. UI files (`app.js`) only wire
   DOM events to core functions.
4. **Tests:** a single `test.mjs` using `node:assert`. `node test.mjs` prints
   PASS/FAIL per test and exits non-zero on failure.
5. **Zero console errors/warnings:** `<link rel="icon" href="data:,">`, every
   `localStorage` read/write and `JSON.parse` wrapped in try/catch, anything
   loaded from storage validated before use.
6. **Stable IDs/classes** exactly as implemented (graders may query them —
   see the ID table in §7). Do not rename casually.
7. **Required function names** (used in README answers): `createStudio`,
   `beginStroke`, `paintCell`, `endStroke`, `undo`, `redo`, `clearBoard`,
   `floodFill`, `getGrid`, `getHistory`, `serialize`, `load`,
   `createReplayPlayer`, `start`, `setSpeed`, `cancel`, `isRunning`
   (plus UI helpers `paintLine`, `cellFromEvent`, `finishDrag`, `renderAll`).

## UI screenshots (actual captures, committed in `screenshots/`)

Captured from the running app at http://127.0.0.1:8000/ (console errors: none).
Sample artwork was seeded through the app's own saved-state format
(`pixelreplay-v1` localStorage entry, one 70-cell stroke), then the page was
reloaded. Captures were taken at 55% page zoom in a small browser viewport, so
they show the stacked (narrow-width) layout; at desktop widths the panel sits
left of the grid instead. Verify the desktop layout when auditing.

![Studio with restored pixel artwork](screenshots/ui-studio.png)
*Studio after reload: artwork + "Restored your saved artwork" from localStorage.*

![Colour palette and tools](screenshots/ui-controls.png)
*Palette swatches, custom colour picker (#ff4757), Brush/Eraser/Bucket tools.*

![Time-lapse replay mid-run](screenshots/ui-replay.png)
*Replay in progress at 20/70 cell steps (status: "Replaying…"); the shadow
grid redraws the heart stroke by stroke while the studio grid is untouched.*

## 3. Original task requirements (from the hackathon statement, condensed)

- 16×16 interactive grid, CSS Grid `repeat(16, 1fr)`, **event delegation** on the
  parent container (not 256 listeners), user-select none.
- Single-click and click-and-drag painting; selectable palette, custom
  `<input type="color">`, eraser tool.
- Undo/Redo buttons + Ctrl+Z / Ctrl+Y; a continuous drag is **one** history entry;
  redo branch cleared when a new edit is made after undoing.
- Time-lapse Replay: replay recorded actions in chronological order from a blank
  grid, speeds 1×/2×/4×, user edits disabled during playback.
- Clear Board button; auto-save canvas + history to `localStorage`.
- Optional: paint bucket (flood fill) and/or PNG export. (Both implemented.)
- README must answer two questions referencing actual code (see Appendix A):
  - **Q1:** When dragging over 5 cells (one cell visited twice), what exactly is
    pushed to `undoStack`, and how is the original colour of a revisited cell
    preserved?
  - **Q2:** Does replay read `undoStack` or a separate log? What happens if speed
    is changed or Clear Board is hit mid-replay?
- Zero console errors; keep pointer state clean if the mouse is released outside
  the grid.

## 4. Repository layout

| File | Lines | Role |
|---|---|---|
| `index.html` | ~104 | Semantic page: topbar, control panel (palette/tools/history/replay/canvas), empty `#grid` container (cells built by JS), `<script type="module" src="app.js">` |
| `style.css` | ~94 | Dark studio theme; `.grid` uses `grid-template-columns:repeat(16,1fr)`, `touch-action:none`, `user-select:none`; responsive stacking under 760px; design-engineering motion/focus/reduced-motion rules (see §7) |
| `core.js` | ~310 | **All logic, DOM-free.** Exports `createStudio`, `createReplayPlayer`, `REPLAY_STEP_MS` (=50), `COLOR_RE` |
| `app.js` | ~288 | **UI wiring only.** Imports from `core.js`; building 256 cells, pointer handling, keyboard, replay UI state, PNG export |
| `test.mjs` | ~223 | 7 `node:assert` tests against `core.js` (fake clock, counting fake storage) |
| `README.md` | ~133 | User-facing docs + answers to Q1/Q2 (full text in Appendix A) |
| `AUDIT_BRIEF_FOR_AI.md` | — | This file |
| `screenshots/` | 4 PNGs | `ui-studio.png`, `ui-controls.png`, `ui-replay.png`, `ui-mobile.png` — real UI captures embedded above and in README |

No `package.json`, no dependencies, no build tooling — by design.

## 5. Architecture at a glance

```
index.html ──loads──▶ app.js (DOM wiring, storage adapter, pointer events)
                          │
                          ▼ imports
                       core.js  decide: createStudio({size, storage, now})
                          │       createReplayPlayer({studio, now, onFrame, onDone})
                          ├─ owns: grid[256], undoStack, redoStack, active stroke Map
                          ├─ persists {v:1, undo, redo} via injected storage (try/catch)
                          └─ notifies subscribers on clear/load (replay self-cancels)
test.mjs ──imports──▶ core.js with fake clock + fake storage (no DOM involved)
```

Dependency injection points (core never touches `window`/`document`/`localStorage`
directly): `storage` (getItem/setItem, Map-style get/set, or plain object),
`now()` clock, replay callbacks `onFrame`/`onDone`, and an optional replay
`scheduler` (defaults to `setTimeout`; the timer is `unref()`'d in Node so tests
exit cleanly).

## 6. core.js — API contract and data model (the heart of the project)

### `createStudio({ size = 16, storage = null, now = Date.now })`

Returns an object with `size` plus: `beginStroke()`, `paintCell(idx, colour)`,
`endStroke()`, `floodFill(idx, colour)`, `clearBoard()`, `undo()`, `redo()`,
`getGrid()`, `getHistory()`, `serialize()`, `load(json)`, and `subscribe(fn)`
(extra, see §9). Colour = `null` (eraser/empty) or `#rgb`/`#rrggbb` (`COLOR_RE`).

**State:** `grid` (array of `size*size`, `null` or colour), `undoStack`,
`redoStack`, `activeStroke` (`Map<idx,{from,to}>` or null), subscriber set.

**History entry shapes — exactly these, no extra fields:**

```js
{ cells: [[idx, from, to], ...] }              // one stroke / one flood fill
{ type: 'clear', before: [...256 colours] }    // clearBoard (undo restores `before`)
```

**Verified design decisions (do not "fix" these without re-reading tests):**

1. **One drag = ONE undo entry.** `paintCell` records into a
   `Map<idx, {from, to}>`. First touch stores `from`; revisiting a cell in the
   same stroke **only updates `to`** — the original colour is never overwritten.
   Grid is mutated live during the stroke (UI depends on this).
2. Cells whose net change is zero (`from === to`, e.g. A→B→A) are filtered out in
   `endStroke()`; an empty stroke is **not pushed** and does **not** clear redo.
3. **Redo stack cleared only when a stroke is committed** (`commitEntry` pushes to
   `undoStack`, resets `redoStack = []`, persists, notifies).
4. Painting a cell with its current colour is a no-op (returns `false`).
5. `clearBoard()` is itself an undoable `{type:'clear', before}` entry.
   Clearing an already-empty board is a no-op (no entry), but it still
   notifies `{type:'clear'}` so a running replay cancels (FIX 2).
6. `floodFill(startIdx, colour)` is **iterative** (explicit stack array + visited
   flags, no recursion) and **one call = one stroke** (one entry, one undo step).
   Filling with the region's existing colour is a no-op.
7. `undo()`/`redo()` first end any active stroke (`endStroke()`), then move the
   entry between stacks applying `from`/`to` (or restoring `before` / re-clearing).
8. `getGrid()` returns a copy; `getHistory()` returns a deep clone (JSON) of the
   **undo stack only** (the applied history) — callers cannot mutate internals.
9. `serialize()` returns JSON of exactly `{v:1, undo, redo}`. **Only that is ever
   persisted** (key `pixelreplay-v1`); the grid is derived, never stored.
10. `load(json)` validates shape (`v===1`, arrays), every entry
    (`isValidEntry` — rejects non-objects, unknown `type`, empty stroke
    entries, duplicate cell indexes within one stroke, invalid index ranges,
    invalid colours, and `clear.before` lengths ≠ 256), index ranges, and the
    colour regex. Valid → rebuild grid by replaying the undo stack.
    Invalid/corrupt or circular/non-JSON input → resets to an empty studio,
    returns the studio, **does not throw**, and does not overwrite storage.
    `load` accepts a JSON string or an object.
11. If a `storage` adapter is passed to `createStudio`, saved state is loaded at
    construction (invalid saved data → empty studio). All storage reads/writes
    are try/catch-guarded; a throwing/full/blocked store degrades to in-memory.
12. `paintCell` called with **no active stroke** commits immediately as a
    single-cell stroke (convenience semantics — the UI always uses explicit
    `beginStroke`/`endStroke`; keep this or update tests/UI together).
13. `subscribe(fn)` returns an unsubscribe function; listeners are called with
    `{type:'stroke'|'clear'|'load'}` inside try/catch. This exists so replay can
    cancel itself on clear/load (see below).
14. `now` is accepted per spec but unused — entries deliberately carry **no
    timestamps** (graders/tests may deep-equal entry shapes).

**Code essence — the stroke Map (Q1's core):**

```js
const rec = activeStroke.get(idx);
if (rec) { rec.to = color; grid[idx] = color; return true; }   // revisit: only `to`
if (grid[idx] === color) return false;                          // no-op
activeStroke.set(idx, { from: grid[idx], to: color });         // first touch: freeze `from`
grid[idx] = color;
```

**Code essence — commit:**

```js
function commitEntry(entry) {
  undoStack.push(entry); redoStack = []; persist();
  notify({ type: entry.type === 'clear' ? 'clear' : 'stroke' });
}
```

### `createReplayPlayer({ studio, now, onFrame, onDone, schedule?, unschedule? })`

Returns `{ start(speed), setSpeed(s), cancel(), isRunning(), tick() }`
(`tick` is an extra exported for deterministic fake-clock tests).

- **Source of truth:** reads the **complete applied `undoStack`** via
  `studio.getHistory()` at `start()`, in original order (undone strokes are on
  the redo stack and are never replayed). There is no separate log.
- **Timeline:** stroke entries flatten into per-cell steps `[[idx, to], …]`
  in order; a `clear` entry becomes a reset event: the shadow grid is blanked
  and that reset is emitted as its own frame (`meta.idx === null`).
  Frames are emitted against a **shadow grid** (starts all-`null`):
  `onFrame([...shadow], { index, total, idx })`.
- **Timing:** accumulator pattern — `accumulator += elapsed * speed` in `tick()`,
  one frame per `REPLAY_STEP_MS` (50 ms) of accumulated time. The frame rate is
  per **cell step**, not per stroke (deliberate choice; see §10).
- **`setSpeed(s)` mid-run:** only replaces the multiplier; accumulator and
  `lastTime` untouched, so the next tick just advances further. No restart.
- **`cancel()`:** bumps an internal `token`, stops the timer, sets
  `running=false`; scheduled callbacks capture their token and ignore stale
  ticks. `cancel()` does **not** call `onDone`.
- **Clear during replay:** the player subscribes to the studio at creation;
  a `clear` (or `load`) notification calls `cancel()`. Result: no further
  frames, no `onDone`, studio grid exactly as `clearBoard()` left it, and the
  shadow grid is discarded. Nothing is persisted during replay (the player calls
  no mutating studio method).
- **Empty history:** `start()` returns `false` and calls `onDone` immediately.
- Invalid/non-positive speeds fall back to `1` (`setSpeed` ignores them).

**Code essence — tick accumulator:**

```js
accumulator += elapsed * speed;
while (running && myToken === token && accumulator >= REPLAY_STEP_MS && stepIndex < steps.length) {
  accumulator -= REPLAY_STEP_MS;
  const [idx, to] = steps[stepIndex]; shadow[idx] = to; stepIndex++;
  onFrame([...shadow], { index: stepIndex - 1, total: steps.length, idx });
}
```

## 7. app.js / index.html / style.css — UI contract

### Stable IDs (graders may query these — preserve them)

`#grid`, `#palette`, `#colorPicker`, `#currentColor`, `#paintBtn`, `#eraserBtn`,
`#bucketBtn`, `#undoBtn`, `#redoBtn`, `#replayBtn`, `#stopReplayBtn`,
`#speedSelect`, `#replayProgress`, `#replayBar`, `#replayCount`, `#clearBtn`,
`#exportBtn`, `#status`, `#historyCount`.
Classes/hooks: `.cell` with `data-i="0..255"`, `.swatch[data-color]`,
`.tool-btn[data-tool]`, `.speed-btn[data-speed]`, `.grid.replaying`.

### Rendering

- 256 `<div class="cell" data-i>` created once by JS inside `#grid`; cells have
  **no listeners**. `renderCell(idx, colour)` paints one cell;
  `renderAll(grid?)` repaints all 256 (after undo/redo/clear/bucket/replay frames).
- During a stroke only touched cells are re-rendered (via `paintCell` return).

### Pointer handling (the trickiest part — audit carefully)

- **One delegated `pointerdown` listener on `#grid`** (plus `lostpointercapture`
  and `contextmenu` on the grid). No per-cell listeners.
- On pointerdown: reject replay-running and non-primary buttons; **cache
  `getBoundingClientRect()` first**, then compute the cell from
  `clientX/clientY` against that rect (`cellFromEvent`, returns -1 outside).
  Rect caching is required because `setPointerCapture` on the grid makes
  `e.target` always the grid during the drag.
- `grid.setPointerCapture(e.pointerId)` in try/catch.
- Bucket tool: pointerdown calls `studio.floodFill(idx, colour)` and returns
  (no drag). Brush/eraser: `studio.beginStroke()`, then window listeners are
  added for `pointermove`, `pointerup`, `pointercancel`, `blur`; the initial
  cell is painted via `onPointerMove`.
- `onPointerMove` uses `paintLine()` — **Bresenham interpolation** between the
  previous and current cell so fast drags leave no gaps. If the pointer moves
  outside the grid (`cellFromEvent` = -1), `lastCell` is reset to -1, so
  re-entering does not draw a line across the exit gap.
- **Active pointer-ID protection:** the id of the pointer that started the drag
  is stored (`activePointerId`); move/up/cancel events from any other pointer
  are ignored, a second `pointerdown` during a drag is rejected, and
  `finishDrag(e)` only ends the stroke for the active pointer (window `blur`,
  which has no pointerId, always ends it).
- `finishDrag()` (on pointerup/pointercancel/lostpointercapture/window blur):
  `studio.endStroke()`, then **removes all temporary window listeners**. Safe to
  call repeatedly (guarded by `dragging` flag).
- `#grid` CSS: `touch-action:none` (touch drags paint instead of scrolling),
  `user-select:none`.

### Tools, keyboard, replay UI, export

- Palette swatches set colour + switch to brush; `#colorPicker` (`input` event)
  does the same with the picked hex; `#currentColor` echoes the hex.
  Eraser paints `null`. Active tool/swatch get `.is-active` + `aria-pressed`.
- **Icons & motion (design-engineering pass, CSS-only):** Brush/Eraser/Bucket
  buttons carry inline 15×15 stroke SVG icons (`.btn-icon`, `currentColor`,
  `aria-hidden`) — no emoji glyphs. Buttons/swatches have `:active` press
  feedback (`scale(0.97)`, swatch `0.94`), 160 ms transitions on the custom
  `--ease-out: cubic-bezier(0.23,1,0.32,1)` for transform and 150 ms `ease` for
  colour/border; hover effects are gated behind
  `@media (hover:hover) and (pointer:fine)`; `:focus-visible` rings on all
  controls; `@media (prefers-reduced-motion: reduce)` disables transform
  transitions. `.cell` background deliberately has **no** transition (paint
  feedback must be instant).
- Undo/Redo buttons call `studio.undo()/redo()`; `keydown` handles
  Ctrl/⌘+Z (undo), Ctrl/⌘+Shift+Z and Ctrl+Y (redo), `preventDefault` when
  handled. **All ignored while replay is running.** Undo/redo button disabled
  state is refreshed from history length / serialized redo length.
- Replay: `#replayBtn` → `setReplayUI(true)` disables palette, colour picker,
  all tool buttons, undo/redo, export; shows Stop + progress; calls
  `player.start(speed)`. Speed via `#speedSelect` or `.speed-btn` (1×/2×/4×)
  calls `player.setSpeed(...)` live. `onFrame` renders the shadow grid and
  updates progress; `onDone` (or Stop/Clear) calls `setReplayUI(false)`, which
  **re-enables all edit controls** and re-renders the real studio grid.
  Clear and Stop intentionally stay enabled during replay (core cancels replay
  safely on clear — see §10).
- `#clearBtn` → `studio.clearBoard()` (undoable). `#exportBtn` → builds a 16×16
  canvas, draws it scaled ×16 (`256×256`) with `imageSmoothingEnabled=false`,
  downloads `pixelreplay-16x16.png`. Empty (`null`) cells export transparent.
- Status line `#status` narrates actions; `#historyCount` shows recorded actions.
- Persistence: `app.js` passes a guarded `localStorage` adapter into
  `createStudio`; refresh restores artwork + undo/redo history via `load()`.
  The adapter tracks the last persist/read outcome (`storageHealthy`); if
  storage is unavailable or full, the status line truthfully warns
  "kept in memory only, will not survive refresh" instead of claiming a save.

### CSS (`style.css`)

Dark theme, flex layout (panel 280px + flexible stage), grid `repeat(16,1fr)`
with 1px gaps, cells `#1c1f28`, responsive single-column under 760px (canvas on
top). No external fonts/assets.

## 8. Tests (`test.mjs`) — what is asserted, verbatim intent

Run: `node test.mjs`. Uses a counting fake storage and a manually advanced fake
clock (`let t=0; now: () => t`, advancing `t` then calling `player.tick()`).

1. **Drag revisit:** strokes `[10,11,12,11,13,14]`, cell 11 repainted green →
   exactly 1 history entry, 5 cells, cell 11 recorded `[11, null, '#00ff00']`,
   order `[10,11,12,13,14]`.
2. **Undo/redo:** one undo returns all 5 cells to `null`; redo restores them.
3. **Redo branch cleared:** undo, then a new stroke → serialized redo length 0,
   `redo()` false, new cell painted, old cell stays `null`.
4. **A→B→A net-zero:** pushing red→blue→null on one cell in one stroke (and
   painting the current colour) pushes nothing; history empty.
5. **Replay (5 sub-cases):** frames emitted in stroke order `[0,1,2]`; final
   shadow frame equals the studio grid; studio grid unchanged by replay;
   `setSpeed(4)` mid-run finishes sooner than 1× (both directly and in a
   controlled 1×-vs-4× run); `cancel()` mid-run → no further frames, no `onDone`;
   `clearBoard()` mid-run → player cancelled (stale ticks ignored), studio grid
   untouched by replay afterwards; **zero storage writes during replay**.
6. **Flood fill wall:** vertical wall at column x=8; `floodFill(0, red)` fills
   exactly **128** cells (8×16), doesn't cross the wall, is a **single** undo
   step; filling an already-matching region is a no-op.
7. **Corrupt load:** `load('not json{')`, bad colour (`'red'`), wrong-length
   `clear.before`, `null`/`undefined` → empty studio, same studio object
   returned, no throw. Valid `serialize()`→`load()` round-trip restores grid +
   3-entry history including undoing a clear. Corrupt storage at construction →
   empty studio.

Expected output ends with `All 7 tests passed` and exit code 0.

## 9. Recent fixes (bugs found during the build — verify they stay fixed)
These were caught by re-reading/testing the first implementation. An auditor
should confirm each fix is present and look for siblings of the same bug class:

1. **TDZ crash in `app.js` (fixed):** `let activeColor = RED_NULL;` appeared
   *before* `const RED_NULL = null;` → ReferenceError at startup. Fixed by
   initialising `activeColor = null` directly and deleting `RED_NULL`.
2. **Pointerdown cell computed before rect existed (fixed, would have broken all
   painting):** the handler called `cellFromEvent(e)` while `dragRect` was still
   `null` (always returning -1), and only cached the rect afterwards. Fixed by
   caching `getBoundingClientRect()` **first**, clearing it again if the cell is
   out of bounds.
3. **Replay end left tools permanently disabled (fixed):** `setReplayUI(false)`
   re-rendered and refreshed undo/redo, but never re-enabled the palette, tools,
   colour picker, or export button — after one replay they stayed disabled
   forever. Fixed: on `setReplayUI(false)`, set every edit control
   `disabled = false`, *then* `refreshHistoryUI()` overrides undo/redo disabled
   state according to actual history.
4. **Pointer-exit gap + multi-pointer hijack (fixed):** when the pointer left
   the grid, `lastCell` kept its stale value, so re-entering far away drew a
   Bresenham line across cells the pointer never hovered over. Fixed: reset
   `lastCell = -1` whenever the computed cell is outside. Also added
   active-pointer protection (`activePointerId`): only the pointer that began
   the drag can move/end it, and a second `pointerdown` mid-drag is rejected —
   previously a second touch/mouse event could paint into or end the stroke.
5. **Storage-failure feedback was untruthful (fixed):** the adapter swallowed
   `localStorage` errors while the UI still announced "Stroke saved ·
   auto-saved". Fixed: the adapter records the outcome of the last read/write
   (`storageHealthy`); on failure the status line warns the artwork is kept in
   memory only and will not survive refresh.
6. **Docs said `file://` works (fixed):** README/brief implied opening
   `index.html` directly was fine. It is not (ES modules + storage need an
   http origin). Docs now require a local static server.
7. **Design-engineering polish (applied, CSS-only):** buttons/swatches had no
   press feedback, hover scale snapped instantly and also fired on touch, there
   were no focus-visible rings and no reduced-motion handling. Fixed with
   `:active` scales, custom `--ease-out` transitions (transform/opacity/colour
   only), hover gated to `(hover:hover) and (pointer:fine)`, `:focus-visible`
   outlines, and a reduced-motion block. Verified in-browser: rules present in
   computed styles; under an emulated `prefers-reduced-motion: reduce` the
   transitions correctly compute to `none`.
8. **Emoji tool glyphs replaced with SVG icons (applied):** 🖌/⌫/🪣 render
   inconsistently across platforms. Replaced with inline stroke SVGs
   (`.btn-icon`, inheriting `currentColor`); `screenshots/ui-controls.png`
   refreshed. IDs, `data-tool`, and text labels unchanged.
9. **Backend patch applied — complete-history replay (FIX 1, applied):** old
   `start()` skipped everything before the last `clear` entry, so
   stroke → Clear → stroke lost the first stroke in the replay. Fixed:
   `createReplayPlayer.start()` now reads the complete applied `undoStack`
   in order; stroke entries flatten to per-cell steps, a `clear` entry
   becomes a reset event (shadow grid blanked, emits its own frame with
   `meta.idx === null`). Existing accumulator, speed, and token design
   preserved; no separate event log.
10. **clearBoard() on an already-empty board now notifies (FIX 2, applied):**
   the old early `return false` skipped `notify`, so a running replay was
   not cancelled when the real board was already empty (e.g. paint red →
   erase red). `clearBoard()` now notifies `{type:'clear'}` in the empty
   case too; it still returns `false` and creates no history entry.
11. **isValidEntry() hardened (FIX 3, applied):** now rejects empty stroke
   entries (`cells: []`) and duplicate cell indexes within one stroke
   (in addition to all previous index/colour/before checks). `load()`
   also wraps the clone/rebuild in try/catch so circular or
   non-JSON-compatible data resets to the safe empty state instead of
   throwing.
12. **Deployment/ops notes (not code bugs):**
   - The first `gh repo create … --push` printed a PowerShell "exit code 1"
     wrapper error from stderr, but the push itself succeeded (verified by
     `git status` showing `main...origin/main` in sync). Don't trust that exit
     code alone; verify with `git status`/`gh repo view`.
   - The background localhost server was cancelled by a session restart once.
     If http://127.0.0.1:8000/ stops responding, restart with
     `python -m http.server 8000 --bind 127.0.0.1` in the project folder.
   - `refreshHistoryUI()` references `player` before its `const` declaration in
     source order. This is safe only because it is first *called* at init, after
     `player` is created. Audit this if refactoring init order.

## 10. Intentional deviations & judgment calls (not bugs — documented choices)

- **Replay granularity:** one frame per *cell step* every `REPLAY_STEP_MS`=50ms
  (× speed), not one frame per stroke. The spec said "frames appear in stroke
  order" without fixing granularity; per-cell gives the time-lapse animation.
- **Extra exports beyond the spec'd API:** `studio.subscribe()`, `player.tick()`,
  optional `schedule`/`unschedule` injection, exported `REPLAY_STEP_MS`/`COLOR_RE`.
  Required names from the spec are all present unchanged.
- **`paintCell` outside a stroke** commits a single-cell stroke (see §6.12).
- **`clearBoard()` on an empty board** is a no-op (no history entry) but
  still notifies `{type:'clear'}` (so a running replay cancels). Clearing a
  non-empty board mid-stroke discards the active stroke Map but includes the
  in-progress painting in `before` (grid is mutated live, so it's captured).
- **Failed `load()`** resets in-memory state but does not overwrite storage.
- **Empty replay** calls `onDone` synchronously and `start()` returns `false`;
  UI translates that into "Nothing to replay yet".
- **`cancel()` never calls `onDone`** (by design; UI restores itself).
- **During replay, Clear and Stop remain enabled** in the UI; palette/tools/
  undo/redo/export/pointer-painting are disabled. This demonstrates the core's
  clear-cancels-replay path.
- **PNG export:** transparent background for empty cells; 256×256 output.
- **Screenshots:** real UI captures now live in `screenshots/`
  (`ui-studio.png`, `ui-controls.png`, `ui-replay.png`), embedded above and in
  the README. Caveat: captured at 55% zoom in a small viewport (stacked layout,
  see above) — re-check the two-column desktop layout at a wide viewport.
- **Colours** accept `#rgb` as well as `#rrggbb` (input colour pickers always
  produce `#rrggbb`, so this only matters for API/storage data).

## 11. Suggested audit checklist for the receiving AI

Core logic (`core.js`):
- [ ] Re-run `node test.mjs`; confirm 12/12 PASS and exit 0. Try to break Q1/Q2
      invariants with your own cases (revisit-then-erase, undo during active
      stroke, flood fill whole board, fill from a wall cell, redo after clear).
- [ ] Confirm replay can never mutate the studio or trigger persistence
      (search for studio mutator calls inside `createReplayPlayer`).
- [ ] Confirm `setSpeed` mid-run and Clear-during-replay behaviour matches §6
      and test 5, including "no frames after cancel/clear" with stale timers.
- [ ] Check `load()` validation completeness (entry types, index bounds, colour
      regex, `clear.before` length) and that every failure path returns an
      empty studio without throwing. Check `clone()` safety for stored data.
- [ ] Check `floodFill` visited-marking correctness when the fill colour equals
      a neighbour's colour (grid mutates during traversal).

UI (`app.js`/`index.html`/`style.css`) — needs a real browser:
- [ ] Load the page: zero console errors/warnings (including favicon).
- [ ] Paint single cells and fast drags (lines, diagonals, reversals): no gaps,
      one undo step per drag, release outside the window ends the stroke.
- [ ] Bucket, eraser, palette, custom colour, Clear (then undo), export PNG
      (open the file: 256×256, crisp pixels).
- [ ] Undo/redo via buttons and Ctrl/⌘+Z / +Shift+Z / Ctrl+Y; redo branch dies
      on new paint after undo.
- [ ] Replay at 1×/2×/4×, change speed mid-run, Stop mid-run, Clear mid-run,
      try to paint/shortcut during replay (must be ignored), confirm controls
      are usable again afterwards (regression §9.3).
- [ ] Refresh the page: artwork and history restored; corrupt the
      `pixelreplay-v1` localStorage value and refresh (must boot empty, no errors).
- [ ] Touch device/emulation: drag painting works, page doesn't scroll
      (`touch-action:none`), no text selection.

Repo/hygiene:
- [ ] No frameworks/CDNs/build artefacts; IDs in §7 unchanged; required function
      names unchanged; README Q1/Q2 answers still match the code (Appendix A).
- [ ] Confirm the `screenshots/` images render (brief + README) and match the
      current UI; re-capture at desktop width if the stacked-layout caveat (§10)
      matters for judging, and consider adding a short screen recording.

**Requested output format from the auditor:** findings grouped by severity
(blocker / should-fix / nit), each with `file:function/line`, reproduction
steps, expected vs actual, and a minimal suggested fix. Explicitly state
"no issues found" per checklist area rather than omitting it. Do not rename
IDs/functions or change the data-model shapes in §6 without flagging it as a
breaking change against tests 1–7.

---

## 12. Real-browser test results (in-app Chromium, localhost:8000)

Method note: the browser drag tool cannot target the gridcells (they are
non-interactive and get no snapshot refs), so strokes were driven with real
`PointerEvent`s dispatched at coordinates computed from the grid's bounding
rect — this exercises the exact production handlers (pointerdown delegation,
capture attempt, window move/up, Bresenham, `endStroke`). Buttons were clicked
through their real handlers. Console errors were checked after every stage:
**[] every time.**

| # | Test | Result |
|---|---|---|
| 1 | Click + diagonal drag (17→34→51) and fast jump (51→100) | PASS — Bresenham filled 67, 84; the whole drag was **1 history entry** |
| 2 | Pointer exits grid mid-stroke, re-enters at cell 110 | PASS — `lastCell` reset: cells 102–108 **not** painted (no line across the gap); 110 painted |
| 3 | Second pointer (`pointerId: 2`) moves / downs / ups mid-stroke | PASS — fully ignored (120/130 unpainted); stroke continued and ended only on pointer 1's up |
| 4 | Revisit cell in same stroke, then Undo / Redo | PASS — one Undo cleared the entire stroke, Redo restored it exactly. (Different-colour revisit is covered by core test 1; UI captures colour at pointerdown, so mid-stroke colour change isn't possible.) |
| 5 | Undo → paint new cell → Redo | PASS — redo button disabled, persisted redo length 0, Redo click was a no-op; separate Undo→Redo of the new cell also worked |
| 6 | Storage failure (simulated quota throw on `setItem`) | PASS — status truthfully showed "⚠ Browser storage unavailable/full — kept in memory only…"; after restoring storage, status returned to "Stroke saved · auto-saved" |
| 7 | Replay 1× with mid-run speed change to 4× (19 steps) | PASS — mid-run 8/19 with tools disabled + Stop visible; after switching, finished, status "Replay finished", exact artwork restored, tools re-enabled |
| 8 | Replay speed button 2× clicked mid-run | PASS — button became active, `#speedSelect` synced to `2`, replay finished, tools enabled |
| 9 | Stop Replay mid-run | PASS — status "Replay stopped", artwork intact, tools enabled, and no further frames/status change after a 700 ms wait |
| 10 | Clear Board mid-replay | PASS — board empty, tools re-enabled, Replay button back, no stale frames after 700 ms |
| 11 | Refresh persistence | PASS — painted [40,41,42] + history count 7 restored after reload, status "Restored your saved artwork" |
| 12 | Bucket flood fill | PASS — filled all 256 cells from one click, **one** Undo restored [40,41,42] |
| 13 | Eraser | PASS — erased cell 41 only; Undo restored it |
| 14 | PNG export | PASS — real download `pixelreplay-16x16.png`, 2,393 bytes, verified 256×256 |
| 15 | Narrow/mobile viewport (~598 px) | PASS — stacked layout, canvas on top, painting/status/export all worked; see `screenshots/ui-mobile.png` |
| 16 | Design-polish + SVG-icon pass (§9.7–8) | PASS — stylesheet contains `:active` scales, hover gate, `:focus-visible`, reduced-motion block; under emulated reduced-motion transitions compute to `none`; Brush/Eraser/Bucket contain `svg.btn-icon`, no emoji; console `[]` (refreshed `ui-controls.png` shows icons) |
| 17 | FIX 1: replay stroke → Clear → stroke, chronological, clear frame | PASS — frames `[0, null, 5]`, clear frame blank, final shadow grid = real grid |
| 18 | FIX 2: paint red → erase red → board empty → start replay → `clearBoard()` | PASS — player cancelled, zero further frames |
| 19–21 | FIX 3: empty stroke entry / duplicate index / circular object `load()` | PASS — all reset to empty studio, no throw |

Node suite: `node test.mjs` → 12/12 PASS (7 original + 5 new), exit 0.

## Appendix A — README.md (full verbatim text)

# PixelReplay — 16×16 Pixel Art Studio (Script Wars 2026, Task 02)

A pure-vanilla DOM-grid pixel art editor: click-and-drag painting, a branching
Undo/Redo stack, flood fill, PNG export, auto-save to `localStorage`, and an
animated time-lapse **Replay** that redraws your artwork stroke by stroke.

No frameworks, no libraries, no build step, no CDN. Deployable to Vercel as-is
(it is just static files).

## Run it

- **Browser:** serve the folder with a local static server and open it over HTTP — e.g. `python -m http.server 8000 --bind 127.0.0.1`, then visit http://127.0.0.1:8000/ (or `npx serve .`). Do **not** open `index.html` via `file://`: ES-module scripts and `localStorage` require an http origin and will fail from `file://`.
- **Tests:** `node test.mjs` — prints PASS/FAIL per test and exits non-zero on failure.

## Files

| File | Role |
|---|---|
| `index.html` | Semantic toolbar + the grid container (`#grid`); cells are created by JS |
| `style.css` | CSS Grid layout (`repeat(16, 1fr)`), tool highlights, `touch-action:none`, `user-select:none` |
| `core.js` | DOM-free logic: `createStudio({size, storage, now})` and `createReplayPlayer({studio, now, onFrame, onDone})`. Clock/storage are injected, so the same file runs in Node tests and in the browser. |
| `app.js` | UI wiring only: event delegation, pointer capture, Bresenham interpolation, keyboard shortcuts, PNG export |
| `test.mjs` | 7 tests using `node:assert` (no framework) |

## Data structures

- **Grid:** a plain array of 256 entries (`null` or a `#rrggbb` colour), index = `row * 16 + col`.
- **History:** two internal stacks in `createStudio`, `undoStack` and `redoStack`.
  Every committed action is one entry, in one of two shapes:
  - Stroke: `{ cells: [[idx, from, to], …] }`
  - Clear: `{ type: 'clear', before: […256 colours…] }` (undo restores `before`)
- **Persistence:** only `{ v: 1, undo, redo }` is saved (under the `pixelreplay-v1`
  key) — the grid itself is derived by replaying the undo stack in `load()`.

## Question 01 — what exactly is pushed when I drag across 5 cells, and how is a revisited cell protected?

`app.js` calls `studio.beginStroke()` on pointerdown, `studio.paintCell(idx, colour)`
for every cell the pointer passes over, and `studio.endStroke()` when the drag ends.
Inside `createStudio`, `paintCell` records into a `Map<idx, {from, to}>`:

- First touch of a cell stores `{ from: <colour before this stroke>, to: <new colour> }`.
- If the pointer revisits the same cell during the same stroke, `paintCell` **only
  updates `to`** (`rec.to = colour`) — the stored `from` is never overwritten.
- Painting a cell with its current colour is a no-op; the eraser is colour `null`.

On `endStroke()`, cells whose net change is zero (`from === to`, e.g. A→B→A) are
dropped, and if anything real remains exactly **one** entry is pushed to `undoStack`
and `redoStack` is cleared. Example — drag over `[10, 11, 12, 11, 13, 14]`, with cell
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
no recursion) and likewise commits as **one** entry — a 128-cell fill is one undo step.

## Question 02 — does replay read `undoStack` or a separate log? What if I change speed or hit Clear mid-replay?

Replay reads the **applied history — the `undoStack`, in order** — via
`studio.getHistory()`. There is no separate log, so strokes you have undone are
never replayed. `createReplayPlayer.start(speed)` builds the full timeline from
every applied entry: stroke entries flatten into per-cell steps
(`[[idx, to], …]`) in their original order, and a `clear` entry blanks the
shadow grid — that reset is emitted as its own frame (`meta.idx === null`).
Frames are emitted against a **shadow grid** via
`onFrame(shadowGrid, {index, total, idx})`. It never
calls any mutating studio method, so `studio.getGrid()` is untouched by replay and
nothing is persisted during playback.

Timing uses an accumulator in `tick()`: `accumulator += elapsed * speed`, emitting
one frame per `REPLAY_STEP_MS` (50 ms) of accumulated time.

- **Changing speed mid-run:** `setSpeed(s)` only replaces the multiplier. The
  accumulator and `lastTime` are untouched, so the *next* tick simply advances
  further — no restart, no skipped/duplicated frames. (In the UI, the 1×/2×/4×
  buttons and `#speedSelect` call `player.setSpeed(...)` directly.)
- **Hitting Clear Board mid-run:** `clearBoard()` notifies subscribers; the replay
  player was subscribed at creation, so it cancels itself (bumps its token, stops
  the timer). This also happens when the actual board is already empty, because
  `clearBoard()` notifies even though it creates no history entry.
  Its scheduled `tick()` loop checks the token and ignores stale ticks,
  so no further frames are emitted and `onDone` is not called. The studio board is
  left exactly as `clearBoard()` left it — the replay's shadow grid is discarded.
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
  started the drag (matched by `activePointerId`) is honoured — a second touch
  cannot hijack the stroke.
- The stroke ends on `pointerup`, `pointercancel`, `lostpointercapture`, or window
  `blur`; the temporary window listeners are removed on release, so releasing
  outside the grid still ends the stroke cleanly.

## Features checklist

- [x] 16×16 CSS-Grid board, click + click-drag painting (event delegation)
- [x] Palette, custom `<input type="color">`, eraser, bucket (flood fill)
- [x] Undo/Redo buttons + Ctrl/⌘+Z, Ctrl/⌘+Shift+Z, Ctrl+Y (ignored during replay)
- [x] Redo branch cleared automatically on any new committed stroke
- [x] Replay from a blank shadow grid at 1×/2×/4×, speed changeable mid-run, edits disabled
- [x] Clear Board (undoable) + PNG export (16×16 canvas scaled ×16, `imageSmoothingEnabled=false`)
- [x] Auto-save to `localStorage`; refresh preserves artwork and history
- [x] Zero console errors/warnings: `<link rel="icon" href="data:,">`, all storage/JSON access in try/catch, loaded data validated

## Screenshots

![PixelReplay studio with restored pixel artwork](screenshots/ui-studio.png)
*Studio with sample artwork restored from localStorage.*

![Colour palette and tools](screenshots/ui-controls.png)
*Palette, custom colour picker, and Brush/Eraser/Bucket tools.*

![Time-lapse replay mid-run](screenshots/ui-replay.png)
*Replay in progress (20/70 cell steps), status shows "Replaying…".*

## Tests

```
$ node test.mjs
PASS 1. drag with revisit = one entry, 5 cells, cell 11 keeps first from + final to
PASS 2. undo restores all 5 to null in one step; redo restores them
PASS 3. undo then a new stroke empties the redo stack
PASS 4. A->B->A in one stroke pushes nothing
PASS 5. replay: stroke order, setSpeed mid-run, cancel, clearBoard cancels, studio untouched, no persist
PASS 6. floodFill against a vertical wall fills exactly 128 cells as one undo step
PASS 7. load() of corrupted JSON returns an empty studio and does not throw
All 7 tests passed
```
