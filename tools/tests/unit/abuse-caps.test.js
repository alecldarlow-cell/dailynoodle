'use strict';
// Abuse caps (5 Dec 2026, security review): toolchain/sql/2026-12-05-abuse-caps.sql on a
// disposable PGlite database, over the real board migrations. Never a real project.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { boardDb } = require('../board-db');

const SQL = fs.readFileSync(path.join(__dirname, '../../../toolchain/sql/2026-12-05-abuse-caps.sql'), 'utf8');
const A = '00000000-0000-4000-8000-0000000000a1', S = '00000000-0000-4000-8000-0000000000b1';
const uuid = i => '00000000-0000-4000-8000-' + String(i).padStart(12, '0');

async function db(limits = {}) {
  const d = await boardDb();
  await d.exec(`
    drop table public.events;
    create table public.events (id bigserial primary key, occurred_at timestamptz not null default now(), anon_id uuid, session_id uuid,
      section text, event text, item_path text, props jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    create table insights.lab_votes (voter text not null, type text not null, vote boolean not null, source text not null,
      at timestamptz not null default now(), first_at timestamptz not null default now(), primary key (voter, type));
    create table insights.app_errors (id bigserial primary key, at timestamptz not null default now(), kind text, message text, stack text,
      screen text, version text, update_id text, platform text);`);
  await d.exec(SQL);
  await d.exec(SQL); // safe to re-run
  if (Object.keys(limits).length) await d.query(`update board.settings set value = value || $1::jsonb where key = 'limits'`, [JSON.stringify(limits)]);
  return d;
}
const from = (d, ip) => d.query(`select set_config('request.headers', $1, false)`, [JSON.stringify({ 'cf-connecting-ip': ip })]);
const batch = n => JSON.stringify(Array.from({ length: n }, () => ({ a: A, s: S, sec: 'puzzles', ev: 'page_view', p: 'puzzles.html' })));
const log = async (d, n) => (await d.query(`select public.log_events($1::jsonb) v`, [batch(n)])).rows[0].v;
const count = async (d, t) => Number((await d.query(`select count(*) c from ${t}`)).rows[0].c);

test('ABUSE-CAPS-01: GIVEN the migration WHEN the limits are read THEN the four caps sit with the league limits and existing ones are kept', async () => {
  const d = await db();
  try {
    const l = (await d.query(`select value from board.settings where key = 'limits'`)).rows[0].value;
    assert.equal(l.ip_events_hour, 600); assert.equal(l.site_events_hour, 10000);
    assert.equal(l.ip_vote_hour, 30); assert.equal(l.ip_apperr_hour, 60);
    assert.ok(l.league_size > 0, 'league limits untouched');
  } finally { await d.close(); }
});

test('ABUSE-CAPS-02: GIVEN one address at its hourly cap WHEN it logs more THEN the batch is dropped whole, and another address still logs', async () => {
  const d = await db({ ip_events_hour: 60 });
  try {
    await from(d, '203.0.113.1');
    assert.equal(await log(d, 25), 25);
    assert.equal(await log(d, 25), 25);
    assert.equal(await log(d, 25), 0, '75 would pass 60: nothing kept');
    assert.equal(await log(d, 10), 10, 'a batch that still fits is kept');
    assert.equal(await log(d, 1), 0);
    await from(d, '203.0.113.2');
    assert.equal(await log(d, 25), 25);
    assert.equal(await count(d, 'public.events'), 85);
  } finally { await d.close(); }
});

test('ABUSE-CAPS-03: GIVEN the whole site at its hourly cap WHEN a new address logs THEN nothing is kept; an hour later it is', async () => {
  const d = await db({ ip_events_hour: 50, site_events_hour: 60 });
  try {
    await from(d, '203.0.113.1'); assert.equal(await log(d, 25), 25);
    await from(d, '203.0.113.2'); assert.equal(await log(d, 25), 25);
    await from(d, '203.0.113.3'); assert.equal(await log(d, 25), 0);
    await d.exec(`update board.rate set hour = hour - interval '1 hour'`);
    assert.equal(await log(d, 25), 25);
  } finally { await d.close(); }
});

