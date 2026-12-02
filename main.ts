import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const IN_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

interface Puzzle {
  w: number;
  h: number;
  rows: number[][];
  cols: number[][];
}

function readPuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [w, h] = lines[0]!.split(' ').map(Number) as [number, number];
  const clue = (s: string): number[] => (s.trim() === '0' ? [] : s.trim().split(' ').map(Number));
  return {
    w,
    h,
    rows: lines.slice(1, 1 + h).map(clue),
    cols: lines.slice(1 + h, 1 + h + w).map(clue),
  };
}

interface Auto {
  s: number;
  fill: Int32Array;
  empty: Int32Array;
  endA: number;
  endB: number;
}

const autoCache = new Map<number[], Auto>();
function autoOf(clue: number[]): Auto {
  let a = autoCache.get(clue);
  if (a) return a;
  const k = clue.length;
  const base: number[] = [0];
  for (let j = 0; j < k; j++) base.push(base[j]! + clue[j]! + 1);
  const s = base[k]! + 1;
  const fill = new Int32Array(s).fill(-1);
  const empty = new Int32Array(s).fill(-1);
  for (let j = 0; j <= k; j++) {
    const top = j < k ? clue[j]! : 0;
    for (let t = 0; t <= top; t++) {
      const id = base[j]! + t;
      if (t === 0) {
        empty[id] = id;
        if (j < k) fill[id] = id + 1;
      } else if (t < top) {
        fill[id] = id + 1;
      } else {
        empty[id] = base[j + 1]!;
      }
    }
  }
  a = { s, fill, empty, endA: base[k]!, endB: k > 0 ? base[k - 1]! + clue[k - 1]! : -1 };
  autoCache.set(clue, a);
  return a;
}

let F = new Uint8Array(0);
let B = new Uint8Array(0);
function reach(line: Int8Array, len: number, a: Auto): boolean {
  const S = a.s;
  const need = (len + 1) * S;
  if (F.length < need) {
    F = new Uint8Array(need + 1024);
    B = new Uint8Array(need + 1024);
  }
  F.fill(0, 0, need);
  B.fill(0, 0, need);
  F[0] = 1;
  for (let c = 0; c < len; c++) {
    const at = c * S;
    const to = (c + 1) * S;
    const v = line[c]!;
    for (let s = 0; s < S; s++) {
      if (!F[at + s]) continue;
      if (v !== EMPTY && a.fill[s]! >= 0) F[to + a.fill[s]!] = 1;
      if (v !== FILLED && a.empty[s]! >= 0) F[to + a.empty[s]!] = 1;
    }
  }
  if (!F[len * S + a.endA] && (a.endB < 0 || !F[len * S + a.endB])) return false;
  B[len * S + a.endA] = 1;
  if (a.endB >= 0) B[len * S + a.endB] = 1;
  for (let c = len - 1; c >= 0; c--) {
    const at = c * S;
    const to = (c + 1) * S;
    const v = line[c]!;
    for (let s = 0; s < S; s++) {
      if (!F[at + s]) continue;
      const f = a.fill[s]!;
      const e = a.empty[s]!;
      if ((v !== EMPTY && f >= 0 && B[to + f]) || (v !== FILLED && e >= 0 && B[to + e])) B[at + s] = 1;
    }
  }
  return true;
}

function analyze(line: Int8Array, len: number, clue: number[], out: Int8Array): boolean {
  const a = autoOf(clue);
  if (!reach(line, len, a)) return false;
  const S = a.s;
  for (let c = 0; c < len; c++) {
    const at = c * S;
    const to = (c + 1) * S;
    const v = line[c]!;
    let canFill = false;
    let canEmpty = false;
    for (let s = 0; s < S; s++) {
      if (!F[at + s] || !B[at + s]) continue;
      const f = a.fill[s]!;
      const e = a.empty[s]!;
      if (f >= 0 && B[to + f]) canFill = true;
      if (e >= 0 && B[to + e]) canEmpty = true;
      if (canFill && canEmpty) break;
    }
    if (v === FILLED) {
      if (!canFill) return false;
      out[c] = FILLED;
    } else if (v === EMPTY) {
      if (!canEmpty) return false;
      out[c] = EMPTY;
    } else if (canFill && canEmpty) {
      out[c] = UNKNOWN;
    } else if (canFill) {
      out[c] = FILLED;
    } else if (canEmpty) {
      out[c] = EMPTY;
    } else {
      return false;
    }
  }
  return true;
}

