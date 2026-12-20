# PixelReplay — 16×16 Pixel Art Studio (Script Wars 2026, Task 02)

A pure-vanilla DOM-grid pixel art editor: click-and-drag painting, a branching
Undo/Redo stack, flood fill, PNG export, auto-save to `localStorage`, and an
animated time-lapse **Replay** that redraws your artwork cell by cell.

No frameworks, no libraries, no build step, no CDN. Deployable to Vercel as-is
(it is just static files).

**Live demo (GitHub Pages):** https://codewithvaradcodes.github.io/pixelreplay/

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
| `test.mjs` | 12 tests using `node:assert` (no framework) |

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
PASS 8. replay of stroke -> clear -> stroke replays every action in order, with a clear frame
PASS 9. clear on an already-empty board during replay stops the player, no further frames
PASS 10. load() rejects an empty persisted stroke entry
PASS 11. load() rejects duplicate cell indexes within one stroke
PASS 12. load() survives circular / non-JSON objects
PASS 6. floodFill against a vertical wall fills exactly 128 cells as one undo step
PASS 7. load() of corrupted JSON returns an empty studio and does not throw

All 12 tests passed
```
