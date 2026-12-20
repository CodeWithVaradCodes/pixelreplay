import { createStudio, createReplayPlayer } from './core.js';

const SIZE = 16;
const CELLS = SIZE * SIZE;

// Storage adapter: every access guarded; status remains truthful on failure.
let storageOk = true;
const storage = {
  getItem(key) {
    try { return window.localStorage.getItem(key); } catch { storageOk = false; return null; }
  },
  setItem(key, value) {
    try { window.localStorage.setItem(key, value); storageOk = true; }
    catch { storageOk = false; /* keep painting in-memory */ }
  },
};

const studio = createStudio({ size: SIZE, storage, now: () => Date.now() });
const $ = (id) => document.getElementById(id);

const gridEl = $('grid');
const canvasCard = $('canvasCard');
const replayOverlay = $('replayOverlay');
const statusPill = $('statusPill');
const statusText = $('statusText');
const statusEl = $('status'); // preserved compatibility id
const historyCountEl = $('historyCount');
const historyLabelEl = document.querySelector('.panel-meta .panel-meta-label');
const strokeCountChip = $('strokeCountChip');
const undoBtn = $('undoBtn');
const redoBtn = $('redoBtn');
const replayBtn = $('replayBtn');
const stopReplayBtn = $('stopReplayBtn');
const progressFill = $('progressFill');
const progressLabel = $('progressLabel');
const replayCountEl = $('replayCount');
const replayBar = $('replayBar'); // preserved
const toolMeta = $('toolMeta');
const currentColorLabel = $('currentColorLabel');
const activeColorHex = $('activeColorHex');
const activeColorDot = $('activeColorDot');
const pickerSwatch = $('pickerSwatch');
const colorPicker = $('colorPicker');
const saveHint = $('saveHint');
const speedSelect = $('speedSelect'); // preserved

const toolButtons = [...document.querySelectorAll('[data-tool]')];
const swatches = [...document.querySelectorAll('.swatch')];
const speedButtons = [...document.querySelectorAll('[data-speed]')];

// Clear stays enabled during replay (core cancels replay on clear; UI handler restores state).
const replayLockControls = [
  ...swatches,
  colorPicker,
  ...toolButtons,
  undoBtn,
  redoBtn,
  $('exportBtn'),
];

let tool = 'paint'; // 'paint' | 'eraser' | 'bucket'
let currentColor = '#FF5A5A';
let replaySpeed = 1;
let lastReplayTotal = 0;

function setStatus(msg, mode) {
  if (statusText) statusText.textContent = msg;
  if (statusEl) statusEl.textContent = msg;
  if (statusPill) {
    statusPill.classList.toggle('is-active', mode === 'active');
    statusPill.classList.toggle('is-replay', mode === 'replay');
    statusPill.classList.toggle('is-warn', mode === 'warn');
  }
}

function updateSaveHint() {
  if (!saveHint) return;
  if (!storageOk) {
    saveHint.textContent = 'Auto-save unavailable (storage blocked) — changes may be lost';
    saveHint.classList.add('is-warn');
  } else {
    saveHint.textContent = 'Auto-saved locally';
    saveHint.classList.remove('is-warn');
  }
}

function normalizeHex(hex) {
  if (typeof hex !== 'string') return '#FF5A5A';
  const v = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(v)) return v.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(v)) return ('#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3]).toUpperCase();
  return '#FF5A5A';
}

// Build 256 DOM cells once (plain <div data-i>, no per-cell listeners).
const cellEls = new Array(CELLS);
const frag = document.createDocumentFragment();
for (let i = 0; i < CELLS; i++) {
  const cell = document.createElement('div');
  cell.className = 'cell';
  cell.dataset.i = String(i);
  cell.setAttribute('role', 'gridcell');
  cell.setAttribute('aria-label', `Pixel ${Math.floor(i / SIZE) + 1}, ${(i % SIZE) + 1}`);
  frag.appendChild(cell);
  cellEls[i] = cell;
}
gridEl.appendChild(frag);

function renderCell(idx, color) {
  const el = cellEls[idx];
  if (el) el.style.backgroundColor = color || '';
}
function renderAll(gridArray) {
  const g = gridArray || studio.getGrid();
  for (let i = 0; i < CELLS; i++) renderCell(i, g[i]);
}

