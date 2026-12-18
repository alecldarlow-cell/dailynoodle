'use strict';
// Event archive and retention (18 Dec 2026): toolchain/sql/2026-12-18-events-archive.sql on a
// disposable PGlite database. Never a real project.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

const SQL = fs.readFileSync(path.join(__dirname, '../../../toolchain/sql/2026-12-18-events-archive.sql'), 'utf8');
const HOSTING = `
  create role anon; create role authenticated;
  create schema insights;
  create table public.events (id bigserial primary key, occurred_at timestamptz not null default now(), anon_id uuid,
    session_id uuid, user_id uuid, section text, event text, item_path text, props jsonb, schema_v smallint);
  create table public.daily_stats (day date, section text, event text, item_path text, events int, browsers int,
    primary key (day, section, event, item_path));`;
const uuid = i => '00000000-0000-4000-8000-' + String(i).padStart(12, '0');

async function db() {
  const d = new PGlite();
  await d.exec(`set timezone = 'UTC';`);
  await d.exec(HOSTING);
  await d.exec(SQL);
  await d.exec(SQL); // safe to re-run
  return d;
}
// n events in the UTC month starting `month` (YYYY-MM-01), spread over its first days
async function seed(d, month, n) {
  for (let i = 0; i < n; i++)
    await d.query(`insert into public.events (occurred_at, anon_id, section, event, item_path)
                   values ($1::date + make_interval(days => $2, hours => 12), $3, 'puzzles', 'page_view', 'puzzles.html')`,
      [month, i % 5, uuid(i % 3)]);
}
const count = async (d, month) => Number((await d.query(
  `select count(*) c from public.events where occurred_at >= $1::date and occurred_at < $1::date + interval '1 month'`, [month])).rows[0].c);
const receipt = (d, month, rows) => d.query(
  `insert into insights.events_archive (month, rows, sha256, asset) values ($1::date, $2, 'x', $3)`, [month, rows, month.slice(0, 7) + '.csv.gz']);
const on = (d, keep = 12) => d.query(`update insights.events_retention set prune_enabled = true, keep_months = $1`, [keep]);
// a fixed clock, 18 Dec 2027 12:00 UTC; months back from it as YYYY-MM-01
const NOW = '2027-12-18T12:00:00Z';
const run = d => d.query(`select public.roll_up_old_events($1::timestamptz)`, [NOW]);
async function monthsAgo(d, k) {
  return (await d.query(`select to_char(date_trunc('month', $2::timestamptz) - make_interval(months => $1), 'YYYY-MM-DD') m`, [k, NOW])).rows[0].m;
}

test('EVENTS-ARCHIVE-01: GIVEN the migration THEN retention is 12 months with deletion switched off', async () => {
  const d = await db();
  try {
    const r = (await d.query(`select keep_months, prune_enabled from insights.events_retention`)).rows;
    assert.deepEqual(r, [{ keep_months: 12, prune_enabled: false }]);
  } finally { await d.close(); }
});

test('EVENTS-ARCHIVE-02: GIVEN an archived month whose last day is 12 months old but the switch off WHEN the job runs THEN nothing is deleted', async () => {
  const d = await db();
  try {
    const m13 = await monthsAgo(d, 13);   // Nov 2026, ended 1 Dec 2026, more than 12 months before 18 Dec 2027
    await seed(d, m13, 6); await receipt(d, m13, 6);
    await d.query(`select public.roll_up_old_events($1::timestamptz)`, ['2027-12-01T06:00:00Z']); // before the 13-month backstop reaches it
    assert.equal(await count(d, m13), 6);
  } finally { await d.close(); }
});

test('EVENTS-ARCHIVE-03: GIVEN the switch on WHEN an archived month is past 12 months and its count matches THEN it becomes daily totals', async () => {
  const d = await db();
  try {
    const m13 = await monthsAgo(d, 13);
    await seed(d, m13, 6); await receipt(d, m13, 6); await on(d);
    await d.query(`select public.roll_up_old_events($1::timestamptz)`, ['2027-12-01T06:00:00Z']);
    assert.equal(await count(d, m13), 0);
    const s = (await d.query(`select sum(events)::int e from public.daily_stats`)).rows[0].e;
    assert.equal(s, 6, 'every deleted row is counted in the totals');
  } finally { await d.close(); }
});

test('EVENTS-ARCHIVE-04: GIVEN the switch on WHEN a month has no receipt, or its count differs from the receipt THEN its rows stay', async () => {
  const d = await db();
  try {
    const m13 = await monthsAgo(d, 13);
    const early = d2 => d2.query(`select public.roll_up_old_events($1::timestamptz)`, ['2027-12-01T06:00:00Z']);
    await seed(d, m13, 6); await on(d);
    await early(d);
    assert.equal(await count(d, m13), 6, 'no receipt: kept');
    await receipt(d, m13, 5);
    await early(d);
    assert.equal(await count(d, m13), 6, 'archive has fewer rows than live: kept');
  } finally { await d.close(); }
});

test('EVENTS-ARCHIVE-05: GIVEN the switch on WHEN an archived month ends less than 12 months ago THEN it stays', async () => {
  const d = await db();
  try {
    const m11 = await monthsAgo(d, 12), m1 = await monthsAgo(d, 1); // Dec 2026 ended 1 Jan 2027: under 12 months
    await seed(d, m11, 4); await receipt(d, m11, 4);
    await seed(d, m1, 3); await receipt(d, m1, 3); await on(d);
    await run(d);
    assert.equal(await count(d, m11), 4);
    assert.equal(await count(d, m1), 3);
  } finally { await d.close(); }
});

test('EVENTS-ARCHIVE-06: GIVEN rows older than 13 months with no receipt and the switch off THEN the privacy backstop still reduces them', async () => {
  const d = await db();
  try {
    const m15 = await monthsAgo(d, 15);
    await seed(d, m15, 5);
    await run(d);
    assert.equal(await count(d, m15), 0);
    assert.equal((await d.query(`select sum(events)::int e from public.daily_stats`)).rows[0].e, 5);
  } finally { await d.close(); }
});

test('EVENTS-ARCHIVE-07: GIVEN live and archived months WHEN status is read THEN each live month shows its live and archived counts', async () => {
  const d = await db();
  try {
    const a = (await d.query(`select to_char(date_trunc('month', now()) - interval '2 months', 'YYYY-MM-DD') m`)).rows[0].m;
    const b = (await d.query(`select to_char(date_trunc('month', now()) - interval '1 month', 'YYYY-MM-DD') m`)).rows[0].m;
    await seed(d, a, 3); await receipt(d, a, 3); await seed(d, b, 2);
    const s = (await d.query(`select public.events_archive_status() s`)).rows[0].s;
    assert.equal(s.retention.keep_months, 12);
    assert.deepEqual(s.months.map(m => [m.month, m.live_rows, m.archived_rows]), [[a, 3, 3], [b, 2, null]]);
  } finally { await d.close(); }
});

test('EVENTS-ARCHIVE-08: GIVEN the tables WHEN a visitor role reads them THEN it is refused', async () => {
  const d = await db();
  try {
    await assert.rejects(d.query(`set role anon; select * from insights.events_archive;`));
  } finally { await d.close(); }
});
