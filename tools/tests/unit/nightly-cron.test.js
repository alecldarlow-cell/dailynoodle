// GIVEN the Cloudflare nightly kick (toolchain/nightly-cron/worker.js, 18 Dec 2026)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '../../../toolchain/nightly-cron/worker.js')).href);

test('WHEN a cron fires THEN it asks GitHub to run build-feed.yml on main with the secret token', async () => {
  const { kick } = await load();
  let call;
  const status = await kick({ GH_TOKEN: 't0k' }, 'cron 3 23 * * *', async (url, init) => {
    call = { url, init };
    return { status: 204 };
  });
  assert.equal(status, 204);
  assert.match(call.url, /alecldarlow-cell\/dailynoodle\/actions\/workflows\/build-feed\.yml\/dispatches$/);
  assert.equal(call.init.method, 'POST');
  assert.equal(call.init.headers.authorization, 'Bearer t0k');
  assert.deepEqual(JSON.parse(call.init.body), { ref: 'main' });
});

test('WHEN the secret is missing THEN it throws rather than calling GitHub', async () => {
  const { kick } = await load();
  let called = false;
  await assert.rejects(kick({}, 'x', async () => { called = true; }), /GH_TOKEN/);
  assert.equal(called, false);
});

test('WHEN someone visits the Worker address THEN nothing is started', async () => {
  const mod = await load();
  const res = await mod.default.fetch();
  assert.match(await res.text(), /cron only/);
});
