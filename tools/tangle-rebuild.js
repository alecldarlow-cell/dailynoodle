#!/usr/bin/env node
/* tools/tangle-rebuild.js — rebuild forthcoming Tangle boards that fail the dead-tile rule, IN PLACE
   (Alec, 29 Nov 2026: "rebuild failing Tangles"; rule in tools/tangle-quality.js, SITE.md › Tangle dead tiles).

   Same file, id, serial, date, star word and star path; only the other 6–8 tiles change, so the star
   length players see, the share line and every saved key are untouched. The board's word lists are
   worked out the way the kit's are, from the repo's own data (checked 29 Nov 2026 against all 680
   boards: every main list reproduced exactly):
     - main  = traceable words in tools/tangle-main-words.json (Zipf 3.4+, Yarn's common list, minus
               the kit's demote list and any word a board lists as rarer), accepted by tools/word-rules.js;
     - bonus = every other traceable word in Yarn's common or rarer lists, plus the reviewed extras
               (tools/tangle-extra-words.json) shorter than the star, accepted by the word rule.
   A rebuilt board must pass:
     - the engine's own GATE (engines/tangle.js): 40–75 main words, every word traceable, the star the
       unique longest word on the board, its path;
     - the kit's generation rules (typespec 15): 45–70 main words, at most 2 of any tile, at least 10
       distinct tiles, 4–7 vowels, at most one of J/X/Z, at most one Qu;
     - the dead-tile rule (tools/tangle-quality.js): at most one dead tile;
     - difficulty kept close to the original board, which the kit tuned to a typical player's expected
       score of 27–33: main words within 6 of the original, and the points in its common words
       (Zipf 4+, the ones players find) within 12%;
     - no word the shared blocklist refuses can be traced on it (the kit never checked this);
     - no board repeated under rotation or reflection (D4) across every Tangle and Yarn board;
     - no common word dropped if no other board has it (Yarn's common list is built from the boards).
   Seeded by `tangle-rebuild-<date>`, so the same command gives the same boards. Never touches today's
   board or the next two days' (they may already be cached for offline play).

   Usage: node tools/tangle-rebuild.js --from YYYY-MM-DD --to YYYY-MM-DD [--write]
          (without --write it reports what it would change; with it, it rewrites the pages' DN_PUZZLE line) */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..'), REPORTS = path.join(ROOT, 'reports');
const { pzLine, d4, engineGate, EXTRA } = require('./build-tangle-batch.js');
const { tangleQuality, COMMON } = require('./tangle-quality.js');
const { accepted, refused } = require('./word-rules.js');
const { unpack } = require('./yarn-words.js');

const html = fs.readFileSync(path.join(__dirname, 'data/yarn.html'), 'utf8');
const DICT = vm.runInNewContext('(' + html.match(/\nconst DICT=(\{.*?\});\n/)[1] + ')');
const MAINOK = new Set(require('./tangle-main-words.json').words);
const EXTRAS = new Set(EXTRA);
const POOL = new Set([...unpack(DICT.M), ...unpack(DICT.B), ...EXTRAS]);

const NB = [...Array(16)].map((_, i) => [...Array(16).keys()].filter(j => j !== i &&
  Math.abs((i >> 2) - (j >> 2)) <= 1 && Math.abs((i & 3) - (j & 3)) <= 1));
const TRIE = {};
for (const w of POOL) { let n = TRIE; for (const c of w) n = n[c] || (n[c] = {}); n.$ = 1; }