test('ABUSE-CAPS-04: GIVEN ordinary play WHEN events are logged THEN validation is as before and no address is stored', async () => {
  const d = await db();
  try {
    await from(d, '203.0.113.9');
    const mixed = JSON.stringify([{ a: A, s: S, sec: 'puzzles', ev: 'puzzle_end', p: 'reports/x.html', x: { secs: 40 } }, { a: 'nope', s: S, sec: 'puzzles', ev: 'page_view' }]);
    assert.equal((await d.query(`select public.log_events($1::jsonb) v`, [mixed])).rows[0].v, 1);
    assert.equal(await log(d, 0), 0);
    await assert.rejects(() => d.query(`select public.log_events($1::jsonb)`, [batch(26)]), /bad batch/);
    const r = (await d.query(`select ip_hash, action, n from board.rate`)).rows;
    assert.equal(r.length, 1); assert.equal(r[0].action, 'events'); assert.equal(r[0].n, 2, 'counted before validation');
    assert.match(r[0].ip_hash, /^[0-9a-f]{64}$/);
    // 21 Dec 2026: was !ip_hash.includes('203'), which a random hex hash fails about 1 time in 70 (it blocked a
    // deploy). The claim is that the address itself is stored nowhere: its dotted form can't appear in hex by chance.
    const stored = JSON.stringify((await d.query(`select * from board.rate`)).rows) + JSON.stringify((await d.query(`select * from public.events`)).rows);
    assert.ok(!stored.includes('203.0.113'), 'the address is not stored');
  } finally { await d.close(); }
});

test('ABUSE-CAPS-05: GIVEN one address WHEN it casts votes as many devices THEN only its hourly allowance counts, and others can still vote', async () => {
  const d = await db({ ip_vote_hour: 3 });
  const vote = async i => (await d.query(`select public.lab_vote($1, 'tilt', true, 'web') v`, [uuid(i)])).rows[0].v;
  try {
    await from(d, '203.0.113.1');
    assert.deepEqual([await vote(1), await vote(2), await vote(3), await vote(4)], [true, true, true, false]);
    assert.equal((await d.query(`select public.lab_vote($1, 'mini', true, 'web') v`, [uuid(9)])).rows[0].v, false, 'bad input costs nothing');
    await from(d, '203.0.113.2');
    assert.equal(await vote(5), true);
    assert.equal(await count(d, 'insights.lab_votes'), 4);
  } finally { await d.close(); }
});

test('ABUSE-CAPS-06: GIVEN one address WHEN it floods the app error log THEN it is capped and another address still reports', async () => {
  const d = await db({ ip_apperr_hour: 2 });
  const err = async () => (await d.query(`select public.log_app_error($1::jsonb) v`, [JSON.stringify({ kind: 'fatal', message: 'boom' })])).rows[0].v;
  try {
    await from(d, '203.0.113.1');
    assert.deepEqual([await err(), await err(), await err()], [true, true, false]);
    await from(d, '203.0.113.2');
    assert.equal(await err(), true);
    assert.equal(await count(d, 'insights.app_errors'), 3);
  } finally { await d.close(); }
});

test('ABUSE-CAPS-07: GIVEN the counters WHEN a visitor or signed-in player asks for them THEN they are refused', async () => {
  const d = await db();
  try {
    for (const role of ['anon', 'authenticated']) {
      await assert.rejects(() => d.transaction(async tx => { await tx.exec(`set local role ${role}`); await tx.query(`select * from board.rate`); }), /permission denied/);
      await assert.rejects(() => d.transaction(async tx => { await tx.exec(`set local role ${role}`); await tx.query(`select board.throttle('events', 1, 1, 1)`); }), /permission denied/);
    }
  } finally { await d.close(); }
});
