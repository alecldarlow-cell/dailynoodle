'use strict';
/* Rule: a hidden rule lights some of sixteen tiles; test tiles, then name the rule (Lab candidate,
   Dec 2026; Alec's pick from the 19 Dec 2026 shortlist, starting blank and with rules to cross
   out, his calls of 20 Dec; type spec claude/26_typespec_rule.md).

   Each tile shows 1 to 3 shapes, all one shape (circle, square, triangle) and one colour (red,
   blue, yellow). Six rules are offered; exactly one is right. Testing a tile shows whether it is
   lit (follows the rule). Score: tiles tested, plus 2 for each wrong rule locked in. Lower wins.
   Par is the fewest tests that make sure of the answer, whatever the tiles show.

   Puzzle record (the page's window.DN_PUZZLE, plain data):
     { type:"rule", id, band, tiles:[{s, k, n}…16], options:[rule…6], a, par }
   s shape 0 circle 1 square 2 triangle; k colour 0 red 1 blue 2 yellow; n count 1–3.
   A rule is an array: ["s",v] ["k",v] ["n",v] ["nge",v] ["nle",v] ["not",r] ["and",r,r] ["or",r,r].
   a = the index of the right rule.

   Gates (SITE.md › Rule):
   - the sixteen tiles are different, and the six rules light six different sets of them (so
     testing can always tell them apart);
   - the right rule is a "not", "and" or "or" rule (single words were too quick in the prototype)
     and lights 5 to 10 tiles; every other option lights 3 to 13;
   - every wrong option shares a part with the right one where it can, so the six look alike;
   - par 3 or 4. */
const T = require('./tilt.js');   // rng, hashSeed

const SHAPES = ['circle', 'square', 'triangle'], COLS = ['red', 'blue', 'yellow'];
const BAND = { lit: [5, 10], other: [3, 13], par: [3, 4] };
function ruleOk(r, t) {
  switch (r[0]) {
    case 's': return t.s === r[1]; case 'k': return t.k === r[1]; case 'n': return t.n === r[1];
    case 'nge': return t.n >= r[1]; case 'nle': return t.n <= r[1];
    case 'not': return !ruleOk(r[1], t);
    case 'and': return ruleOk(r[1], t) && ruleOk(r[2], t);
    case 'or': return ruleOk(r[1], t) || ruleOk(r[2], t);
  }
  return false;
}
/* the rule in words, after "A tile lights if it…" (the page says the same: engines/rule.js) */
function text(r) {
  const sh = ['a circle', 'a square', 'a triangle'];
  switch (r[0]) {
    case 's': return 'is ' + sh[r[1]];
    case 'k': return 'is ' + COLS[r[1]];
    case 'n': return 'has exactly ' + r[1];
    case 'nge': return 'has ' + r[1] + ' or more';
    case 'nle': return 'has ' + r[1] + ' or fewer';
    case 'not': return text(r[1]).replace(/^is /, 'isn’t ');
    case 'and': return text(r[1]) + ' and ' + text(r[2]);
    case 'or': return text(r[1]) + ' or ' + text(r[2]);
  }
  return '';
}
const pattern = (r, tiles) => tiles.map(t => ruleOk(r, t) ? 1 : 0).join('');
/* the fewest tests that single out the right rule whatever the tiles show (minimax over the options) */
function par(options, tiles) {
  const pats = options.map(o => pattern(o, tiles)), memo = new Map();
  const f = set => {
    if (set.length <= 1) return 0;
    const key = set.join(); if (memo.has(key)) return memo.get(key);
    let best = Infinity;
    for (let i = 0; i < tiles.length; i++) {
      const a = set.filter(j => pats[j][i] === '1'), b = set.filter(j => pats[j][i] === '0');
      if (!a.length || !b.length) continue;
      best = Math.min(best, 1 + Math.max(f(a), f(b)));
    }
    memo.set(key, best); return best;
  };
  return f(options.map((_, i) => i));
}
const isRule = r => Array.isArray(r) && (['s', 'k'].includes(r[0]) ? [0, 1, 2].includes(r[1]) : ['n', 'nge', 'nle'].includes(r[0]) ? [1, 2, 3].includes(r[1]) :
  r[0] === 'not' ? isRule(r[1]) : ['and', 'or'].includes(r[0]) ? isRule(r[1]) && isRule(r[2]) : false);