/* every word of the pool that can be traced on the tiles (Qu spells two letters) */
function traceAll(tiles) {
  const t = tiles.map(x => x.toLowerCase()), out = new Set(), used = new Array(16).fill(false);
  function go(i, node, s) {
    let n = node; for (const c of t[i]) { n = n && n[c]; }
    if (!n) return;
    const w = s + t[i]; if (n.$ && w.length >= 3) out.add(w);
    used[i] = true; for (const k of NB[i]) if (!used[k]) go(k, n, w); used[i] = false;
  }
  for (let i = 0; i < 16; i++) go(i, TRIE, '');
  return out;
}
const byLen = (a, b) => a.length - b.length || (a < b ? -1 : 1);
/* the board's lists, the kit's way */
function lists(tiles, star) {
  const all = [...traceAll(tiles)], tr = all.filter(w => accepted(w));
  const main = tr.filter(w => MAINOK.has(w) && !EXTRAS.has(w)).sort(byLen);
  const ms = new Set(main);
  const bonus = tr.filter(w => !ms.has(w) && (!EXTRAS.has(w) || w.length < star.length)).sort(byLen);
  // words the shared blocklist refuses (not just the rejects list) that can still be traced on the board
  const blocked = all.filter(w => /blocked/.test(refused(w)));
  return { main, bonus, blocked };
}
const pts = ws => ws.reduce((s, w) => s + w.length - 2, 0);
const common = ws => ws.filter(w => COMMON.has(w));
const VOWEL = /^[AEIOU]$/;
function letterFaults(T) {
  const f = [], count = {};
  for (const t of T) count[t] = (count[t] || 0) + 1;
  if (Object.values(count).some(c => c > 2)) f.push('3+ of a tile');
  if (Object.keys(count).length < 10) f.push('under 10 distinct tiles');
  const v = T.filter(t => VOWEL.test(t)).length; if (v < 4 || v > 7) f.push(v + ' vowels');
  if (T.filter(t => /^[JXZ]$/.test(t)).length > 1) f.push('2+ of J/X/Z');
  if (T.filter(t => t === 'QU').length > 1) f.push('2+ Qu');
  return f;
}
/* Boggle-dice-like letter weights for the free tiles */
const W = { E: 12, A: 9, I: 8, O: 8, T: 8, N: 7, S: 7, R: 7, L: 5, D: 4, H: 4, U: 4, C: 4, M: 3, P: 3, G: 3, B: 2, Y: 2, F: 2, W: 2, K: 1, V: 1 };
const LETTERS = Object.entries(W).flatMap(([l, n]) => Array(n).fill(l));

function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function evaluate(P, tiles, target, mustKeep = []) {
  const { blocked, ...L } = lists(tiles, P.star), cand = { ...P, tiles, ...L };
  const q = tangleQuality(cand), faults = letterFaults(tiles);
  if (!L.main.includes(P.star)) faults.push('star not common');
  if (blocked.length) faults.push('a blocked word can be traced');
  if (mustKeep.some(w => !L.main.includes(w))) faults.push('drops a common word no other board has');
  if (L.main.concat(L.bonus).some(w => w !== P.star && w.length >= P.star.length)) faults.push('star not unique longest');
  const n = L.main.length, p4 = pts(common(L.main));
  const devN = Math.abs(n - target.n), devP = Math.abs(p4 - target.p4) / target.p4;
  if (n < 45 || n > 70) faults.push('main count ' + n);
  if (devN > 6) faults.push('main count far from the original');
  if (devP > 0.12) faults.push('common points far from the original');
  if (q.dead.length > 1) faults.push(q.dead.length + ' dead tiles');
  const penalty = faults.length * 100 + q.dead.length * 3 + devN + devP * 40;
  return { cand, q, faults, penalty, n, p4 };
}

function rebuild(P, others, mustKeep = []) {
  const onPath = new Set(P.starPath), free = [...Array(16).keys()].filter(i => !onPath.has(i));
  const L0 = { main: P.main }, target = { n: L0.main.length, p4: pts(common(L0.main)) };
  const r = rng(hash('tangle-rebuild-' + P.date));
  let best = null;
  for (let restart = 0; restart < 12; restart++) {
    let tiles = P.tiles.slice(), cur = evaluate(P, tiles, target, mustKeep);
    for (let it = 0; it < 2500; it++) {
      const i = free[Math.floor(r() * free.length)], l = LETTERS[Math.floor(r() * LETTERS.length)];
      if (tiles[i] === l) continue;
      const t2 = tiles.slice(); t2[i] = l;
      const e = evaluate(P, t2, target, mustKeep);
      const temp = 4 * (1 - it / 2500) + 0.05;
      if (e.penalty <= cur.penalty || r() < Math.exp((cur.penalty - e.penalty) / temp)) { tiles = t2; cur = e; }
      if (!cur.faults.length && (!best || cur.penalty < best.penalty) && !others.has(d4(tiles))) best = cur;
    }
    if (best && best.q.dead.length === 0) break;
  }
  return best;
}

function londonToday() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date()); }
const addDay = (d, k) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); };
const PZ_RE = /window\.DN_PUZZLE=(\{.*\});/;

