'use strict';
/* Queue: six people at a bus stop and a handful of clues; put the queue in order (Lab candidate,
   Dec 2026; Alec's pick from the 19 Dec 2026 shortlist; type spec claude/25_typespec_queue.md).

   Each person has a name and a coat colour, both shown. Clues name people, or point at them by
   coat ("the person in the green coat"). The player swaps people until the order fits every
   clue, then checks. The clock is the score.

   Puzzle record (the page's window.DN_PUZZLE, plain data):
     { type:"queue", id, band, people:[{name, coat}…6], clues:[{t, a, b?, c?, k?, coat?}…], start:[…] }
   people are referred to by their index. The answer is not on the page: it is the one order
   that fits every clue, which the player (and the page's own gate) work out from the clues.

   Clue types: front, back, pos (k = 0-based place), behind (a directly behind b), ahead
   (a somewhere ahead of b), next, notnext, gap1 (exactly one person between a and b),
   between (a somewhere between b and c), notend. coat: true names a by coat, not name.

   Gates (SITE.md › Queue):
   - exactly one of the 720 orders fits every clue, and dropping any clue leaves more than one
     (no clue is spare);
   - 5 to 7 clues, at most one of them placing someone outright (front, back or a place);
   - at least two clues about gaps or neighbours (next, not next, one between, between), so the
     queue can't be read off a chain of "directly behind"s;
   - two or three clues name someone by coat;
   - the queue starts in an order that breaks at least three clues. */
const T = require('./tilt.js');   // rng, hashSeed

const NAMES = ['Priya', 'Dev', 'Ellie', 'Tom', 'Aisha', 'Ollie', 'Mo', 'Grace', 'Sam', 'Ruby', 'Jack', 'Nia',
  'Freddie', 'Isla', 'Zara', 'Leo', 'Maya', 'Ravi', 'Callum', 'Hannah', 'Kemi', 'Owen', 'Lily', 'Arjun'];
const COATS = ['red', 'blue', 'green', 'yellow', 'purple', 'grey'];
const BAND = { n: 6, clues: [5, 7], direct: 1, spatial: 2, coats: [2, 3], broken: 3 };
const DIRECT = ['front', 'back', 'pos'], SPATIAL = ['next', 'notnext', 'gap1', 'between'];