let work = 0;
let workCap = Infinity;
const pLine = new Int8Array(256);
const pOut = new Int8Array(256);
function propagate(p: Puzzle, grid: Int8Array, dRow: Uint8Array, dCol: Uint8Array): number {
  const { w, h } = p;
  const line = pLine;
  const out = pOut;
  for (;;) {
    let any = false;
    for (let y = 0; y < h; y++) {
      if (!dRow[y]) continue;
      dRow[y] = 0;
      any = true;
      for (let x = 0; x < w; x++) line[x] = grid[y * w + x]!;
      work++;
      if (!analyze(line, w, p.rows[y]!, out)) return 0;
      for (let x = 0; x < w; x++) {
        if (out[x] !== line[x]) {
          grid[y * w + x] = out[x]!;
          dCol[x] = 1;
        }
      }
    }
    for (let x = 0; x < w; x++) {
      if (!dCol[x]) continue;
      dCol[x] = 0;
      any = true;
      for (let y = 0; y < h; y++) line[y] = grid[y * w + x]!;
      work++;
      if (!analyze(line, h, p.cols[x]!, out)) return 0;
      for (let y = 0; y < h; y++) {
        if (out[y] !== line[y]) {
          grid[y * w + x] = out[y]!;
          dRow[y] = 1;
        }
      }
    }
    if (!any) break;
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 1;
  return 2;
}

function probeSolve(p: Puzzle, grid: Int8Array): number {
  const { w, h } = p;
  for (;;) {
    let changed = false;
    for (let cell = 0; cell < grid.length; cell++) {
      if (grid[cell] !== UNKNOWN) continue;
      if (work > workCap) return 1;
      const cy = (cell / w) | 0;
      const cx = cell % w;
      const ga = grid.slice();
      ga[cell] = FILLED;
      const dra = new Uint8Array(h);
      const dca = new Uint8Array(w);
      dra[cy] = 1;
      dca[cx] = 1;
      const sa = propagate(p, ga, dra, dca);
      if (sa === 2) {
        grid.set(ga);
        return 2;
      }
      if (sa === 0) {
        grid[cell] = EMPTY;
        const dr = new Uint8Array(h);
        const dc = new Uint8Array(w);
        dr[cy] = 1;
        dc[cx] = 1;
        const s = propagate(p, grid, dr, dc);
        if (s !== 1) return s;
        changed = true;
        continue;
      }
      const gb = grid.slice();
      gb[cell] = EMPTY;
      const drb = new Uint8Array(h);
      const dcb = new Uint8Array(w);
      drb[cy] = 1;
      dcb[cx] = 1;
      const sb = propagate(p, gb, drb, dcb);
      if (sb === 2) {
        grid.set(gb);
        return 2;
      }
      if (sb === 0) {
        grid[cell] = FILLED;
        const dr = new Uint8Array(h);
        const dc = new Uint8Array(w);
        dr[cy] = 1;
        dc[cx] = 1;
        const s = propagate(p, grid, dr, dc);
        if (s !== 1) return s;
        changed = true;
        continue;
      }
      let touched = false;
      const dr = new Uint8Array(h);
      const dc = new Uint8Array(w);
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] === UNKNOWN && ga[i] !== UNKNOWN && ga[i] === gb[i]) {
          grid[i] = ga[i]!;
          dr[(i / w) | 0] = 1;
          dc[i % w] = 1;
          touched = true;
        }
      }
      if (touched) {
        const s = propagate(p, grid, dr, dc);
        if (s !== 1) return s;
        changed = true;
      }
    }
    if (!changed) return 1;
  }
}

