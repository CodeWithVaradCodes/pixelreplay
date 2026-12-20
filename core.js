// PixelReplay core — DOM-free. All side effects (clock, storage) are injected.

export const REPLAY_STEP_MS = 50;
export const COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const STORAGE_KEY = 'pixelreplay-v1';

function isValidColor(v) {
  return v === null || (typeof v === 'string' && COLOR_RE.test(v));
}
function isCellTuple(c, n) {
  return (
    Array.isArray(c) && c.length === 3 &&
    Number.isInteger(c[0]) && c[0] >= 0 && c[0] < n &&
    isValidColor(c[1]) && isValidColor(c[2])
  );
}
function isValidEntry(e, n) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return false;
  if (e.type === 'clear') {
    return Array.isArray(e.before) && e.before.length === n && e.before.every(isValidColor);
  }
  if (e.type !== undefined) return false;
  if (!Array.isArray(e.cells) || e.cells.length === 0) return false; // reject empty stroke entries
  const seen = new Set(); // reject duplicate cell indexes within one stroke
  for (const c of e.cells) {
    if (!isCellTuple(c, n)) return false;
    if (seen.has(c[0])) return false;
    seen.add(c[0]);
  }
  return true;
}
function clone(x) {
  return JSON.parse(JSON.stringify(x));
}