function ok(cl, order) {
  const p = x => order.indexOf(x), n = order.length;
  switch (cl.t) {
    case 'front': return p(cl.a) === 0;
    case 'back': return p(cl.a) === n - 1;
    case 'pos': return p(cl.a) === cl.k;
    case 'behind': return p(cl.a) === p(cl.b) + 1;
    case 'ahead': return p(cl.a) < p(cl.b);
    case 'next': return Math.abs(p(cl.a) - p(cl.b)) === 1;
    case 'notnext': return Math.abs(p(cl.a) - p(cl.b)) !== 1;
    case 'gap1': return Math.abs(p(cl.a) - p(cl.b)) === 2;
    case 'between': { const a = p(cl.a), b = p(cl.b), c = p(cl.c); return (b < a && a < c) || (c < a && a < b); }
    case 'notend': return p(cl.a) !== 0 && p(cl.a) !== n - 1;
  }
  return false;
}
function perms(arr) { if (arr.length < 2) return [arr.slice()]; const out = []; arr.forEach((x, i) => { for (const r of perms(arr.slice(0, i).concat(arr.slice(i + 1)))) out.push([x].concat(r)); }); return out; }
const ALL6 = perms([0, 1, 2, 3, 4, 5]);
const fitting = clues => ALL6.filter(o => clues.every(cl => ok(cl, o)));
const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
/* the clue in words (the page says the same: engines/queue.js clueText) */
function text(p, cl) {
  const who = (i, coat) => coat ? 'the person in the ' + p.people[i].coat + ' coat' : p.people[i].name;
  const A = who(cl.a, cl.coat), B = cl.b != null ? who(cl.b) : '', C = cl.c != null ? who(cl.c) : '';
  const s = { front: A + ' is at the front.', back: A + ' is at the back.', pos: A + (cl.k === 0 ? ' is at the front.' : cl.k === p.people.length - 1 ? ' is at the back.' : ' is ' + ORD[cl.k] + ' in the queue.'),
    behind: A + ' is directly behind ' + B + '.', ahead: A + ' is somewhere ahead of ' + B + '.', next: A + ' is next to ' + B + '.',
    notnext: A + ' isn’t next to ' + B + '.', gap1: 'There’s exactly one person between ' + A + ' and ' + B + '.',
    between: A + ' is somewhere between ' + B + ' and ' + C + '.', notend: A + ' isn’t at either end.' }[cl.t];
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function check(p) {
  const errs = [], b = BAND;
  if (!p || !Array.isArray(p.people) || p.people.length !== b.n || !Array.isArray(p.clues) || !Array.isArray(p.start)) return ['malformed queue'];
  if (new Set(p.people.map(x => x.name)).size !== b.n) errs.push('two people share a name');
  if (new Set(p.people.map(x => x.coat)).size !== b.n || p.people.some(x => !COATS.includes(x.coat))) errs.push('coats must be the six colours, once each');
  if (p.start.slice().sort().join() !== '0,1,2,3,4,5') errs.push('start is not an order of the six');
  const idx = i => Number.isInteger(i) && i >= 0 && i < b.n;
  for (const cl of p.clues) {
    if (!['front', 'back', 'pos', 'behind', 'ahead', 'next', 'notnext', 'gap1', 'between', 'notend'].includes(cl.t) || !idx(cl.a)) { errs.push('a malformed clue'); continue; }
    if (['behind', 'ahead', 'next', 'notnext', 'gap1', 'between'].includes(cl.t) && (!idx(cl.b) || cl.b === cl.a)) errs.push('a malformed clue');
    if (cl.t === 'between' && (!idx(cl.c) || cl.c === cl.a || cl.c === cl.b)) errs.push('a malformed clue');
    if (cl.t === 'pos' && !(Number.isInteger(cl.k) && cl.k >= 0 && cl.k < b.n)) errs.push('a malformed clue');
  }
  if (errs.length) return errs;
  const fit = fitting(p.clues);
  if (fit.length !== 1) errs.push(fit.length + ' orders fit the clues (must be exactly 1)');
  else {
    p.clues.forEach((cl, i) => { if (fitting(p.clues.filter((_, j) => j !== i)).length === 1) errs.push('clue ' + (i + 1) + ' is spare'); });
    const broken = p.clues.filter(cl => !ok(cl, p.start)).length;
    if (broken < b.broken) errs.push('the start breaks only ' + broken + ' clues');
  }
  if (p.clues.length < b.clues[0] || p.clues.length > b.clues[1]) errs.push(p.clues.length + ' clues (band ' + b.clues.join('–') + ')');
  if (p.clues.filter(c => DIRECT.includes(c.t)).length > b.direct) errs.push('more than ' + b.direct + ' clue places someone outright');
  if (p.clues.filter(c => SPATIAL.includes(c.t)).length < b.spatial) errs.push('fewer than ' + b.spatial + ' gap or neighbour clues');
  const coats = p.clues.filter(c => c.coat).length; if (coats < b.coats[0] || coats > b.coats[1]) errs.push(coats + ' clues by coat (band ' + b.coats.join('–') + ')');
  return errs;
}
const answer = p => { const f = fitting(p.clues); return f.length === 1 ? f[0] : null; };
const fingerprint = p => { const a = answer(p); return a ? a.map(i => p.people[i].name).join('>') : ''; };
function shuffle(r, a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/* a queue from a seed, or null when the seed's queue fails the gate */
function generate(seed) {
  const r = T.rng(T.hashSeed(seed)), b = BAND, ids = [0, 1, 2, 3, 4, 5];
  const names = shuffle(r, NAMES).slice(0, b.n), coats = shuffle(r, COATS);
  const people = names.map((name, i) => ({ name, coat: coats[i] }));
  const target = shuffle(r, ids);
  const pool = [];
  for (const a of ids) {
    pool.push({ t: 'front', a }, { t: 'back', a }, { t: 'notend', a }, { t: 'pos', a, k: target.indexOf(a) });
    for (const bb of ids) if (bb !== a) {
      pool.push({ t: 'behind', a, b: bb }, { t: 'ahead', a, b: bb });
      if (a < bb) pool.push({ t: 'next', a, b: bb }, { t: 'notnext', a, b: bb }, { t: 'gap1', a, b: bb });
      for (const c of ids) if (c !== a && c !== bb && bb < c) pool.push({ t: 'between', a, b: bb, c });
    }
  }
  let cands = shuffle(r, pool.filter(cl => ok(cl, target)));
  // build up until one order is left, then drop any clue that has become spare
  let chosen = [], live = ALL6;
  for (const cl of cands) {
    if (DIRECT.includes(cl.t) && chosen.some(c => DIRECT.includes(c.t))) continue;
    const nl = live.filter(o => ok(cl, o)); if (nl.length === live.length) continue;
    chosen.push(cl); live = nl; if (live.length === 1) break;
  }
  if (live.length !== 1) return null;
  for (let i = chosen.length - 1; i >= 0; i--) { const rest = chosen.filter((_, j) => j !== i); if (fitting(rest).length === 1) chosen = rest; }
  // two or three clues by coat: the subject of a clue with a person subject
  const order = shuffle(r, chosen.map((_, i) => i)), want = b.coats[0] + Math.floor(r() * (b.coats[1] - b.coats[0] + 1));
  let n = 0; for (const i of order) { if (n >= want) break; chosen[i] = Object.assign({}, chosen[i], { coat: true }); n++; }
  chosen = shuffle(r, chosen);
  let start = null;
  for (let k = 0; k < 50; k++) { const s = shuffle(r, ids); if (chosen.filter(cl => !ok(cl, s)).length >= b.broken) { start = s; break; } }
  if (!start) return null;
  const p = { people, clues: chosen, start };
  if (check(p).length) return null;
  p.seed = seed; return p;
}
module.exports = { NAMES, COATS, BAND, ok, fitting, text, check, answer, fingerprint, generate };
