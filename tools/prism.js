'use strict';
/* Prism: hidden right-angle prisms in a box, found by shining beams of light in from the edge
   (Lab candidate, 20 Dec 2026, Alec's design over four prototype rounds; project doc
   claude/24_typespec_prism.md).

   The puzzle: an n×n box with k prisms hidden in its squares. Each prism fills half its
   square: a right angle in one corner, its two flat faces on those two sides of the
   square, its long face running corner to corner through the centre. A beam shone in
   from a port on the edge travels square by square:
     - meeting a prism's long face it turns 90°, at the face, in the prism's own square;
     - meeting a flat face head-on it goes straight back the way it came ("R");
     - meeting nothing it carries on; a beam may turn off several prisms on its way out.
   The player sees where each beam comes out (both ends get the same number) or that it
   came back, places prisms (square and which way round), and checks. Score: beams shone,
   plus 5 for each wrong check (a "Show a prism" hint, +5, was removed on 21 Dec 2026). Lowest wins; the clock is shown too.

   Puzzle record (the page's window.DN_PUZZLE, plain data):
     { type:"prism", id, band, n, k, p:[[cell, o]…], bot }
   cell = r*n + c; o = the corner holding the right angle: 0 bottom-left, 1 top-left,
   2 top-right, 3 bottom-right. bot = the beams a greedy solver needs (shown on the finish).

   Gates (SITE.md › Prism):
   - exactly one layout of k prisms (any squares, any way round) gives every beam's result:
     the board can be solved, by reasoning, from the beams alone;
   - no two prisms touch (side or corner), so every bounce reads clearly;
   - at least two beams come straight back, and at least one beam turns twice;
   - the solver (it always shines the beam that splits the layouts still possible most
     evenly) needs 6 to 9 beams: easy boards needed 5, hard 8, in Alec's prototype plays. */
const T = require('./tilt.js');   // rng, hashSeed

const LEGS = [['L', 'B'], ['L', 'T'], ['T', 'R'], ['B', 'R']], HYP = ['\\', '/', '\\', '/'];
const BAND = { n: 6, k: 3, bot: [6, 9], backs: 2, twice: 1 };

function ports(n) { const p = []; for (const s of 'TRBL') for (let i = 0; i < n; i++) p.push(s + i); return p; }
function portStart(n, port) {
  const s = port[0], i = +port.slice(1);
  if (s === 'T') return [-1, i, 1, 0];
  if (s === 'B') return [n, i, -1, 0];
  if (s === 'L') return [i, -1, 0, 1];
  return [i, n, 0, -1];
}
/* where a beam shone in at `port` goes. P: Map cell -> o (or a plain object).
   Returns { kind: 'X' (out elsewhere) | 'R' (straight back), exit, path, turns }.
   path holds [r, c] points, with a half-square point where a beam bounces off a flat face. */
function fire(n, P, port) {
  const get = P instanceof Map ? id => P.get(id) : id => P[id];
  let [r, c, dr, dc] = portStart(n, port);
  const path = [[r, c]]; let turns = 0;
  for (let s = 0; s < 4 * n * n + 8; s++) {
    const nr = r + dr, nc = c + dc;
    if (s > 0 && (nr < 0 || nr >= n || nc < 0 || nc >= n)) {
      path.push([nr, nc]);
      const ex = nr < 0 ? 'T' + nc : nr >= n ? 'B' + nc : nc < 0 ? 'L' + nr : 'R' + nr;
      return { kind: ex === port ? 'R' : 'X', exit: ex, path, turns };
    }
    const o = get(nr * n + nc);
    if (o !== undefined && o !== null) {
      const edge = dr === 1 ? 'T' : dr === -1 ? 'B' : dc === 1 ? 'L' : 'R';
      if (LEGS[o].includes(edge)) {
        // a flat face: straight back. If the beam is standing in a prism's square (it turned there),
        // it crosses that prism's long face again on the way back and turns with it, retracing its path.
        path.push([r + dr / 2, c + dc / 2]); dr = -dr; dc = -dc;
        const here = r >= 0 && r < n && c >= 0 && c < n ? get(r * n + c) : undefined;
        if (here !== undefined && here !== null) {
          path.push([r, c]);
          if (HYP[here] === '/') { const t = dr; dr = -dc; dc = -t; } else { const t = dr; dr = dc; dc = t; }
        }
        continue;
      }
      r = nr; c = nc; path.push([r, c]); turns++;
      if (HYP[o] === '/') { const t = dr; dr = -dc; dc = -t; } else { const t = dr; dr = dc; dc = t; }
      continue;
    }
    r = nr; c = nc; path.push([r, c]);
  }
  throw new Error('beam did not leave the box');   // cannot happen: light paths are reversible
}
const result = f => f.kind === 'R' ? 'R' : f.exit;
const toMap = p => new Map(p.map(([cell, o]) => [cell, o]));
const touching = (n, a, b) => Math.abs(a % n - b % n) <= 1 && Math.abs(Math.floor(a / n) - Math.floor(b / n)) <= 1;

/* Every layout of k prisms on an n×n board with its beam results, built once and shared
   (6×6 with 3 prisms: 456,960 layouts × 24 beams, about 15 s). */