export function createStudio({ size = 16, storage = null, now = Date.now } = {}) {
  void now; // accepted per spec; entries carry no timestamps by design
  const n = size * size;
  let grid = new Array(n).fill(null);
  let undoStack = [];
  let redoStack = [];
  let activeStroke = null; // Map<idx, {from, to}>
  const listeners = new Set();

  function notify(event) {
    for (const fn of [...listeners]) { try { fn(event); } catch { /* listener errors never break the studio */ } }
  }
  function storageRead() {
    if (!storage) return null;
    try {
      if (typeof storage.getItem === 'function') return storage.getItem(STORAGE_KEY);
      if (typeof storage.get === 'function') return storage.get(STORAGE_KEY);
      const v = storage[STORAGE_KEY];
      return v === undefined ? null : v;
    } catch { return null; }
  }
  function persist() {
    if (!storage) return;
    try {
      const json = serialize();
      if (typeof storage.setItem === 'function') storage.setItem(STORAGE_KEY, json);
      else if (typeof storage.set === 'function') storage.set(STORAGE_KEY, json);
      else storage[STORAGE_KEY] = json;
    } catch { /* storage full/unavailable: studio keeps working in-memory */ }
  }
  function commitEntry(entry) {
    undoStack.push(entry);
    redoStack = [];
    persist();
    notify({ type: entry.type === 'clear' ? 'clear' : 'stroke' });
  }

  function beginStroke() {
    if (activeStroke) return false;
    activeStroke = new Map();
    return true;
  }

  function paintCell(idx, color) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= n || !isValidColor(color)) return false;
    if (!activeStroke) {
      // Single-cell stroke when called outside an explicit drag.
      if (grid[idx] === color) return false;
      const from = grid[idx];
      grid[idx] = color;
      commitEntry({ cells: [[idx, from, color]] });
      return true;
    }
    const rec = activeStroke.get(idx);
    if (rec) {
      rec.to = color; // revisit: only update `to`, never overwrite `from`
      grid[idx] = color;
      return true;
    }
    if (grid[idx] === color) return false; // painting current colour is a no-op
    activeStroke.set(idx, { from: grid[idx], to: color });
    grid[idx] = color;
    return true;
  }

  function endStroke() {
    if (!activeStroke) return false;
    const cells = [];
    for (const [idx, rec] of activeStroke) {
      if (rec.from !== rec.to) cells.push([idx, rec.from, rec.to]);
    }
    activeStroke = null;
    if (cells.length === 0) return false; // empty / net-zero stroke: not pushed, redo untouched
    commitEntry({ cells });
    return true;
  }

  function floodFill(startIdx, color) {
    if (!Number.isInteger(startIdx) || startIdx < 0 || startIdx >= n || !isValidColor(color)) return false;
    if (activeStroke) endStroke();
    const target = grid[startIdx];
    if (target === color) return false;
    const cells = [];
    const visited = new Array(n).fill(false);
    const stack = [startIdx];
    visited[startIdx] = true;
    while (stack.length > 0) { // iterative DFS, no recursion
      const i = stack.pop();
      if (grid[i] !== target) continue;
      cells.push([i, target, color]);
      grid[i] = color;
      const x = i % size, y = Math.floor(i / size);
      const neighbours = [];
      if (x > 0) neighbours.push(i - 1);
      if (x < size - 1) neighbours.push(i + 1);
      if (y > 0) neighbours.push(i - size);
      if (y < size - 1) neighbours.push(i + size);
      for (const nb of neighbours) {
        if (!visited[nb] && grid[nb] === target) { visited[nb] = true; stack.push(nb); }
      }
    }
    if (cells.length === 0) return false;
    commitEntry({ cells });
    return true;
  }

  function clearBoard() {
    activeStroke = null; // in-progress changes are already in `before`
    if (grid.every((c) => c === null)) {
      // Still signal 'clear' so a running replay cancels, even though the
      // actual board was already empty and no history entry is created.
      notify({ type: 'clear' });
      return false;
    }
    const before = [...grid];
    grid = new Array(n).fill(null);
    commitEntry({ type: 'clear', before });
    return true;
  }

  function undo() {
    if (activeStroke) endStroke();
    const entry = undoStack.pop();
    if (!entry) return false;
    if (entry.type === 'clear') grid = [...entry.before];
    else for (const [idx, from] of entry.cells) grid[idx] = from;
    redoStack.push(entry);
    persist();
    return true;
  }

  function redo() {
    if (activeStroke) endStroke();
    const entry = redoStack.pop();
    if (!entry) return false;
    if (entry.type === 'clear') grid = new Array(n).fill(null);
    else for (const [idx, , to] of entry.cells) grid[idx] = to;
    undoStack.push(entry);
    persist();
    return true;
  }

  function getGrid() { return [...grid]; }
  function getHistory() { return clone(undoStack); }

  function serialize() {
    return JSON.stringify({ v: 1, undo: undoStack, redo: redoStack });
  }

  function load(json) {
    activeStroke = null;
    let parsed = null;
    try { parsed = typeof json === 'string' ? JSON.parse(json) : json; } catch { parsed = null; }
    const valid = parsed && typeof parsed === 'object' && !Array.isArray(parsed) &&
      parsed.v === 1 && Array.isArray(parsed.undo) && Array.isArray(parsed.redo) &&
      parsed.undo.every((e) => isValidEntry(e, n)) && parsed.redo.every((e) => isValidEntry(e, n));
    if (!valid) {
      grid = new Array(n).fill(null);
      undoStack = [];
      redoStack = [];
      notify({ type: 'load' });
      return api;
    }
    try {
      undoStack = clone(parsed.undo);
      redoStack = clone(parsed.redo);
      grid = new Array(n).fill(null); // grid is derived by replaying the undo stack
      for (const entry of undoStack) {
        if (entry.type === 'clear') grid = new Array(n).fill(null);
        else for (const [idx, , to] of entry.cells) grid[idx] = to;
      }
    } catch {
      // Circular / non-JSON-compatible data: fall back to the safe empty state.
      grid = new Array(n).fill(null);
      undoStack = [];
      redoStack = [];
    }
    notify({ type: 'load' });
    return api;
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  const api = {
    size, beginStroke, paintCell, endStroke, floodFill,
    clearBoard, undo, redo, getGrid, getHistory, serialize, load, subscribe,
  };

  const saved = storageRead();
  if (saved !== null && saved !== undefined) load(saved);
  return api;
}

