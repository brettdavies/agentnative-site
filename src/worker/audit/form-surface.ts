// Which client sent a POST /api/score: the site's own audit page or progress
// page, or another client. The pages post with `fetch` from the site's own
// origin, and a browser sends `Sec-Fetch-Site: same-origin` and an `Origin`
// equal to the request's own origin on every such call. A script sends neither
// unless it writes them itself, so the label says which page sent the request
// and nothing is gated on it. Only the label leaves this function.
//
// The module imports nothing at run time, so the browser suite can apply it
// to the headers a real browser sent.

import type { AnswerSurface } from '../telemetry/view-tally';

export type FormSurface = Exclude<AnswerSurface, 'mcp'>;

export function formSurface(request: { headers: Headers; url: string }): FormSurface {
  if (request.headers.get('sec-fetch-site') === 'same-origin') return 'webapp';
  const origin = request.headers.get('origin');
  return origin !== null && origin === new URL(request.url).origin ? 'webapp' : 'api';
}
