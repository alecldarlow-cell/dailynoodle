// fetch for the Cloudflare Worker build. The server's site client (src/site.js) asks for
// credentials: 'omit' and redirect: 'error', which Deno and browsers accept but Workers' fetch
// throws on, so every tool call failed with "could not reach the site" (28 Nov 2026). This keeps
// the same rules on Workers: a Worker's subrequest never carries cookies, so credentials is
// dropped, and redirect: 'error' becomes 'manual' plus a check that refuses any redirect.
export function workerFetch(doFetch = (...args) => fetch(...args)) {
  return async (input, init = {}) => {
    const { credentials, redirect, ...rest } = init; // eslint-disable-line no-unused-vars
    const refuseRedirects = redirect === 'error';
    const res = await doFetch(input, refuseRedirects ? { ...rest, redirect: 'manual' } : (redirect ? { ...rest, redirect } : rest));
    if (refuseRedirects && res.status >= 300 && res.status < 400) {
      throw new TypeError(`redirect refused (${res.status})`);
    }
    return res;
  };
}