function check(p) {
  const errs = [], b = BAND;
  if (!p || !Array.isArray(p.tiles) || p.tiles.length !== 16 || !Array.isArray(p.options) || p.options.length !== 6 || !Number.isInteger(p.a) || p.a < 0 || p.a > 5) return ['malformed board'];
  if (p.tiles.some(t => ![0, 1, 2].includes(t.s) || ![0, 1, 2].includes(t.k) || ![1, 2, 3].includes(t.n))) return ['a malformed tile'];
  if (p.options.some(o => !isRule(o))) return ['a malformed rule'];
  if (new Set(p.tiles.map(t => t.s + '' + t.k + t.n)).size !== 16) errs.push('two tiles are the same');
  const pats = p.options.map(o => pattern(o, p.tiles));
  if (new Set(pats).size !== 6) errs.push('two rules light the same tiles');
  const truth = p.options[p.a], lit = [...pats[p.a]].filter(c => c === '1').length;
  if (!['not', 'and', 'or'].includes(truth[0])) errs.push('the right rule is a single word');
  if (lit < b.lit[0] || lit > b.lit[1]) errs.push('the right rule lights ' + lit + ' tiles (band ' + b.lit.join('–') + ')');
  pats.forEach((pt, i) => { const c = [...pt].filter(x => x === '1').length; if (i !== p.a && (c < b.other[0] || c > b.other[1])) errs.push('option ' + (i + 1) + ' lights ' + c + ' tiles'); });
  const pr = par(p.options, p.tiles);
  if (pr < b.par[0] || pr > b.par[1]) errs.push('par ' + pr + ' (band ' + b.par.join('–') + ')');
  if (p.par !== undefined && p.par !== pr) errs.push('par ' + p.par + ' is not the fewest tests (' + pr + ')');
  return errs;
}
const fingerprint = p => JSON.stringify(p.options[p.a]) + '|' + p.tiles.map(t => t.s + '' + t.k + t.n).join(',');
function shuffle(r, a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/* every rule we offer: single attributes, "not" a shape or colour, and pairs of different attributes */
const RULES = (() => {
  const atoms = []; for (let v = 0; v < 3; v++) atoms.push(['s', v], ['k', v]);
  for (let v = 1; v <= 3; v++) atoms.push(['n', v]); atoms.push(['nge', 2], ['nle', 2]);
  const lits = atoms.concat(atoms.filter(a => a[0] === 's' || a[0] === 'k').map(a => ['not', a]));
  const attr = r => r[0] === 'not' ? attr(r[1]) : (r[0][0] === 'n' ? 'n' : r[0]);
  const out = lits.slice();
  for (const a of lits) for (const b of lits) if (attr(a) !== attr(b) && JSON.stringify(a) < JSON.stringify(b)) out.push(['and', a, b], ['or', a, b]);
  return out;
})();
const ALL_TILES = (() => { const t = []; for (let s = 0; s < 3; s++) for (let k = 0; k < 3; k++) for (let n = 1; n <= 3; n++) t.push({ s, k, n }); return t; })();
const parts = r => r[0] === 'and' || r[0] === 'or' ? [JSON.stringify(r[1]), JSON.stringify(r[2])] : [JSON.stringify(r[0] === 'not' ? r : r)];
/* a board from a seed, or null when the seed's board fails the gate */
function generate(seed) {
  const r = T.rng(T.hashSeed(seed)), b = BAND;
  const tiles = shuffle(r, ALL_TILES).slice(0, 16);
  const truths = RULES.filter(x => ['not', 'and', 'or'].includes(x[0]));
  const truth = truths[Math.floor(r() * truths.length)];
  const tp = pattern(truth, tiles), lit = [...tp].filter(c => c === '1').length;
  if (lit < b.lit[0] || lit > b.lit[1]) return null;
  const mine = parts(truth), share = x => parts(x).some(q => mine.includes(q)) ? 1 : 0;
  const pool = shuffle(r, RULES.filter(x => x !== truth)).sort((x, y) => share(y) - share(x));
  const opts = [truth], seen = new Set([tp]);
  for (const x of pool) {
    const pt = pattern(x, tiles), c = [...pt].filter(q => q === '1').length;
    if (seen.has(pt) || c < b.other[0] || c > b.other[1]) continue;
    opts.push(x); seen.add(pt); if (opts.length === 6) break;
  }
  if (opts.length < 6) return null;
  const order = shuffle(r, [0, 1, 2, 3, 4, 5]);
  const p = { tiles, options: order.map(i => opts[i]), a: order.indexOf(0) };
  p.par = par(p.options, tiles);
  if (check(p).length) return null;
  p.seed = seed; return p;
}
module.exports = { SHAPES, COLS, BAND, ruleOk, text, pattern, par, check, fingerprint, generate };
