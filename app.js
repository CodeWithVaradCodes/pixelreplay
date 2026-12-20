// UI wiring only: all state/history logic lives in core.js createStudio().
import { createStudio, createReplayPlayer } from './core.js';

const SIZE = 16;
const CELLS = SIZE * SIZE;

// localStorage adapter — every access guarded so a full/blocked store can never throw.
// `storageHealthy` tracks the last persist attempt so status feedback stays truthful.
let storageHealthy = true;
const storage = {
  getItem(key) {
    try { const v = window.localStorage.getItem(key); storageHealthy = true; return v; }
    catch { storageHealthy = false; return null; }
  },
  setItem(key, value) {
    try { window.localStorage.setItem(key, value); storageHealthy = true; }
    catch { storageHealthy = false; /* keep painting in-memory, but say so in the status line */ }
  },
};
function storageWarning() {
  return storageHealthy ? null
    : '⚠ Browser storage unavailable/full — kept in memory only, will not survive refresh';
}

const studio = createStudio({ size: SIZE, storage, now: () => Date.now() });

const $ = (id) => document.getElementById(id);
const gridEl = $('grid');
const statusEl = $('status');
const historyCountEl = $('historyCount');
const undoBtn = $('undoBtn');
const redoBtn = $('redoBtn');
const replayBtn = $('replayBtn');
const stopReplayBtn = $('stopReplayBtn');
const replayProgress = $('replayProgress');
const replayBar = $('replayBar');
const replayCount = $('replayCount');
const speedSelect = $('speedSelect');
const toolButtons = [...document.querySelectorAll('[data-tool]')];
const editControls = [
  ...document.querySelectorAll('.swatch'), $('colorPicker'),
  ...toolButtons, undoBtn, redoBtn, $('exportBtn'),
];

let tool = 'paint'; // 'paint' | 'eraser' | 'bucket'
let currentColor = '#ff4757';

function setStatus(msg) { statusEl.textContent = msg; }

// --- Build the 256 cells once (delegation means they need no listeners) ---
const cellEls = new Array(CELLS);
for (let i = 0; i < CELLS; i++) {
  const cell = document.createElement('div');
  cell.className = 'cell';
  cell.dataset.i = String(i);
  cell.setAttribute('role', 'gridcell');
  cell.setAttribute('aria-label', `Cell ${i}`);
  gridEl.appendChild(cell);
  cellEls[i] = cell;
}

function renderCell(idx, color) {
  cellEls[idx].style.backgroundColor = color || '';
}
function renderAll(gridArray) {
  const g = gridArray || studio.getGrid();
  for (let i = 0; i < CELLS; i++) renderCell(i, g[i]);
}
function refreshHistoryUI() {
  let redoLen = 0;
  try { redoLen = JSON.parse(studio.serialize()).redo.length; } catch { redoLen = 0; }
  const hist = studio.getHistory();
  undoBtn.disabled = hist.length === 0 || player.isRunning();
  redoBtn.disabled = redoLen === 0 || player.isRunning();
  historyCountEl.textContent = String(hist.length);
}
function afterEdit(msg) {
  refreshHistoryUI();
  setStatus(storageWarning() || msg || '');
}

// --- Tools / colour ---
function setTool(next) {
  tool = next;
  for (const b of toolButtons) {
    const active = b.dataset.tool === next;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  }
}
for (const b of toolButtons) b.addEventListener('click', () => setTool(b.dataset.tool));

function setColor(hex) {
  currentColor = hex;
  $('colorPicker').value = hex;
  $('currentColor').textContent = hex;
  for (const s of document.querySelectorAll('.swatch')) {
    s.classList.toggle('is-active', s.dataset.color.toLowerCase() === hex.toLowerCase());
  }
}
for (const s of document.querySelectorAll('.swatch')) {
  s.addEventListener('click', () => { setColor(s.dataset.color); setTool('paint'); });
}
$('colorPicker').addEventListener('input', (e) => {
  currentColor = e.target.value;
  $('currentColor').textContent = currentColor;
  setTool('paint');
});

// --- Pointer painting: ONE delegated listener set on the grid container ---
let dragging = false;
let activePointerId = null; // only events from the pointer that started the drag are honoured
let dragRect = null; // cached on pointerdown; pointer capture makes e.target always the grid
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
// Bresenham line between two cells so fast drags leave no gaps.
function paintLine(from, to, color) {
  let x0 = from % SIZE, y0 = Math.floor(from / SIZE);
  const x1 = to % SIZE, y1 = Math.floor(to / SIZE);
  const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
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
  if (activePointerId !== null && e.pointerId !== activePointerId) return; // ignore other pointers/touches
  const idx = cellFromEvent(e);
  if (idx < 0) { lastCell = -1; return; } // left the grid: forget previous cell so re-entry doesn't draw a line across the gap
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
  studio.endStroke(); // ONE undo entry for the whole drag
  removeWindowListeners();
  lastCell = -1;
  dragRect = null;
  afterEdit('Stroke saved · auto-saved');
}