function getHistoryInfo() {
  let redoLen = 0;
  try { redoLen = JSON.parse(studio.serialize()).redo.length; } catch { redoLen = 0; }
  const hist = studio.getHistory();
  let strokes = 0;
  for (const e of hist) { if (e && e.type !== 'clear') strokes++; }
  return { histLen: hist.length, redoLen, strokes };
}

function refreshHistoryUI() {
  const { histLen, redoLen, strokes } = getHistoryInfo();
  const running = player.isRunning();
  historyCountEl.textContent = String(histLen);
  if (historyLabelEl) historyLabelEl.textContent = histLen === 1 ? 'action' : 'actions';
  strokeCountChip.textContent = `${strokes} ${strokes === 1 ? 'stroke' : 'strokes'}`;
  undoBtn.disabled = running || histLen === 0;
  redoBtn.disabled = running || redoLen === 0;
  replayBtn.disabled = running || histLen === 0; // disabled when no recorded actions
  stopReplayBtn.disabled = !running;             // disabled until replay begins
  stopReplayBtn.setAttribute('aria-disabled', String(!running));
}

function setColor(hex, opts = {}) {
  currentColor = normalizeHex(hex);
  colorPicker.value = currentColor;
  currentColorLabel.textContent = currentColor;
  activeColorHex.textContent = currentColor;
  $('currentColor').textContent = currentColor;
  activeColorDot.style.setProperty('--active-color', currentColor);
  pickerSwatch.style.setProperty('--picker-color', currentColor);
  for (const s of swatches) {
    const match = normalizeHex(s.dataset.color) === currentColor;
    s.classList.toggle('is-active', match);
    s.setAttribute('aria-pressed', String(match));
  }
  if (opts.switchTool) setTool('paint');
}

function setTool(next) {
  tool = next;
  const labels = { paint: 'Brush', eraser: 'Eraser', bucket: 'Bucket' };
  toolMeta.textContent = labels[next] || 'Brush';
  for (const b of toolButtons) {
    const active = b.dataset.tool === next;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  gridEl.classList.toggle('is-eraser', next === 'eraser');
  gridEl.classList.toggle('is-bucket', next === 'bucket');
}

for (const b of toolButtons) {
  b.addEventListener('click', () => { if (!player.isRunning()) setTool(b.dataset.tool); });
}
for (const s of swatches) {
  s.addEventListener('click', () => { if (!player.isRunning()) setColor(s.dataset.color, { switchTool: true }); });
}
colorPicker.addEventListener('input', (e) => {
  if (player.isRunning()) return;
  setColor(e.target.value, { switchTool: true });
});

// Pointer painting (delegated on grid).
let dragging = false;
let activePointerId = null; // only the pointer that started the drag is honoured
let dragRect = null;
let lastCell = -1;
let activeColor = null;

function activePaint() { return tool === 'eraser' ? null : currentColor; }
function cellFromEvent(e) {
  if (!dragRect) return -1;
  const col = Math.floor(((e.clientX - dragRect.left) / dragRect.width) * SIZE);
  const row = Math.floor(((e.clientY - dragRect.top) / dragRect.height) * SIZE);
  if (col < 0 || col >= SIZE || row < 0 || row >= SIZE) return -1;
  return row * SIZE + col;
}
function paintLine(from, to, color) {
  let x0 = from % SIZE;
  let y0 = Math.floor(from / SIZE);
  const x1 = to % SIZE;
  const y1 = Math.floor(to / SIZE);
  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    const idx = y0 * SIZE + x0;
    if (studio.paintCell(idx, color)) renderCell(idx, color);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}
function onPointerMove(e) {
  if (!dragging) return;
  if (activePointerId !== null && e.pointerId !== activePointerId) return; // ignore other pointers
  const idx = cellFromEvent(e);
  if (idx < 0) { lastCell = -1; return; } // left the grid: reset so re-entry doesn't draw a gap line
  if (lastCell >= 0 && idx !== lastCell) paintLine(lastCell, idx, activeColor);
  else if (idx !== lastCell) {
    if (studio.paintCell(idx, activeColor)) renderCell(idx, activeColor);
  }
  lastCell = idx;
}
function removeWindowListeners() {
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerup', finishDrag);
  window.removeEventListener('pointercancel', finishDrag);
  window.removeEventListener('blur', finishDrag);
}
function finishDrag(e) {
  if (!dragging) return;
  if (e && e.pointerId !== undefined && activePointerId !== null && e.pointerId !== activePointerId) return;
  dragging = false;
  activePointerId = null;
  studio.endStroke();
  removeWindowListeners();
  lastCell = -1;
  dragRect = null;
  refreshHistoryUI();
  updateSaveHint();
  if (storageOk) setStatus('Saved', 'active');
  else setStatus('Storage unavailable — changes not saved', 'warn');
}

gridEl.addEventListener('pointerdown', (e) => {
  if (player.isRunning()) return;
  if (dragging) return; // a second pointer must not hijack the active stroke
  if (e.button !== undefined && e.button !== 0) return;
  dragRect = gridEl.getBoundingClientRect();
  const idx = cellFromEvent(e);
  if (idx < 0) { dragRect = null; return; }
  e.preventDefault();
  try { gridEl.setPointerCapture(e.pointerId); } catch { /* noop */ }
  activeColor = activePaint();

  if (tool === 'bucket') {
    if (studio.floodFill(idx, activeColor)) {
      renderAll();
      refreshHistoryUI();
      updateSaveHint();
      setStatus(storageOk ? 'Bucket fill applied' : 'Bucket fill applied (not saved)', storageOk ? 'active' : 'warn');
    }
    dragRect = null;
    return;
  }
  dragging = true;
  activePointerId = e.pointerId !== undefined ? e.pointerId : null;
  studio.beginStroke();
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);
  window.addEventListener('blur', finishDrag);
  onPointerMove(e);
});
gridEl.addEventListener('lostpointercapture', finishDrag);
gridEl.addEventListener('contextmenu', (e) => e.preventDefault());

