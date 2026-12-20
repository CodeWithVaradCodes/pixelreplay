import assert from 'node:assert';
import { createStudio, createReplayPlayer, REPLAY_STEP_MS } from './core.js';

const RED = '#ff0000', GREEN = '#00ff00', BLUE = '#0000ff', BLACK = '#111111';
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
function countingStorage() {
  const m = new Map(); let writes = 0;
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { writes++; m.set(k, String(v)); },
    get writes() { return writes; },
    resetWrites() { writes = 0; },
  };
}
function stroke(studio, pairs) {
  studio.beginStroke();
  for (const [i, c] of pairs) studio.paintCell(i, c);
  return studio.endStroke();
}
const emptyGrid = () => new Array(256).fill(null);

test('1. drag with revisit = one entry, 5 cells, cell 11 keeps first from + final to', () => {
  const s = createStudio();
  s.beginStroke();
  s.paintCell(10, RED); s.paintCell(11, RED); s.paintCell(12, RED);
  s.paintCell(11, GREEN); // revisit in another colour
  s.paintCell(13, RED); s.paintCell(14, RED);
  assert.equal(s.endStroke(), true);
  const h = s.getHistory();
  assert.equal(h.length, 1);
  assert.equal(h[0].cells.length, 5);
  assert.deepEqual(h[0].cells.find((c) => c[0] === 11), [11, null, GREEN]);
  assert.deepEqual(h[0].cells.map((c) => c[0]), [10, 11, 12, 13, 14]);
});

test('2. undo restores all 5 to null in one step; redo restores them', () => {
  const s = createStudio();
  stroke(s, [[10, RED], [11, GREEN], [12, RED], [13, RED], [14, RED]]);
  assert.equal(s.undo(), true);
  assert.deepEqual(s.getGrid(), emptyGrid());
  assert.equal(s.redo(), true);
  const g = s.getGrid();
  assert.equal(g[10], RED); assert.equal(g[11], GREEN); assert.equal(g[12], RED);
  assert.equal(g[13], RED); assert.equal(g[14], RED);
});

test('3. undo then a new stroke empties the redo stack', () => {
  const s = createStudio();
  stroke(s, [[0, RED]]);
  assert.equal(s.undo(), true);
  stroke(s, [[1, BLUE]]);
  assert.equal(JSON.parse(s.serialize()).redo.length, 0);
  assert.equal(s.redo(), false);
  assert.equal(s.getGrid()[1], BLUE);
  assert.equal(s.getGrid()[0], null);
});

test('4. A->B->A in one stroke pushes nothing', () => {
  const s = createStudio();
  s.beginStroke();
  s.paintCell(5, RED); s.paintCell(5, BLUE); s.paintCell(5, null);
  assert.equal(s.endStroke(), false);
  assert.equal(s.getHistory().length, 0);
  assert.deepEqual(s.getGrid(), emptyGrid());
  // and painting the current colour is a no-op stroke too
  s.beginStroke(); assert.equal(s.paintCell(5, null), false);
  assert.equal(s.endStroke(), false);
  assert.equal(s.getHistory().length, 0);
});

