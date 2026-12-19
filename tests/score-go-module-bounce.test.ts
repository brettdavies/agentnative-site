// A repository whose only distribution is a Go module reaches the sandbox as
// a pm=go spec, which the install table has no command for. The bounce a
// caller reads has to say so, not report an install that failed.

import { describe, expect, test } from 'bun:test';
import { outcomeOf } from '../src/worker/score/core';
import { resolveSpec } from '../src/worker/score/resolve-spec';
import { toAuditError } from '../src/worker/score/response-shape';
import { type ContainerLike, score } from '../src/worker/score/sandbox-exec';
import { stubFetch } from './helpers/stub-fetch';

const EMPTY_HINTS = { by_owner_repo: {} };

const onlyGoProxy = stubFetch((url) =>
  url === 'https://proxy.golang.org/foo/bar/@latest'
    ? Response.json({ Version: 'v0.1.0' })
    : new Response('', { status: 404 }),
);

describe('a discovered Go module the sandbox cannot install', () => {
  test('bounces install_unsupported with pm=go', async () => {
    const resolved = await resolveSpec({ kind: 'github-url', owner: 'foo', repo: 'bar' }, EMPTY_HINTS, {
      fetcher: onlyGoProxy,
    });
    if (!resolved.ok) throw new Error(resolved.error);
    expect(resolved.spec.pm).toBe('go');

    const ran = await score({} as ContainerLike, resolved.spec);
    if (ran.ok) throw new Error('the sandbox has no Go toolchain');

    const outcome = outcomeOf(
      {
        kind: 'do_error',
        error: ran.error,
        details: ran.details,
        spec: resolved.spec,
        resolved_step: resolved.resolved_step ?? null,
      },
      {
        indexes: { registryIndex: { by_slug: {}, by_owner_repo: {} }, hintsIndex: EMPTY_HINTS },
        origin: 'https://anc.dev',
      },
    );
    if (outcome.kind !== 'bounce') throw new Error(outcome.kind);
    expect(toAuditError(outcome.error).error).toMatchObject({ code: 'install_unsupported', pm: 'go' });
  });
});