function dfsP(p: Puzzle, grid: Int8Array, dRow: Uint8Array, dCol: Uint8Array): boolean {
  let status = propagate(p, grid, dRow, dCol);
  if (status === 0) return false;
  if (status === 2) return true;
  if (work > workCap) return false;
  status = probeSolve(p, grid);
  if (status === 0) return false;
  if (status === 2) return true;
  if (work > workCap) return false;
  const { w, h } = p;
  let cell = -1;
  let best = Infinity;
  for (let y = 0; y < h; y++) {
    let n = 0;
    let first = -1;
    for (let x = 0; x < w; x++) {
      if (grid[y * w + x] === UNKNOWN) {
        n++;
        if (first < 0) first = y * w + x;
      }
    }
    if (n > 0 && n < best) {
      best = n;
      cell = first;
    }
  }
  for (let x = 0; x < w; x++) {
    let n = 0;
    let first = -1;
    for (let y = 0; y < h; y++) {
      if (grid[y * w + x] === UNKNOWN) {
        n++;
        if (first < 0) first = y * w + x;
      }
    }
    if (n > 0 && n < best) {
      best = n;
      cell = first;
    }
  }
  if (cell < 0) return false;
  const cy = (cell / w) | 0;
  const cx = cell % w;
  for (const v of [FILLED, EMPTY]) {
    const g2 = grid.slice();
    g2[cell] = v;
    const dr = new Uint8Array(h);
    const dc = new Uint8Array(w);
    dr[cy] = 1;
    dc[cx] = 1;
    if (dfsP(p, g2, dr, dc)) {
      grid.set(g2);
      return true;
    }
    if (work > workCap) return false;
  }
  return false;
}

const FC = new Float64Array(32768);
const BC = new Float64Array(32768);
function lineMarginals(line: Int8Array, len: number, clue: number[]): Float64Array | null {
  const a = autoOf(clue);
  const S = a.s;
  FC.fill(0, 0, (len + 1) * S);
  BC.fill(0, 0, (len + 1) * S);
  FC[0] = 1;
  for (let c = 0; c < len; c++) {
    const at = c * S;
    const to = (c + 1) * S;
    const v = line[c]!;
    for (let s = 0; s < S; s++) {
      const n = FC[at + s]!;
      if (n === 0) continue;
      if (v !== EMPTY && a.fill[s]! >= 0) FC[to + a.fill[s]!] += n;
      if (v !== FILLED && a.empty[s]! >= 0) FC[to + a.empty[s]!] += n;
    }
  }
  const total = FC[len * S + a.endA]! + (a.endB >= 0 ? FC[len * S + a.endB]! : 0);
  if (total === 0) return null;
  BC[len * S + a.endA] = 1;
  if (a.endB >= 0) BC[len * S + a.endB] = 1;
  for (let c = len - 1; c >= 0; c--) {
    const at = c * S;
    const to = (c + 1) * S;
    const v = line[c]!;
    for (let s = 0; s < S; s++) {
      let sum = 0;
      const f = a.fill[s]!;
      const e = a.empty[s]!;
      if (v !== EMPTY && f >= 0) sum += BC[to + f]!;
      if (v !== FILLED && e >= 0) sum += BC[to + e]!;
      BC[at + s] = sum;
    }
  }
  const out = new Float64Array(len);
  for (let c = 0; c < len; c++) {
    const at = c * S;
    const to = (c + 1) * S;
    const v = line[c]!;
    if (v === FILLED) {
      out[c] = 1;
      continue;
    }
    if (v === EMPTY) {
      out[c] = 0;
      continue;
    }
    let wf = 0;
    for (let s = 0; s < S; s++) {
      const n = FC[at + s]!;
      if (n === 0) continue;
      const f = a.fill[s]!;
      if (f >= 0) wf += n * BC[to + f]!;
    }
    out[c] = wf / total;
  }
  return out;
}