export function createReplayPlayer({ studio, now = Date.now, onFrame = () => {}, onDone = () => {}, schedule = null, unschedule = null } = {}) {
  let running = false;
  let token = 0; // stale-tick guard: cancel()/clearBoard bump it
  let speed = 1;
  let lastTime = 0;
  let accumulator = 0;
  let steps = []; // [[idx, to], ...] flattened in applied-history order
  let shadow = [];
  let stepIndex = 0;
  let timer = null;

  const size = (studio && studio.size) || 16;
  const n = size * size;

  function clearTimer() {
    if (timer !== null) {
      try { if (unschedule) unschedule(timer); else clearTimeout(timer); } catch { /* noop */ }
      timer = null;
    }
  }
  function scheduleLoop(myToken) {
    clearTimer();
    const run = () => {
      if (myToken !== token || !running) return;
      tick();
      if (running && myToken === token) scheduleLoop(myToken);
    };
    try {
      timer = schedule ? schedule(run, 16) : setTimeout(run, 16);
      if (timer && typeof timer.unref === 'function') timer.unref();
    } catch { timer = null; } // no scheduler available: manual tick() still works
  }
  function finish(myToken) {
    if (myToken !== token) return;
    running = false;
    token++;
    clearTimer();
    try { onDone(); } catch { /* callback errors never break the player */ }
  }
  function cancel() {
    token++;
    running = false;
    clearTimer();
  }
  function start(s = 1) {
    cancel();
    speed = Number.isFinite(s) && s > 0 ? s : 1;
    const myToken = token;
    let history = [];
    try { history = studio.getHistory(); } catch { history = []; }
    // Build the complete applied timeline (FIX 1): every entry in order.
    // Stroke entries become individual cell steps; a clear entry becomes a
    // reset event that blanks the shadow grid and emits its own frame.
    steps = [];
    for (const e of history) {
      if (!e || typeof e !== 'object') continue;
      if (e.type === 'clear') steps.push({ clear: true });
      else if (Array.isArray(e.cells)) for (const [idx, , to] of e.cells) steps.push({ idx, to });
    }
    shadow = new Array(n).fill(null); // playback starts from a blank grid
    stepIndex = 0;
    accumulator = 0;
    lastTime = now();
    running = true;
    if (steps.length === 0) { finish(myToken); return false; }
    scheduleLoop(myToken);
    return true;
  }
  function tick() {
    if (!running) return false;
    const myToken = token;
    const t = now();
    let elapsed = t - lastTime;
    lastTime = t;
    if (!(elapsed > 0)) elapsed = 0;
    accumulator += elapsed * speed;
    while (running && myToken === token && accumulator >= REPLAY_STEP_MS && stepIndex < steps.length) {
      accumulator -= REPLAY_STEP_MS;
      const ev = steps[stepIndex];
      if (ev.clear) {
        shadow = new Array(n).fill(null); // a Clear entry resets the shadow grid
      } else if (Number.isInteger(ev.idx) && ev.idx >= 0 && ev.idx < n) {
        shadow[ev.idx] = ev.to;
      }
      stepIndex++;
      try {
        onFrame([...shadow], { index: stepIndex - 1, total: steps.length, idx: ev.clear ? null : ev.idx });
      }
      catch { /* callback errors never break the player */ }
    }
    if (running && myToken === token && stepIndex >= steps.length) finish(myToken);
    return running;
  }
  function setSpeed(s) {
    if (Number.isFinite(s) && s > 0) speed = s; // accumulator & lastTime untouched: no restart
    return speed;
  }
  function isRunning() { return running; }

  // clearBoard() (or load()) during replay cancels it.
  if (studio && typeof studio.subscribe === 'function') {
    studio.subscribe((e) => { if (e.type === 'clear' || e.type === 'load') cancel(); });
  }

  return { start, setSpeed, cancel, isRunning, tick };
}