function run({ from, to, write }) {
  const earliest = addDay(londonToday(), 3);
  const files = fs.readdirSync(REPORTS).filter(f => /^\d{4}-\d{2}-\d{2}-word-tangle-\d{4}\.html$/.test(f)).sort();
  const all = files.map(f => ({ f, P: vm.runInNewContext('(' + fs.readFileSync(path.join(REPORTS, f), 'utf8').match(PZ_RE)[1] + ')') }));
  const shapes = new Map(all.map(({ P }) => [P.n, d4(P.tiles)]));
  // Yarn's level and No clock boards (tools/data/yarn.html; q = Qu): a daily board must never repeat one
  const yarnTiles = t => t.split('').map(c => c === 'q' ? 'QU' : c.toUpperCase());
  const LEVELS = vm.runInNewContext('(' + html.match(/\nconst LEVELS=(\[[\s\S]*?\]);\n/)[1] + ')');
  const nc = html.match(/\nconst NOCLOCK=(\[[\s\S]*?\]);\n/);
  const yarnShapes = new Set([...LEVELS, ...(nc ? vm.runInNewContext('(' + nc[1] + ')') : [])].map(L => d4(yarnTiles(L.t))));
  // how many boards hold each common word: a rebuild never drops the last one (Yarn's common list is built from them)
  const holders = new Map();
  for (const { P } of all) for (const w of P.main) holders.set(w, (holders.get(w) || 0) + 1);
  const GATE = engineGate(), results = [];
  for (const { f, P } of all) {
    if (P.date < from || P.date > to) continue;
    if (tangleQuality(P).ok) continue;
    if (P.date < earliest) { results.push({ n: P.n, date: P.date, skipped: 'too soon (today or the next two days)' }); continue; }
    const others = new Set([...[...shapes].filter(([n]) => n !== P.n).map(([, s]) => s), ...yarnShapes]);
    const mustKeep = P.main.filter(w => holders.get(w) === 1);
    const best = rebuild(P, others, mustKeep);
    if (!best) { results.push({ n: P.n, date: P.date, failed: 'no board met every rule' }); continue; }
    const N = { id: P.id, date: P.date, n: P.n, band: P.band, grid: P.grid, tiles: best.cand.tiles, star: P.star, starPath: P.starPath, main: best.cand.main, bonus: best.cand.bonus };
    const g = GATE(N, P.date);
    if (g.length) { results.push({ n: P.n, date: P.date, failed: 'engine gate: ' + g.join('; ') }); continue; }
    shapes.set(P.n, d4(N.tiles));
    for (const w of P.main) holders.set(w, holders.get(w) - 1);
    for (const w of N.main) holders.set(w, (holders.get(w) || 0) + 1);
    const before = tangleQuality(P);
    results.push({ n: P.n, date: P.date, star: P.star, deadBefore: before.deadLetters, deadAfter: best.q.deadLetters,
      changed: P.tiles.filter((t, i) => t !== N.tiles[i]).length, main: [P.main.length, N.main.length],
      commonPts: [pts(common(P.main)), pts(common(N.main))], tiles: [P.tiles.join(''), N.tiles.join('')] });
    if (write) {
      const file = path.join(REPORTS, f), s = fs.readFileSync(file, 'utf8');
      fs.writeFileSync(file, s.replace(PZ_RE, () => pzLine(N)));
    }
  }
  return results;
}
module.exports = { lists, traceAll, letterFaults, rebuild, run };

if (require.main === module) {
  const a = process.argv.slice(2), arg = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  const res = run({ from: arg('--from') || '0000', to: arg('--to') || '9999', write: a.includes('--write') });
  for (const r of res) console.log(r.skipped || r.failed ? `Tangle ${r.n} ${r.date}: ${r.skipped || r.failed}` :
    `Tangle ${r.n} ${r.date} ${r.star}: dead ${r.deadBefore.join('') || '-'} -> ${r.deadAfter.join('') || 'none'}, ` +
    `${r.changed} tiles changed, main ${r.main[0]} -> ${r.main[1]}, common points ${r.commonPts[0]} -> ${r.commonPts[1]}`);
  const done = res.filter(r => r.changed !== undefined).length;
  console.log(`${done} rebuilt, ${res.length - done} not` + (a.includes('--write') ? ' (pages written)' : ' (dry run)'));
  if (res.some(r => r.failed)) process.exit(1);
}
