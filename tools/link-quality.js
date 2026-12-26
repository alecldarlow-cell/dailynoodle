/* tools/link-quality.js — Link quality rules R8 and R9 (puzzle quality review, 28 Nov 2026; agreed by Alec).
   Back-test on 36 played Links: passing Links won 79%, failing 48%; catches 13 of 14 days under 40% won.
   Used by build-link-batch.js gateBatch (so link-reedit.js too). Review: Claude Project doc
   claude/puzzle-quality-review-part2-2026-11-28.md. */
'use strict';
// Rules:
//  R8  The hardest group (rank 4) holds at most one decoy tile, unless the hardest group is a
//      famous closed set that is itself the way in (allow-list, checked by eye).
//  R9  At least one of the other three groups is clean: no decoy from outside looks like it
//      belongs, so it has exactly four candidates and can be found first with certainty.
// A "decoy" is a traps[] entry: {tile, not} = a tile that looks like it belongs to group `not`.
// Famous closed sets that players proved were a way in (won 78-90%). Checked by eye before adding:
// Wombles (60%) and TV Gladiators (25%) were closed sets but not famous enough.
// Alec, 28 Nov 2026: also Classic Monopoly tokens, Thomas the Tank Engine characters, Dad's Army
// characters and In The Twelve Days of Christmas (not Quidditch positions).
const CLOSED_SETS = new Set(["santa's reindeer", 'spice girls', 'the wind in the willows',
  'classic monopoly tokens', 'thomas the tank engine characters', "dad's army characters",
  'in the twelve days of christmas']);

function linkQuality(p, closed = CLOSED_SETS) {
  const groups = [...p.groups].sort((a, b) => a.rank - b.rank);
  const hardest = groups[groups.length - 1];
  const traps = p.traps || [];
  const inHardest = traps.filter((t) => hardest.members.includes(t.tile));
  const pointedAt = new Set(traps.map((t) => t.not));
  const clean = groups.slice(0, -1).filter((g) => !pointedAt.has(g.name));
  const closedSet = closed.has(hardest.name.trim().toLowerCase());
  const reasons = [];
  if (!closedSet) { // a famous closed set as the hardest group is itself the way in
    if (inHardest.length > 1)
      reasons.push(`${inHardest.length} decoys in the hardest group (${inHardest.map((t) => t.tile).join(', ')})`);
    if (clean.length === 0) reasons.push('no clean group to find first');
  }
  return { ok: reasons.length === 0, reasons, decoysInHardest: inHardest.length, cleanGroups: clean.length,
           traps: traps.length, closedSet, hardest: hardest.name };
}
module.exports = { linkQuality, CLOSED_SETS };

if (require.main === module) {
  const rows = JSON.parse(require('fs').readFileSync(process.argv[2]));
  const out = rows.map((r) => ({ date: r.date, id: r.data.id, file: r.file, ...linkQuality(r.data) }));
  require('fs').writeFileSync(process.argv[3], JSON.stringify(out));
  console.log(out.length, 'checked', out.filter((o) => !o.ok).length, 'fail');
}