test('5. replay: stroke order, setSpeed mid-run, cancel, clearBoard cancels, studio untouched, no persist', () => {
  // (a) order + mid-run speed-up + completion; studio grid never mutated by replay
  const storage = countingStorage();
  const s = createStudio({ storage });
  stroke(s, [[0, RED], [1, RED]]);
  stroke(s, [[2, BLUE]]);
  const before = s.getGrid();
  let t = 0;
  const frames = [];
  let done = 0;
  const p = createReplayPlayer({
    studio: s, now: () => t,
    onFrame: (g, meta) => frames.push({ g, meta }),
    onDone: () => { done++; },
  });
  storage.resetWrites();
  assert.equal(p.start(1), true);
  assert.equal(p.isRunning(), true);
  t += REPLAY_STEP_MS; p.tick();
  assert.equal(frames.length, 1);
  assert.equal(p.setSpeed(4), 4);
  t += REPLAY_STEP_MS / 4; p.tick(); // 12.5ms * 4 = one step-worth... plus remainder handling below
  // advance generously at 4x to finish the remaining step(s)
  t += REPLAY_STEP_MS; p.tick();
  t += REPLAY_STEP_MS; p.tick();
  assert.equal(p.isRunning(), false);
  assert.equal(done, 1);
  assert.deepEqual(frames.map((f) => f.meta.idx), [0, 1, 2]); // stroke order
  assert.deepEqual(frames[frames.length - 1].g, before); // shadow rebuilds final board
  assert.deepEqual(s.getGrid(), before); // replay never mutated the studio

  // speed proof: same workload finishes in less fake time at 4x than at 1x
  const s2 = createStudio();
  stroke(s2, [[0, RED], [1, RED], [2, RED], [3, RED]]);
  const runToDone = (speed) => {
    let tt = 0, d = 0;
    const pl = createReplayPlayer({ studio: s2, now: () => tt, onFrame: () => {}, onDone: () => { d++; } });
    pl.start(speed);
    for (let i = 0; i < 200 && pl.isRunning(); i++) { tt += REPLAY_STEP_MS; pl.tick(); }
    pl.cancel();
    return { tt, d };
  };
  const slow = runToDone(1), fast = runToDone(4);
  assert.equal(slow.d, 1); assert.equal(fast.d, 1);
  assert.ok(fast.tt < slow.tt, `4x (${fast.tt}) should finish sooner than 1x (${slow.tt})`);

  // (b) cancel mid-run: no further frames, onDone not called
  let t3 = 0; const frames3 = []; let done3 = 0;
  const p3 = createReplayPlayer({ studio: s2, now: () => t3, onFrame: () => frames3.push(1), onDone: () => { done3++; } });
  p3.start(1); t3 += REPLAY_STEP_MS; p3.tick();
  const n3 = frames3.length;
  p3.cancel();
  t3 += 10000; p3.tick();
  assert.equal(frames3.length, n3);
  assert.equal(done3, 0);
  assert.equal(p3.isRunning(), false);

  // (c) setSpeed mid-run finishes sooner than staying at 1x (direct comparison)
  let t4 = 0; const frames4 = [];
  const p4 = createReplayPlayer({ studio: s2, now: () => t4, onFrame: () => frames4.push(1), onDone: () => {} });
  p4.start(1); t4 += REPLAY_STEP_MS; p4.tick(); // 1 of 4 steps
  p4.setSpeed(4);
  t4 += REPLAY_STEP_MS; p4.tick(); // +4 steps worth -> finished
  assert.equal(p4.isRunning(), false);
  assert.equal(frames4.length, 4);

  // (d) clearBoard during replay cancels it; replay leaves studio grid alone afterwards
  let t5 = 0; const frames5 = [];
  const s5 = createStudio();
  stroke(s5, [[0, RED], [1, RED], [2, RED]]);
  const p5 = createReplayPlayer({ studio: s5, now: () => t5, onFrame: () => frames5.push(1), onDone: () => { assert.fail('onDone after clear'); } });
  p5.start(1); t5 += REPLAY_STEP_MS; p5.tick();
  assert.ok(frames5.length >= 1);
  s5.clearBoard();
  assert.equal(p5.isRunning(), false);
  const afterClear = s5.getGrid();
  const n5 = frames5.length;
  t5 += 10000; p5.tick();
  assert.equal(frames5.length, n5); // no stale frames
  assert.deepEqual(s5.getGrid(), afterClear); // untouched by replay
  assert.deepEqual(afterClear, emptyGrid());

  // (e) replay never persisted
  assert.equal(storage.writes, 0);
});

test('8. replay of stroke -> clear -> stroke replays every action in order, with a clear frame', () => {
  const s = createStudio();
  stroke(s, [[0, RED]]);
  assert.equal(s.clearBoard(), true);
  stroke(s, [[5, BLUE]]);
  const before = s.getGrid();
  const frames = [];
  let t = 0;
  const p = createReplayPlayer({
    studio: s, now: () => t,
    onFrame: (g, meta) => frames.push({ g, meta }),
    onDone: () => {},
  });
  assert.equal(p.start(1), true);
  for (let i = 0; p.isRunning() && i < 50; i++) { t += REPLAY_STEP_MS; p.tick(); }
  assert.equal(frames.length, 3); // cell 0, clear, cell 5
  assert.deepEqual(frames.map((f) => f.meta.idx), [0, null, 5]); // clear frame has idx null
  assert.ok(frames.every((f) => f.meta.total === 3));
  assert.deepEqual(frames[1].g, emptyGrid()); // clear frame: shadow is blank
  assert.deepEqual(frames[2].g, before); // final shadow grid equals the real grid
  assert.deepEqual(s.getGrid(), before); // replay never mutated the studio
  assert.equal(p.isRunning(), false);
});

test('9. clear on an already-empty board during replay stops the player, no further frames', () => {
  const s = createStudio();
  stroke(s, [[0, RED]]);
  stroke(s, [[0, null]]);
  assert.deepEqual(s.getGrid(), emptyGrid());
  let t = 0; const frames = []; let done = 0;
  const p = createReplayPlayer({
    studio: s, now: () => t,
    onFrame: () => frames.push(1),
    onDone: () => { done++; },
  });
  assert.equal(p.start(1), true);
  t += REPLAY_STEP_MS; p.tick();
  const n = frames.length;
  const ret = s.clearBoard(); // board is already empty: returns false
  assert.equal(ret, false);
  assert.equal(p.isRunning(), false); // but the running replay is cancelled
  t += 10000; p.tick();
  assert.equal(frames.length, n); // no further frames
  assert.equal(done, 0);
});

