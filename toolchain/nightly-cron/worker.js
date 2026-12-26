/*
 * Nightly publish kick (18 Dec 2026, Alec). A Cloudflare Worker whose Cron Triggers start the
 * site's "Build feed" workflow just after London midnight, because GitHub's own schedule fires
 * 2-3 hours late. GitHub's schedule stays in build-feed.yml as the backstop.
 *
 * Cloudflare crons are UTC, so it fires at 23:03 UTC (London midnight in BST) and 00:03 UTC
 * (London midnight in GMT); whichever is before London midnight is a no-op, as build-feed.js
 * works out "today" in Europe/London and only commits when feed.json changes. 00:33 UTC is a
 * retry in case GitHub refused the first call.
 *
 * Secret GH_TOKEN (set by Alec in the Cloudflare dashboard, never in this file): a fine-grained
 * GitHub token for alecldarlow-cell/dailynoodle only, permission "Actions: Read and write".
 * Deployed by pasting this file into the Worker "dailynoodle-nightly" (SITE.md › Publishing).
 */
const URL =
  'https://api.github.com/repos/alecldarlow-cell/dailynoodle/actions/workflows/build-feed.yml/dispatches';

export async function kick(env, reason, fetcher = fetch) {
  if (!env || !env.GH_TOKEN) throw new Error('GH_TOKEN secret is not set');
  const res = await fetcher(URL, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.GH_TOKEN}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'dailynoodle-nightly-cron',
    },
    body: JSON.stringify({ ref: 'main' }),
  });
  // 204 = started. 401/403 = token missing, wrong or expired: the GitHub schedule still publishes.
  console.log(`${reason}: GitHub answered ${res.status}`);
  return res.status;
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(kick(env, `cron ${event.cron}`));
  },
  // A plain visit only says what this is; it starts nothing, so the address can't be abused.
  async fetch() {
    return new Response('Daily Noodle nightly publish kick (cron only).\n', {
      headers: { 'content-type': 'text/plain' },
    });
  },
};
