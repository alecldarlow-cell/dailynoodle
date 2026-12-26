'use strict';
// What a #dnmove= link may bring (5 Dec 2026, security review): saves, streaks, Lab answers and
// the tracker id; never a sign-in session or a setting. dn-track.js's link handler and
// dn-board.js's moveLink, run as shipped in a VM with a fake localStorage.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

const ROOT = path.join(__dirname, '../../..');
const SRC = fs.readFileSync(path.join(ROOT, 'dn-track.js'), 'utf8');
const start = SRC.indexOf("(function () {\n  'use strict';\n  var TAG = '#dnmove=';");
const end = SRC.indexOf('\n(function () {', start + 10);
const MOVE = SRC.slice(start, end);
const b64 = o => Buffer.from(JSON.stringify(o), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const AID = '11111111-1111-4111-8111-111111111111', PID = '22222222-2222-4222-8222-222222222222';

function open(link, here = {}) {
  const data = new Map(Object.entries(here));
  let reloaded = false;
  const ctx = { localStorage: { getItem: k => data.has(k) ? data.get(k) : null, setItem: (k, v) => data.set(k, String(v)) },
    location: { hash: link, pathname: '/board.html', search: '', reload: () => { reloaded = true; } },
    history: { replaceState: () => {} }, atob: s => Buffer.from(s, 'base64').toString('binary'), escape, decodeURIComponent, Date };
  ctx.window = ctx;
  vm.runInNewContext(MOVE, ctx);
  return { data, reloaded: () => reloaded };
}

test('LINK-KEYS-01: GIVEN a player\'s own link WHEN it is opened on a fresh browser THEN saves, streaks, Lab answers, tracker id and leagues arrive', () => {
  assert.ok(start > 0 && end > start, 'found the move/import block in dn-track.js');
  const d = { 'digi-mini-v1': '{"v":1,"done":{"M1":{"s":40}}}', 'digi-mini-streak': '{"streak":2,"last":"2026-12-04","dates":["2026-12-03","2026-12-04"]}',
    'digi-yarn-v1': '{"best":7}', 'noodle-lab-votes-v1': '{"tilt":true}', 'lk_meta_v3': '{"a":1}', 'digi.aid': AID };
  const r = open('#dnmove=' + b64({ v: 1, d, b: { pid: PID, cur: 'ABCD2345', leagues: [{ code: 'ABCD2345', name: 'Family', nick: 'Jake' }] }, h: '' }));
  for (const k of Object.keys(d)) assert.equal(r.data.get(k), d[k], k);
  assert.equal(JSON.parse(r.data.get('noodle-board-v1')).pid, PID);
  assert.equal(r.reloaded(), true);
});

test('LINK-KEYS-02: GIVEN a crafted link WHEN it is opened THEN no sign-in session, setting or other key is written', () => {
  const bad = { 'noodle-sync-auth': '{"access_token":"x","refresh_token":"y"}', 'noodle-sync-last': '1', 'digi.optout': '1', 'digi.sid': 'z',
    'noodle-board-v1': '{"pid":"' + PID + '"}', 'noodle-board-hidden-v1': '{}', 'noodle-lab-voter': AID, 'anything': '1', '__proto__x': '1',
    'digi-mini-v1': { not: 'a string' }, 'digi.aid': 'not-an-id', 'DIGI-MINI-v1': '{}' };
  const r = open('#dnmove=' + b64({ v: 1, d: Object.assign({ 'digi-path-v1': '{"v":1}' }, bad), h: '' }));
  assert.deepEqual([...r.data.keys()], ['digi-path-v1']);
});

test('LINK-KEYS-03: GIVEN a signed-in browser WHEN any link is opened THEN its session is untouched', () => {
  const mine = '{"access_token":"mine","refresh_token":"mine"}';
  const r = open('#dnmove=' + b64({ v: 1, d: { 'noodle-sync-auth': '{"access_token":"theirs","user":{"id":"u"}}' }, h: '' }), { 'noodle-sync-auth': mine });
  assert.equal(r.data.get('noodle-sync-auth'), mine);
});

test('LINK-KEYS-04: GIVEN a signed-in player WHEN their link is made THEN it carries saves but never the session or device notes', () => {
  const store = new Map(Object.entries({ 'digi-mini-v1': '{"v":1}', 'digi-yarn-v1': '{"best":7}', 'noodle-lab-votes-v1': '{"tilt":true}',
    'noodle-sync-auth': '{"access_token":"secret","refresh_token":"secret"}', 'noodle-sync-last': '1', 'noodle-lab-voter': AID,
    'noodle-board-hidden-v1': '{}', 'noodle-getapp-v1': '{}', 'digi.aid': AID,
    'noodle-board-v1': JSON.stringify({ pid: PID, leagues: [{ code: 'ABCD2345', name: 'Family', nick: 'Jake' }], cur: 'ABCD2345' }) }));
  const keys = () => [...store.keys()];
  const ls = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k),
    key: i => keys()[i] === undefined ? null : keys()[i], get length() { return store.size; } };
  const ctx = { localStorage: ls, location: { search: '', pathname: '/board.html', hash: '', origin: 'https://dailynoodle.co.uk' }, navigator: { userAgent: '' },
    document: { addEventListener() {}, getElementById: () => null, querySelector: () => null, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }), documentElement: {}, readyState: 'loading' },
    btoa: s => Buffer.from(s, 'binary').toString('base64'), atob: s => Buffer.from(s, 'base64').toString('binary'),
    unescape, escape, encodeURIComponent, decodeURIComponent, fetch: () => Promise.reject(new Error('offline')), setTimeout, clearTimeout, Date, Intl, crypto: globalThis.crypto, console };
  ctx.window = ctx; ctx.self = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'dn-core.js'), 'utf8') + '\n' + fs.readFileSync(path.join(ROOT, 'dn-board.js'), 'utf8'), ctx);
  const link = ctx.noodleBoard.moveLink();
  const p = JSON.parse(Buffer.from(link.split('#dnmove=')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  assert.deepEqual(Object.keys(p.d).sort(), ['digi-mini-v1', 'digi-yarn-v1', 'digi.aid', 'noodle-lab-votes-v1']);
  assert.ok(!link.includes(Buffer.from('secret').toString('base64').slice(0, 6)) && !JSON.stringify(p).includes('secret'));
  assert.equal(p.b.pid, PID);
});