test('10. load() rejects an empty persisted stroke entry', () => {
  const s = createStudio();
  assert.doesNotThrow(() => s.load(JSON.stringify({ v: 1, undo: [{ cells: [] }], redo: [] })));
  assert.deepEqual(s.getGrid(), emptyGrid());
  assert.equal(s.getHistory().length, 0);
});

test('11. load() rejects duplicate cell indexes within one stroke', () => {
  const s = createStudio();
  const json = JSON.stringify({ v: 1, undo: [{ cells: [[0, null, RED], [0, null, BLUE]] }], redo: [] });
  assert.doesNotThrow(() => s.load(json));
  assert.deepEqual(s.getGrid(), emptyGrid());
  assert.equal(s.getHistory().length, 0);
});

test('12. load() survives circular / non-JSON objects', () => {
  const s = createStudio();
  const cyc = {}; cyc.self = cyc;
  assert.doesNotThrow(() => s.load(cyc));
  assert.deepEqual(s.getGrid(), emptyGrid());
  const e = { cells: [[0, null, null]] };
  e.circ = {}; e.circ.self = e.circ; // entry carries a circular reference
  const circ = { v: 1, undo: [e], redo: [] };
  assert.doesNotThrow(() => s.load(circ));
  assert.deepEqual(s.getGrid(), emptyGrid());
});

test('6. floodFill against a vertical wall fills exactly 128 cells as one undo step', () => {
  const s = createStudio();
  const wall = [];
  for (let y = 0; y < 16; y++) wall.push([y * 16 + 8, BLACK]); // column x=8
  stroke(s, wall);
  const histBefore = s.getHistory().length;
  assert.equal(s.floodFill(0, RED), true); // left region: 8 cols x 16 rows
  const h = s.getHistory();
  assert.equal(h.length, histBefore + 1);
  assert.equal(h[h.length - 1].cells.length, 128);
  const g = s.getGrid();
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const i = y * 16 + x;
      if (x < 8) assert.equal(g[i], RED, `cell ${i}`);
      else if (x === 8) assert.equal(g[i], BLACK, `wall ${i}`);
      else assert.equal(g[i], null, `right ${i}`);
    }
  }
  assert.equal(s.undo(), true); // single step reverts the whole fill
  const g2 = s.getGrid();
  assert.equal(g2[0], null); assert.equal(g2[8], BLACK);
  assert.equal(s.getHistory().length, histBefore);
  assert.equal(s.floodFill(0, null), false); // already null region: no-op, no entry
});

test('7. load() of corrupted JSON returns an empty studio and does not throw', () => {
  const s = createStudio();
  stroke(s, [[3, RED]]);
  let ret;
  assert.doesNotThrow(() => { ret = s.load('not json{'); });
  assert.equal(ret, s);
  assert.deepEqual(s.getGrid(), emptyGrid());
  assert.equal(s.getHistory().length, 0);
  // shape / colour validation failures also reset to empty
  assert.doesNotThrow(() => s.load(JSON.stringify({ v: 1, undo: [{ cells: [[0, null, 'red']] }], redo: [] })));
  assert.deepEqual(s.getGrid(), emptyGrid());
  assert.doesNotThrow(() => s.load(JSON.stringify({ v: 1, undo: [{ type: 'clear', before: [null] }], redo: [] })));
  assert.deepEqual(s.getGrid(), emptyGrid());
  assert.doesNotThrow(() => s.load(null));
  assert.doesNotThrow(() => s.load(undefined));
  // valid round-trip: serialize -> load into a fresh studio restores grid + undo
  const a = createStudio();
  stroke(a, [[10, RED], [11, GREEN]]);
  a.clearBoard();
  stroke(a, [[20, BLUE]]);
  const b = createStudio();
  b.load(a.serialize());
  assert.deepEqual(b.getGrid(), a.getGrid());
  assert.equal(b.getHistory().length, 3); // stroke, clear, stroke
  assert.equal(b.undo(), true);
  assert.deepEqual(b.getGrid(), emptyGrid());
  assert.equal(b.undo(), true); // undo the clear restores pre-clear board
  assert.equal(b.getGrid()[10], RED);
  // invalid storage content at construction also yields an empty studio
  const bad = createStudio({ storage: { getItem: () => '{broken', setItem: () => {} } });
  assert.deepEqual(bad.getGrid(), emptyGrid());
});

let failures = 0;
for (const { name, fn } of tests) {
  try { fn(); console.log(`PASS ${name}`); }
  catch (e) { failures++; console.log(`FAIL ${name}\n  ${e && e.message ? e.message.split('\n').join('\n  ') : e}`); }
}
console.log(failures === 0 ? `\nAll ${tests.length} tests passed` : `\n${failures}/${tests.length} tests FAILED`);
process.exitCode = failures === 0 ? 0 : 1;