let nodes = 0;
let nodeCap = Infinity;
const clampP = (x: number): number => Math.min(1 - 1e-9, Math.max(1e-9, x));
const logit = (x: number): number => Math.log(x / (1 - x));
function dfsM(
  p: Puzzle,
  grid: Int8Array,
  dRow: Uint8Array,
  dCol: Uint8Array,
  pRowM: (Float64Array | null)[],
  pColM: (Float64Array | null)[],
): boolean {
  nodes++;
  if (nodes > nodeCap) return false;
  const st = propagate(p, grid, dRow, dCol);
  if (st === 0) return false;
  if (st === 2) return true;
  const { w, h } = p;
  const lineBuf = new Int8Array(Math.max(w, h));
  const rowM: (Float64Array | null)[] = new Array(h);
  for (let y = 0; y < h; y++) {
    rowM[y] = pRowM[y];
    if (!rowM[y]) {
      for (let x = 0; x < w; x++) lineBuf[x] = grid[y * w + x]!;
      rowM[y] = lineMarginals(lineBuf, w, p.rows[y]!);
      if (!rowM[y]) return false;
    }
  }
  const colM: (Float64Array | null)[] = new Array(w);
  for (let x = 0; x < w; x++) {
    colM[x] = pColM[x];
    if (!colM[x]) {
      for (let y = 0; y < h; y++) lineBuf[y] = grid[y * w + x]!;
      colM[x] = lineMarginals(lineBuf, h, p.cols[x]!);
      if (!colM[x]) return false;
    }
  }
  let bestCell = -1;
  let bestScore = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cell = y * w + x;
      if (grid[cell] !== UNKNOWN) continue;
      const sc = logit(clampP(rowM[y]![x]!)) + logit(clampP(colM[x]![y]!));
      if (Math.abs(sc) > Math.abs(bestScore)) {
        bestScore = sc;
        bestCell = cell;
      }
    }
  }
  if (bestCell < 0) return false;
  const cy = (bestCell / w) | 0;
  const cx = bestCell % w;
  const fav = bestScore > 0 ? FILLED : EMPTY;
  for (const v of [fav, fav === FILLED ? EMPTY : FILLED]) {
    const g2 = grid.slice();
    g2[bestCell] = v;
    const dr = new Uint8Array(h);
    const dc = new Uint8Array(w);
    dr[cy] = 1;
    dc[cx] = 1;
    const cRowM = rowM.slice();
    cRowM[cy] = null;
    const cColM = colM.slice();
    cColM[cx] = null;
    if (dfsM(p, g2, dr, dc, cRowM, cColM)) {
      grid.set(g2);
      return true;
    }
    if (nodes > nodeCap) return false;
  }
  return false;
}

function verify(p: Puzzle, grid: Int8Array): boolean {
  const { w, h } = p;
  const clueOf = (get: (i: number) => number, len: number): number[] => {
    const out: number[] = [];
    let run = 0;
    for (let i = 0; i < len; i++) {
      if (get(i) === FILLED) run++;
      else if (run > 0) {
        out.push(run);
        run = 0;
      }
    }
    if (run > 0) out.push(run);
    return out;
  };
  const same = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
  for (let y = 0; y < h; y++) {
    if (!same(clueOf((x) => grid[y * w + x]!, w), p.rows[y]!)) return false;
  }
  for (let x = 0; x < w; x++) {
    if (!same(clueOf((y) => grid[y * w + x]!, h), p.cols[x]!)) return false;
  }
  return true;
}

function solve(p: Puzzle): Int8Array {
  const big = Math.max(p.w, p.h) > 50;
  work = 0;
  workCap = big ? 45000 : 150000;
  const grid = new Int8Array(p.w * p.h);
  if (dfsP(p, grid, new Uint8Array(p.h).fill(1), new Uint8Array(p.w).fill(1)) && verify(p, grid)) return grid;
  if (big) {
    nodes = 0;
    nodeCap = 1400;
    workCap = Infinity;
    const g2 = new Int8Array(p.w * p.h);
    const noM: (Float64Array | null)[] = new Array(p.h).fill(null);
    const noMc: (Float64Array | null)[] = new Array(p.w).fill(null);
    if (dfsM(p, g2, new Uint8Array(p.h).fill(1), new Uint8Array(p.w).fill(1), noM, noMc) && verify(p, g2)) return g2;
  }
  const g3 = new Int8Array(p.w * p.h);
  workCap = Infinity;
  propagate(p, g3, new Uint8Array(p.h).fill(1), new Uint8Array(p.w).fill(1));
  return g3;
}

for (const id of readdirSync(IN_DIR).sort()) {
  const p = readPuzzle(readFileSync(join(IN_DIR, id, 'puzzle.txt'), 'utf8'));
  let grid: Int8Array;
  try {
    grid = solve(p);
  } catch {
    grid = new Int8Array(p.w * p.h);
  }
  const rows: string[] = [];
  for (let y = 0; y < p.h; y++) {
    let s = '';
    for (let x = 0; x < p.w; x++) s += grid[y * p.w + x] === FILLED ? '#' : '.';
    rows.push(s);
  }
  mkdirSync(join(OUT_DIR, id), { recursive: true });
  writeFileSync(join(OUT_DIR, id, 'solution.txt'), rows.join('\n') + '\n');
}