const tables = new Map();
function table(n, k) {
  const key = n + 'x' + k; if (tables.has(key)) return tables.get(key);
  const PS = ports(n), NP = PS.length, codes = new Map(), enc = s => { if (!codes.has(s)) codes.set(s, codes.size); return codes.get(s); };
  PS.forEach(p => enc(p)); enc('R');
  const cells = [], combos = [];
  (function rec(st, cur) { if (cur.length === k) { combos.push(cur.slice()); return; } for (let x = st; x < n * n; x++) { cur.push(x); rec(x + 1, cur); cur.pop(); } })(0, []);
  const N = combos.length * 4 ** k, M = new Uint8Array(N * NP), sigCount = new Map(), layout = (i) => {
    const c = combos[Math.floor(i / 4 ** k)]; let x = i % 4 ** k; return c.map(cell => { const o = x % 4; x = Math.floor(x / 4); return [cell, o]; });
  };
  let i = 0;
  for (const cmb of combos) for (let t = 0; t < 4 ** k; t++, i++) {
    const P = new Map(); let x = t; for (const cell of cmb) { P.set(cell, x % 4); x = Math.floor(x / 4); }
    let sig = '';
    for (let j = 0; j < NP; j++) { const v = enc(result(fire(n, P, PS[j]))); M[i * NP + j] = v; sig += String.fromCharCode(48 + v); }
    sigCount.set(sig, (sigCount.get(sig) || 0) + 1);
    cells.push(sig);
  }
  const T0 = { n, k, ports: PS, NP, N, M, codes, sigs: cells, sigCount, layout, index: new Map() };
  T0.sigs.forEach((s, j) => { if (T0.sigCount.get(s) === 1) T0.index.set(s, j); });
  tables.set(key, T0); return T0;
}
function signature(n, P) { return ports(n).map(p => result(fire(n, P, p))); }
/* how many layouts (any squares, any way round) give exactly these beam results */
function fits(p, n, k) {
  const tb = table(n, k), sig = signature(n, toMap(p)).map(s => String.fromCharCode(48 + tb.codes.get(s))).join('');
  return tb.sigCount.get(sig) || 0;
}
/* the solver: always shines the beam whose possible results split the layouts still in play
   most evenly (the smallest worst case), until one layout is left. Returns the beams shone. */
function bot(p, n, k) {
  const tb = table(n, k), P = toMap(p), target = tb.ports.map(port => tb.codes.get(result(fire(n, P, port))));
  let live = new Int32Array(tb.N); for (let i = 0; i < tb.N; i++) live[i] = i;
  const fired = new Set(); let beams = 0;
  while (live.length > 1) {
    let best = -1, worst = Infinity;
    for (let j = 0; j < tb.NP; j++) {
      if (fired.has(j)) continue;
      const cnt = new Map(); let w = 0;
      for (const i of live) { const v = tb.M[i * tb.NP + j], c = (cnt.get(v) || 0) + 1; cnt.set(v, c); if (c > w) w = c; }
      if (w < worst) { worst = w; best = j; }
    }
    if (worst === live.length) break;
    fired.add(best); beams++;
    live = live.filter(i => tb.M[i * tb.NP + best] === target[best]);
  }
  return beams;
}
function structure(p) {
  const n = p.n, P = toMap(p.p), res = ports(n).map(port => fire(n, P, port));
  return { backs: res.filter(f => f.kind === 'R').length, twice: res.filter(f => f.kind === 'X' && f.turns >= 2).length };
}
/* the gate: [] when the board is fine, else what's wrong */
function check(p, opts) {
  opts = opts || {};
  const errs = [], b = BAND;
  if (!p || !Number.isInteger(p.n) || !Array.isArray(p.p)) return ['malformed board'];
  if (p.n !== b.n || p.k !== b.k || p.p.length !== b.k) errs.push('board is not ' + b.n + '×' + b.n + ' with ' + b.k + ' prisms');
  const cells = p.p.map(x => x[0]);
  if (p.p.some(([cell, o]) => !Number.isInteger(cell) || cell < 0 || cell >= p.n * p.n || ![0, 1, 2, 3].includes(o))) errs.push('a prism is off the board or the wrong way round');
  if (new Set(cells).size !== cells.length) errs.push('two prisms share a square');
  for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) if (touching(p.n, cells[i], cells[j])) errs.push('two prisms touch');
  if (errs.length) return errs;
  const s = structure(p);
  if (s.backs < b.backs) errs.push('only ' + s.backs + ' beams come back (needs ' + b.backs + '+)');
  if (s.twice < b.twice) errs.push('no beam turns twice');
  if (!opts.quick) {
    const f = fits(p.p, p.n, p.k); if (f !== 1) errs.push(f + ' layouts fit the beams (must be exactly 1)');
    const bt = bot(p.p, p.n, p.k);
    if (bt < b.bot[0] || bt > b.bot[1]) errs.push('the solver needs ' + bt + ' beams (band ' + b.bot.join('–') + ')');
    if (p.bot !== undefined && p.bot !== bt) errs.push('bot ' + p.bot + ' is not the solver\'s count (' + bt + ')');
  }
  return errs;
}
const fingerprint = p => p.p.map(([c, o]) => c + ':' + o).sort().join(',');
/* a board from a seed, or null when the seed's board fails the gate */
function generate(seed) {
  const r = T.rng(T.hashSeed(seed)), b = BAND, n = b.n, cells = [];
  let tries = 0;
  while (cells.length < b.k && tries++ < 500) { const c = Math.floor(r() * n * n); if (!cells.some(x => x === c || touching(n, x, c))) cells.push(c); }
  if (cells.length < b.k) return null;
  cells.sort((x, y) => x - y);
  const p = { n, k: b.k, p: cells.map(c => [c, Math.floor(r() * 4)]) };
  if (check(p, { quick: true }).length) return null;
  if (fits(p.p, n, b.k) !== 1) return null;
  p.bot = bot(p.p, n, b.k);
  if (p.bot < b.bot[0] || p.bot > b.bot[1]) return null;
  p.seed = seed; return p;
}
module.exports = { LEGS, HYP, BAND, ports, fire, result, signature, table, fits, bot, structure, check, fingerprint, generate };