gridEl.addEventListener('pointerdown', (e) => {
  if (player.isRunning()) return; // editing disabled during replay
  if (dragging) return; // a second pointer must not hijack or restart the stroke
  if (e.button !== undefined && e.button !== 0) return;
  dragRect = gridEl.getBoundingClientRect(); // cache first: cellFromEvent needs it, capture keeps target = grid afterwards
  const idx = cellFromEvent(e);
  if (idx < 0) { dragRect = null; return; }
  e.preventDefault();
  try { gridEl.setPointerCapture(e.pointerId); } catch { /* older browsers: window listeners still catch moves */ }
  activeColor = activePaint();

  if (tool === 'bucket') {
    if (studio.floodFill(idx, activeColor)) { renderAll(); afterEdit('Bucket fill is one undo step'); }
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

// --- Undo / Redo ---
function doUndo() {
  if (player.isRunning()) return;
  if (studio.undo()) { renderAll(); afterEdit('Undone'); }
}
function doRedo() {
  if (player.isRunning()) return;
  if (studio.redo()) { renderAll(); afterEdit('Redone'); }
}
undoBtn.addEventListener('click', doUndo);
redoBtn.addEventListener('click', doRedo);
window.addEventListener('keydown', (e) => {
  if (player.isRunning()) return; // shortcuts ignored during replay
  const mod = e.ctrlKey || e.metaKey;
  if (!mod) return;
  const key = e.key.toLowerCase();
  if (key === 'z' && e.shiftKey) { e.preventDefault(); doRedo(); }
  else if (key === 'z') { e.preventDefault(); doUndo(); }
  else if (key === 'y') { e.preventDefault(); doRedo(); }
});

// --- Replay ---
function setReplayUI(on) {
  for (const c of editControls) c.disabled = on;
  gridEl.classList.toggle('replaying', on);
  replayBtn.hidden = on;
  stopReplayBtn.hidden = !on;
  replayProgress.hidden = !on;
  if (!on) { for (const c of editControls) c.disabled = false; renderAll(); refreshHistoryUI(); }
}
const player = createReplayPlayer({
  studio,
  now: () => Date.now(),
  onFrame: (shadow, meta) => {
    renderAll(shadow); // shadow grid only — studio state is never mutated by replay
    if (meta) {
      replayBar.max = meta.total;
      replayBar.value = meta.index + 1;
      replayCount.textContent = `${meta.index + 1} / ${meta.total}`;
    }
  },
  onDone: () => { setReplayUI(false); setStatus('Replay finished'); },
});

function currentSpeed() {
  const v = Number(speedSelect.value);
  return Number.isFinite(v) && v > 0 ? v : 1;
}
function syncSpeedButtons() {
  for (const b of document.querySelectorAll('.speed-btn')) {
    b.classList.toggle('is-active', b.dataset.speed === speedSelect.value);
  }
}
speedSelect.addEventListener('change', () => { player.setSpeed(currentSpeed()); syncSpeedButtons(); });
for (const b of document.querySelectorAll('.speed-btn')) {
  b.addEventListener('click', () => {
    speedSelect.value = b.dataset.speed;
    player.setSpeed(currentSpeed()); // mid-run: accumulator keeps running, no restart
    syncSpeedButtons();
  });
}
replayBtn.addEventListener('click', () => {
  if (player.isRunning()) return;
  setReplayUI(true);
  replayBar.value = 0;
  replayCount.textContent = '0 / 0';
  setStatus('Replaying…');
  if (!player.start(currentSpeed())) { setReplayUI(false); setStatus('Nothing to replay yet — paint something first'); }
});
stopReplayBtn.addEventListener('click', () => {
  player.cancel();
  setReplayUI(false);
  setStatus('Replay stopped');
});

// --- Clear & export ---
$('clearBtn').addEventListener('click', () => {
  const wasReplaying = player.isRunning();
  studio.clearBoard(); // undoable; core also cancels any running replay
  if (wasReplaying) setReplayUI(false);
  renderAll();
  afterEdit('Board cleared (Ctrl+Z to undo)');
});

$('exportBtn').addEventListener('click', () => {
  const small = document.createElement('canvas');
  small.width = SIZE; small.height = SIZE;
  const sctx = small.getContext('2d');
  const g = studio.getGrid();
  for (let i = 0; i < CELLS; i++) {
    if (g[i]) { sctx.fillStyle = g[i]; sctx.fillRect(i % SIZE, Math.floor(i / SIZE), 1, 1); }
  }
  const big = document.createElement('canvas');
  big.width = SIZE * 16; big.height = SIZE * 16;
  const bctx = big.getContext('2d');
  bctx.imageSmoothingEnabled = false;
  bctx.drawImage(small, 0, 0, big.width, big.height);
  const a = document.createElement('a');
  a.href = big.toDataURL('image/png');
  a.download = 'pixelreplay-16x16.png';
  a.click();
  setStatus('PNG exported (256×256, nearest-neighbour)');
});

// Init
setColor(currentColor);
renderAll();
refreshHistoryUI();
setStatus(storageWarning() || (studio.getHistory().length ? 'Restored your saved artwork' : 'Ready'));
