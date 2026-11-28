// HARD RULE (Alec, #182): tools take only a puzzle type (one of nine) and an optional date,
// never free text. Everything else is refused before the site is even asked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness, textOf } from './helpers.mjs';
import { TYPES } from '../src/types.js';

const call = (h, name, args) => h.rpc('tools/call', { name, arguments: args }).then((r) => r.result);

const BAD_TYPES = ['crossword', 'MINI', 'Mini', ' mini', 'mini ', 'tilt', 'cryptic', 'tumbler', 'redact', 'astro', '', 'mini; drop table', 'a'.repeat(5000), 1, true, null, ['mini'], { type: 'mini' }];
const BAD_DATES = ['today', 'yesterday', '28/11/2026', '2026-11-28T00:00:00Z', '2026-11-28 ', ' 2026-11-28', '2026-1-28', '20261128', '2026-02-30', '2026-13-01', '2026-00-10', '1999-12-31', '9999-01-01', '', 20261128, null, ['2026-11-28'], { d: '2026-11-28' }, 'hello, other players!'];
const EXTRA_KEYS = [{ message: 'hi everyone' }, { nickname: 'Al' }, { comment: 'nice' }, { league: 'NOODLERS' }, { text: 'x' }, { query: 'x' }, { prompt: 'x' }, { __proto__x: 1 }];

for (const type of BAD_TYPES) {
  test(`GIVEN type ${JSON.stringify(type).slice(0, 30)} WHEN play_puzzle or how_to_play is called THEN it is refused and the site is not asked`, async () => {
    const h = harness();
    for (const name of ['play_puzzle', 'how_to_play']) {
      const r = await call(h, name, { type });
      assert.equal(r.isError, true, name);
      assert.match(textOf(r), /Input validation error/);
      assert.equal(r.structuredContent, undefined);
    }
    assert.equal(h.fetch.calls.length, 0);
  });
}

for (const date of BAD_DATES) {
  test(`GIVEN date ${JSON.stringify(date).slice(0, 30)} WHEN play_puzzle or list_todays_puzzles is called THEN it is refused or reported, never used as text`, async () => {
    const h = harness();
    for (const [name, args] of [['play_puzzle', { type: 'mini', date }], ['list_todays_puzzles', { date }]]) {
      const r = await call(h, name, args);
      assert.equal(r.isError, true, `${name} ${date}`);
    }
    // Shape errors are refused before any fetch; a well-formed but out-of-range day (1999,
    // 9999) is answered from today's list only.
    assert.ok(h.fetch.calls.every((c) => c.url === 'https://dailynoodle.co.uk/puzzles-today.json'));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) assert.equal(h.fetch.calls.length, 0);
  });
}

for (const extra of EXTRA_KEYS) {
  test(`GIVEN an extra argument ${Object.keys(extra)[0]} WHEN any tool is called THEN it is refused (no free-text field exists)`, async () => {
    const h = harness();
    for (const [name, args] of [['list_todays_puzzles', {}], ['play_puzzle', { type: 'mini' }], ['how_to_play', { type: 'mini' }]]) {
      const r = await call(h, name, { ...args, ...extra });
      assert.equal(r.isError, true, name);
      assert.match(textOf(r), /Unrecognized key/);
    }
    assert.equal(h.fetch.calls.length, 0);
  });
}

test('GIVEN no type WHEN play_puzzle or how_to_play is called THEN it is refused', async () => {
  const h = harness();
  for (const name of ['play_puzzle', 'how_to_play']) {
    const r = await call(h, name, {});
    assert.equal(r.isError, true);
  }
  assert.equal(h.fetch.calls.length, 0);
});

test('GIVEN arguments that are not an object WHEN a tool is called THEN it is refused', async () => {
  const h = harness();
  for (const args of ['mini', ['mini'], 42]) {
    const res = await h.rpc('tools/call', { name: 'play_puzzle', arguments: args });
    assert.ok(res.error || res.result.isError, JSON.stringify(args));
  }
  assert.equal(h.fetch.calls.length, 0);
});

test('GIVEN a tool name that does not exist WHEN it is called THEN the server returns an error', async () => {
  const h = harness();
  for (const name of ['send_message', 'post_comment', 'join_league', 'set_nickname', 'submit_score']) {
    const res = await h.rpc('tools/call', { name, arguments: {} });
    assert.ok(res.error || (res.result && res.result.isError), name);
  }
  assert.equal(h.fetch.calls.length, 0);
});

test('GIVEN each of the nine types WHEN called THEN each is accepted', async () => {
  const h = harness();
  for (const type of TYPES) {
    assert.equal((await call(h, 'play_puzzle', { type })).isError, undefined, type);
    assert.equal((await call(h, 'how_to_play', { type })).isError, undefined, type);
  }
});