// Undo / Redo
function doUndo() {
  if (dragging) return;
  if (player.isRunning()) return;
  if (studio.undo()) { renderAll(); refreshHistoryUI(); updateSaveHint(); setStatus(storageOk ? 'Undone' : 'Undone (not saved)', storageOk ? 'active' : 'warn'); }
}
function doRedo() {
  if (dragging) return;
  if (player.isRunning()) return;
  if (studio.redo()) { renderAll(); refreshHistoryUI(); updateSaveHint(); setStatus(storageOk ? 'Redone' : 'Redone (not saved)', storageOk ? 'active' : 'warn'); }
}
undoBtn.addEventListener('click', doUndo);
redoBtn.addEventListener('click', doRedo);

window.addEventListener('keydown', (e) => {
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();

  if (mod) {
    if (key === 'z' || key === 'y') {
      e.preventDefault(); // prevent browser undo/redo even when we ignore mid-drag
      if (player.isRunning() || dragging) return; // ignored during replay or active drag
      if (key === 'z' && e.shiftKey) { doRedo(); return; }
      if (key === 'z') { doUndo(); return; }
      if (key === 'y') { doRedo(); return; }
    }
    if (player.isRunning()) return;
    return;
  }
  if (e.altKey || e.isComposing) return;
  if (player.isRunning()) return;
  if (key === 'b') { setTool('paint'); setStatus('Brush tool', storageOk ? 'active' : 'warn'); }
  else if (key === 'e') { setTool('eraser'); setStatus('Eraser tool', storageOk ? 'active' : 'warn'); }
  else if (key === 'g') { setTool('bucket'); setStatus('Bucket tool', storageOk ? 'active' : 'warn'); }
});
function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
function syncProgressUI(index, total, label) {
  const safeTotal = total > 0 ? total : 0;
  const done = safeTotal > 0 ? clamp(index + 1, 0, safeTotal) : 0;
  const pct = safeTotal > 0 ? (done / safeTotal) : 0;
  if (progressFill) {
    progressFill.style.transform = `scaleX(${pct})`;
    progressFill.classList.toggle('is-done', safeTotal > 0 && done >= safeTotal);
  }
  if (progressLabel && label) progressLabel.textContent = label;
  if (replayCountEl) replayCountEl.textContent = `${done} / ${safeTotal}`;
  if (replayBar) { replayBar.max = safeTotal || 100; replayBar.value = done; }
}

function setReplayUI(on) {
  for (const c of replayLockControls) c.disabled = on;
  gridEl.classList.toggle('is-replaying', on);
  canvasCard.classList.toggle('is-replaying', on);
  replayOverlay.classList.toggle('is-visible', on);
  // Speed stays usable mid-replay (both segmented buttons and preserved select).
  for (const b of speedButtons) b.disabled = false;
  speedSelect.disabled = false;

  if (on) {
    undoBtn.disabled = true;
    redoBtn.disabled = true;
    replayBtn.disabled = true;
    stopReplayBtn.disabled = false;
    stopReplayBtn.setAttribute('aria-disabled', 'false');
  } else {
    for (const c of replayLockControls) c.disabled = false;
    for (const b of speedButtons) b.disabled = false;
    speedSelect.disabled = false;
    renderAll();
    refreshHistoryUI();
    syncToolUI();
    syncColorUI();
  }
}

function syncColorUI() { setColor(currentColor); }
function syncToolUI() { setTool(tool); }
function syncSpeedUI() {
  for (const b of speedButtons) {
    const active = Number(b.dataset.speed) === replaySpeed;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  speedSelect.value = String(replaySpeed);
}
function setReplaySpeed(speed) {
  const n = Number(speed);
  replaySpeed = (n === 1 || n === 2 || n === 4) ? n : 1;
  syncSpeedUI();
  player.setSpeed(replaySpeed); // mid-run: accumulator keeps running, no restart
}

for (const b of speedButtons) {
  b.addEventListener('click', () => {
    setReplaySpeed(b.dataset.speed);
    if (player.isRunning()) setStatus(`Replaying at ${replaySpeed}×`, 'replay');
  });
}
speedSelect.addEventListener('change', () => {
  setReplaySpeed(speedSelect.value);
  if (player.isRunning()) setStatus(`Replaying at ${replaySpeed}×`, 'replay');
});

const player = createReplayPlayer({
  studio,
  now: () => Date.now(),
  onFrame: (shadow, meta) => {
    renderAll(shadow); // shadow grid only — studio state is never mutated
    if (meta) {
      lastReplayTotal = meta.total;
      syncProgressUI(meta.index, meta.total, 'Replaying…');
    }
  },
  onDone: () => {
    syncProgressUI(lastReplayTotal > 0 ? lastReplayTotal - 1 : -1, lastReplayTotal, 'Replay finished');
    setReplayUI(false);
    setStatus('Replay finished', 'active');
    refreshHistoryUI();
  },
});

function computeReplayTotal() {
  return studio.getHistory().reduce((total, entry) => {
    if (entry?.type === 'clear') return total + 1;
    return total + (Array.isArray(entry?.cells) ? entry.cells.length : 0);
  }, 0);
}

replayBtn.addEventListener('click', () => {
  if (player.isRunning() || dragging) return;
  if (getHistoryInfo().histLen === 0) {
    syncProgressUI(-1, 0, 'Nothing to replay yet');
    setStatus('Nothing to replay yet', 'active');
    refreshHistoryUI();
    return;
  }
  lastReplayTotal = computeReplayTotal();
  syncProgressUI(-1, lastReplayTotal, 'Preparing replay…');
  setReplayUI(true);
  setStatus(`Replaying at ${replaySpeed}×`, 'replay');
  const started = player.start(replaySpeed);
  if (!started) {
    setReplayUI(false);
    syncProgressUI(-1, 0, 'Nothing to replay yet');
    setStatus('Nothing to replay yet', 'active');
  }
});
stopReplayBtn.addEventListener('click', () => {
  if (!player.isRunning()) return;
  player.cancel();
  setReplayUI(false);
  syncProgressUI(-1, lastReplayTotal, 'Replay stopped');
  setStatus('Replay stopped', 'active');
  refreshHistoryUI();
});

// Clear / export
$('clearBtn').addEventListener('click', () => {
  if (player.isRunning()) {
    studio.clearBoard(); // core cancels replay (and clears any stale active stroke)
    setReplayUI(false);
    syncProgressUI(-1, 0, 'Replay stopped');
  } else {
    finishDrag('clear'); // finalize any in-progress drag before clearing
    studio.clearBoard();
  }
  renderAll();
  refreshHistoryUI();
  updateSaveHint();
  setStatus(storageOk ? 'Board cleared (undo available)' : 'Board cleared (storage unavailable)', storageOk ? 'active' : 'warn');
});

$('exportBtn').addEventListener('click', () => {
  if (player.isRunning()) return;
  const exportSize = SIZE;
  const scale = 16;
  const small = document.createElement('canvas');
  small.width = exportSize;
  small.height = exportSize;
  const sctx = small.getContext('2d');
  const g = studio.getGrid();
  for (let i = 0; i < CELLS; i++) {
    if (g[i]) {
      sctx.fillStyle = g[i];
      sctx.fillRect(i % exportSize, Math.floor(i / exportSize), 1, 1);
    }
  }
  const big = document.createElement('canvas');
  big.width = exportSize * scale;
  big.height = exportSize * scale;
  const bctx = big.getContext('2d');
  bctx.imageSmoothingEnabled = false;
  bctx.drawImage(small, 0, 0, big.width, big.height);
  const a = document.createElement('a');
  a.href = big.toDataURL('image/png');
  a.download = 'pixelreplay-16x16.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setStatus('PNG exported', 'active');
});

// Optional demo seed via ?demo=1 (for screenshots only)
function seedDemoArtwork() {
  const p = (r, c) => r * SIZE + c;
  const C = { outline: '#5B6474', red: '#FF5A5A', pink: '#FF7EB6', hi: '#F5F3EE', shadow: '#7C6CFF', leaf: '#7AE582', stem: '#4ECDC4' };
  const pixels = [
    [2,4,C.outline],[2,5,C.outline],[2,6,C.outline],[2,9,C.outline],[2,10,C.outline],[2,11,C.outline],
    [3,3,C.outline],[3,4,C.red],[3,5,C.red],[3,6,C.red],[3,7,C.outline],[3,8,C.outline],[3,9,C.red],[3,10,C.red],[3,11,C.red],[3,12,C.outline],
    [4,2,C.outline],[4,3,C.red],[4,4,C.pink],[4,5,C.hi],[4,6,C.red],[4,7,C.red],[4,8,C.red],[4,9,C.red],[4,10,C.red],[4,11,C.red],[4,12,C.red],[4,13,C.outline],
    [5,2,C.outline],[5,3,C.red],[5,4,C.pink],[5,5,C.red],[5,6,C.red],[5,7,C.red],[5,8,C.red],[5,9,C.red],[5,10,C.red],[5,11,C.red],[5,12,C.red],[5,13,C.outline],
    [6,2,C.outline],[6,3,C.red],[6,4,C.red],[6,5,C.red],[6,6,C.red],[6,7,C.red],[6,8,C.red],[6,9,C.red],[6,10,C.red],[6,11,C.red],[6,12,C.red],[6,13,C.outline],
    [7,3,C.outline],[7,4,C.red],[7,5,C.red],[7,6,C.red],[7,7,C.red],[7,8,C.red],[7,9,C.red],[7,10,C.red],[7,11,C.red],[7,12,C.outline],
    [8,4,C.outline],[8,5,C.red],[8,6,C.red],[8,7,C.red],[8,8,C.red],[8,9,C.red],[8,10,C.red],[8,11,C.outline],
    [9,5,C.outline],[9,6,C.red],[9,7,C.red],[9,8,C.red],[9,9,C.red],[9,10,C.outline],
    [10,6,C.outline],[10,7,C.red],[10,8,C.red],[10,9,C.outline],
    [11,7,C.outline],[11,8,C.outline],
    [1,2,C.leaf],[2,1,C.leaf],[12,12,C.stem],[13,13,C.stem],[4,14,C.shadow],[1,13,C.shadow]
  ];
  studio.beginStroke();
  for (const [r, c, color] of pixels) studio.paintCell(p(r, c), color);
  studio.endStroke();
}

// Init
setColor(currentColor);
setTool('paint');
setReplaySpeed(1);
renderAll();
refreshHistoryUI();
updateSaveHint();
syncProgressUI(-1, 0, getHistoryInfo().histLen ? 'Ready to replay' : 'Paint something, then replay it');

const hasHistory = getHistoryInfo().histLen > 0;
if (!storageOk) setStatus('Storage unavailable — changes not saved', 'warn');
else setStatus(hasHistory ? 'Restored your saved artwork' : 'Ready to draw', hasHistory ? 'active' : undefined);

if (new URLSearchParams(location.search).get('demo') === '1' && getHistoryInfo().histLen === 0) {
  seedDemoArtwork();
  renderAll();
  refreshHistoryUI();
  updateSaveHint();
  syncProgressUI(-1, 0, 'Ready to replay');
  setStatus(storageOk ? 'Demo artwork loaded' : 'Demo artwork loaded (not saved)', storageOk ? 'active' : 'warn');
}
