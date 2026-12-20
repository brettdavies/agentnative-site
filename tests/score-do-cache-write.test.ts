// DO-side R2 cache-write contract.
//
// Plan U7 (docs/plans/2026-04-28-002-feat-live-scoring-cf-sandbox-plan.md
// "U7 Approach", post-success cache write bullet). After a successful
// `Sandbox.score()`, the DO writes to SCORE_CACHE so the next request
// for the same binary short-circuits at the handler's cache tier.
//
// The cache write fires inside `Sandbox.fetch()` via the exported
// `writeCacheBestEffort()` helper. Testing that helper directly pins
// the same contract without the workerd-shim cost of instantiating a
// Sandbox class. The helper carries every precondition (binding present,
// tool version extractable) and every failure-handling guarantee
// (R2 write failure logged but not surfaced) that fetch() relies on.

import { describe, expect, test } from 'bun:test';
import { buildCliEnvelope } from '../src/shared/audit-envelope';
import { cliRunEnvelope, readCliTier, runCliAudit, validateCliInput } from '../src/worker/score/core';
import type { InstallSpec } from '../src/worker/score/discover-binary';
import { extractToolVersion, type ScoreSandboxEnv, writeCacheBestEffort } from '../src/worker/score/do';
import { fetchDefaultBranch } from '../src/worker/score/github-accessibility';
import { ANC_VERSION, SPEC_VERSION } from '../src/worker/spec-version.gen';
import { fakeRender, siteEnv } from './helpers/og-site-fakes';

// ---------------------------------------------------------------------------
// R2 stub mirroring the cache.ts test stub
// ---------------------------------------------------------------------------

type Recorded = { key: string; value: string };

function makeR2Stub(opts: { throwOnPut?: boolean } = {}) {
  const writes: Recorded[] = [];
  const env: ScoreSandboxEnv = {
    ASSETS: { fetch: async () => new Response('not used') } as unknown as Fetcher,
    SCORE_CACHE: {
      async put(key: string, value: unknown) {
        if (opts.throwOnPut) throw new Error('r2_put_failed');
        writes.push({ key, value: typeof value === 'string' ? value : String(value) });
      },
      async get() {
        return null;
      },
      async delete() {
        // no-op for write tests
      },
    } as unknown as R2Bucket,
  };
  return { env, writes };
}

const SPEC: InstallSpec = { pm: 'npm', package: 'cowsay', binary: 'cowsay' };

const SCORECARD_WITH_VERSION = {
  schema_version: '0.5',
  tool: { name: 'cowsay', version: '1.6.0' },
  score: { value: 88 },
};

// ---------------------------------------------------------------------------
// extractToolVersion
// ---------------------------------------------------------------------------

describe('extractToolVersion', () => {
  test('returns scorecard.tool.version when present', () => {
    expect(extractToolVersion(SCORECARD_WITH_VERSION)).toBe('1.6.0');
  });

  test('null scorecard → null', () => {
    expect(extractToolVersion(null)).toBeNull();
  });

  test('missing tool field → null', () => {
    expect(extractToolVersion({ schema_version: '0.5' })).toBeNull();
  });

  test('missing tool.version field → null', () => {
    expect(extractToolVersion({ tool: { name: 'cowsay' } })).toBeNull();
  });

  test('empty-string tool.version → null (refusal-to-cache-half-state precondition)', () => {
    expect(extractToolVersion({ tool: { name: 'cowsay', version: '' } })).toBeNull();
  });

  test('non-string tool.version → null', () => {
    expect(extractToolVersion({ tool: { version: 1 } })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// writeCacheBestEffort — precondition guards
// ---------------------------------------------------------------------------

describe('writeCacheBestEffort — preconditions', () => {
  test('no SCORE_CACHE binding → skips write silently (no throw, no log-as-error)', async () => {
    const env: ScoreSandboxEnv = {
      ASSETS: { fetch: async () => new Response('') } as unknown as Fetcher,
      // SCORE_CACHE intentionally absent — matches the optional binding
      // shape on ScoreSandboxEnv (DO test envs without R2 wired up).
    };
    await writeCacheBestEffort(env, SPEC, { scorecard: SCORECARD_WITH_VERSION, anc_version: ANC_VERSION });
    // No assertion possible on the side-effect; the contract is "does
    // not throw and does not crash". Reaching the next line is the test.
  });

  test('scorecard missing tool.version → skips write (refusal-to-cache-half-state)', async () => {
    const { env, writes } = makeR2Stub();
    await writeCacheBestEffort(env, SPEC, {
      scorecard: { schema_version: '0.5', tool: { name: 'cowsay' } },
      anc_version: ANC_VERSION,
    });
    expect(writes).toHaveLength(0);
  });

  test('null scorecard → skips write', async () => {
    const { env, writes } = makeR2Stub();
    await writeCacheBestEffort(env, SPEC, { scorecard: null, anc_version: ANC_VERSION });
    expect(writes).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// writeCacheBestEffort — happy path
// ---------------------------------------------------------------------------

describe('writeCacheBestEffort — happy path', () => {
  test('writes the canonical scores/{binary}/{SPEC_VERSION}.json key', async () => {
    const { env, writes } = makeR2Stub();
    await writeCacheBestEffort(env, SPEC, { scorecard: SCORECARD_WITH_VERSION, anc_version: ANC_VERSION });
    expect(writes).toHaveLength(1);
    // SPEC_VERSION as the partition slot — handoff Decision 2 + gotcha 3
    // in .context/handoffs/2026-05-19-001-feat-live-scoring-cf-sandbox.md.
    // The expectation tracks SPEC_VERSION via the gen.ts import so it
    // moves automatically when the spec advances.
    expect(writes[0].key).toBe(`scores/cowsay/${SPEC_VERSION}.json`);
  });

  test('payload carries spec_version, anc_version, tool_version, scorecard', async () => {
    const { env, writes } = makeR2Stub();
    await writeCacheBestEffort(env, SPEC, { scorecard: SCORECARD_WITH_VERSION, anc_version: ANC_VERSION });
    expect(writes).toHaveLength(1);
    const parsed = JSON.parse(writes[0].value) as {
      spec_version: string;
      anc_version: string;
      tool_version: string;
      scorecard: { tool: { name: string } };
    };
    expect(parsed.spec_version).toBe(SPEC_VERSION);
    expect(parsed.anc_version).toBe(ANC_VERSION);
    expect(parsed.tool_version).toBe('1.6.0');
    expect(parsed.scorecard.tool.name).toBe('cowsay');
  });

  test('the record keeps the package identity the run installed from', async () => {
    const { env, writes } = makeR2Stub();
    await writeCacheBestEffort(env, SPEC, { scorecard: SCORECARD_WITH_VERSION, anc_version: ANC_VERSION });
    const parsed = JSON.parse(writes[0].value) as { install?: unknown };
    expect(parsed.install).toEqual({ pm: 'npm', package: 'cowsay' });
  });

  test('the install identity is the manager and package only, not the rest of the spec', async () => {
    const { env, writes } = makeR2Stub();
    const spec = { ...SPEC, audit_profile: 'cli-tool' } as InstallSpec;
    await writeCacheBestEffort(env, spec, { scorecard: SCORECARD_WITH_VERSION, anc_version: ANC_VERSION });
    const parsed = JSON.parse(writes[0].value) as { install?: unknown };
    expect(parsed.install).toEqual({ pm: 'npm', package: 'cowsay' });
  });

  test('a direct download writes no install identity', async () => {
    const { env, writes } = makeR2Stub();
    const direct: InstallSpec = { pm: 'direct', url: 'https://x.example/cowsay.tar.gz', binary: 'cowsay' };
    await writeCacheBestEffort(env, direct, { scorecard: SCORECARD_WITH_VERSION, anc_version: ANC_VERSION });
    expect(writes).toHaveLength(1);
    expect(Object.keys(JSON.parse(writes[0].value))).not.toContain('install');
  });

  test('a source clone writes no install identity', async () => {
    const { env, writes } = makeR2Stub();
    const clone: InstallSpec = { pm: 'git-clone', owner: 'o', repo: 'r', branch: 'feature', binary: 'r' };
    await writeCacheBestEffort(
      env,
      clone,
      { scorecard: { tool: { name: 'r' } }, anc_version: ANC_VERSION, source_sha: 'abc1234' },
      undefined,
      undefined,
      async () => null,
    );
    expect(writes).toHaveLength(1);
    expect(Object.keys(JSON.parse(writes[0].value))).not.toContain('install');
  });

  test('different binaries write to different cache keys (no aliasing)', async () => {
    const { env, writes } = makeR2Stub();
    await writeCacheBestEffort(env, SPEC, { scorecard: SCORECARD_WITH_VERSION, anc_version: ANC_VERSION });
    await writeCacheBestEffort(
      env,
      { pm: 'cargo-binstall', package: 'ripgrep', binary: 'rg' },
      { scorecard: { tool: { name: 'ripgrep', version: '15.1.0' } }, anc_version: ANC_VERSION },
    );
    expect(writes.map((w) => w.key)).toEqual([`scores/cowsay/${SPEC_VERSION}.json`, `scores/rg/${SPEC_VERSION}.json`]);
  });

  test('parser-driven binary derivation does not alias to curated slug (cargo binstall ripgrep → scores/ripgrep/...)', async () => {
    // parse-install.ts maps `cargo binstall ripgrep` to binary='ripgrep'
    // (package name), NOT to the registry's curated 'rg'. So an
    // install-command POST writes under `scores/ripgrep/...` while a
    // curated-registry POST for slug=ripgrep would (if it were live-
    // scored, which it isn't because the registry path short-circuits)
    // write under `scores/rg/...`. The two never alias. This pin
    // captures the design choice so a future parser change that
    // "normalizes" package→binary surfaces here.
    const { env, writes } = makeR2Stub();
    await writeCacheBestEffort(
      env,
      { pm: 'cargo-binstall', package: 'ripgrep', binary: 'ripgrep' },
      { scorecard: { tool: { name: 'ripgrep', version: '15.1.0' } }, anc_version: ANC_VERSION },
    );
    expect(writes[0].key).toBe(`scores/ripgrep/${SPEC_VERSION}.json`);
    expect(writes[0].key).not.toBe(`scores/rg/${SPEC_VERSION}.json`);
  });
});

// ---------------------------------------------------------------------------
// writeCacheBestEffort — failure isolation
// ---------------------------------------------------------------------------

describe('writeCacheBestEffort — failure isolation', () => {
  test('R2 put failure is swallowed (best-effort write contract)', async () => {
    const { env } = makeR2Stub({ throwOnPut: true });
    // Must not throw — the caller (Sandbox.fetch) MUST return the user's
    // score regardless of whether the cache write landed.
    await writeCacheBestEffort(env, SPEC, { scorecard: SCORECARD_WITH_VERSION, anc_version: ANC_VERSION });
  });
});

// ---------------------------------------------------------------------------
// render request
// ---------------------------------------------------------------------------

describe('writeCacheBestEffort — render request', () => {
  test('a written scorecard asks the render Worker for its clip; a failed write asks for none', async () => {
    const render = fakeRender();
    const scored = { ...SCORECARD_WITH_VERSION, badge: { score_pct: 88 } };
    await writeCacheBestEffort(siteEnv({ render, ogVideo: 'true' }), SPEC, {
      scorecard: scored,
      anc_version: ANC_VERSION,
    });
    expect(render.calls).toEqual([
      {
        method: 'request',
        inputs: expect.objectContaining({ target: 'cowsay', key: expect.stringContaining('-t1.6.0-') }),
      },
    ]);

    const failedRender = fakeRender();
    const { env: failing } = makeR2Stub({ throwOnPut: true });
    await writeCacheBestEffort({ ...failing, RENDER: failedRender, OG_VIDEO_ENABLED: 'true' }, SPEC, {
      scorecard: scored,
      anc_version: ANC_VERSION,
    });
    expect(failedRender.calls).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// writeCacheBestEffort — errored audits
// ---------------------------------------------------------------------------

describe('writeCacheBestEffort — errored audits', () => {
  const errored = { ...SCORECARD_WITH_VERSION, badge: { score_pct: 88 }, summary: { error: 2 } };

  test('a scorecard that reports an errored audit is not written, purged, or rendered', async () => {
    const { env, writes } = makeR2Stub();
    const purged: string[][] = [];
    const render = fakeRender();
    await writeCacheBestEffort(
      { ...env, RENDER: render, OG_VIDEO_ENABLED: 'true' },
      SPEC,
      { scorecard: errored, anc_version: ANC_VERSION },
      async (tags) => {
        purged.push(tags);
      },
    );
    expect(writes).toHaveLength(0);
    expect(purged).toEqual([]);
    expect(render.calls).toEqual([]);
  });

  test('a branch run that reports an errored audit is not written either', async () => {
    const { env, writes } = makeR2Stub();
    const branch: InstallSpec = { pm: 'git-clone', owner: 'o', repo: 'r', branch: 'feature', binary: 'r' };
    await writeCacheBestEffort(env, branch, { scorecard: errored, anc_version: ANC_VERSION, source_sha: 'abc1234' });
    expect(writes).toHaveLength(0);
  });

  test('the cache write and the envelope agree on which runs have a page', async () => {
    for (const scorecard of [SCORECARD_WITH_VERSION, errored]) {
      const { env, writes } = makeR2Stub();
      await writeCacheBestEffort(env, SPEC, { scorecard, anc_version: ANC_VERSION });
      const envelope = buildCliEnvelope({
        tier: 'live',
        target: 'cowsay',
        record: { spec_version: SPEC_VERSION, anc_version: ANC_VERSION, tool_version: '1.6.0', scorecard },
        registry: { by_slug: {} },
        origin: 'https://staging.example',
      });
      expect(envelope.scorecard_url !== null).toBe(writes.length === 1);
    }
  });

  test('a scorecard whose error count is zero is written', async () => {
    const { env, writes } = makeR2Stub();
    await writeCacheBestEffort(env, SPEC, {
      scorecard: { ...SCORECARD_WITH_VERSION, summary: { error: 0 } },
      anc_version: ANC_VERSION,
    });
    expect(writes).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// fetchDefaultBranch
// ---------------------------------------------------------------------------

describe('fetchDefaultBranch', () => {
  const OID = 'a'.repeat(40);
  const answering = (body: BodyInit | null, init: ResponseInit = {}) =>
    (async () => new Response(body, init)) as unknown as typeof fetch;

  test('returns the branch HEAD points at, from one ls-refs POST that follows no redirect', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(`0051${OID} HEAD symref-target:refs/heads/trunk\n0000`);
    }) as unknown as typeof fetch;
    expect(await fetchDefaultBranch('cli', 'cli', { fetcher })).toBe('trunk');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://github.com/cli/cli.git/git-upload-pack');
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.redirect).toBe('manual');
    expect(calls[0].init.body).toBe(
      '0014command=ls-refs\n0017object-format=sha1\n0001000csymrefs\n0014ref-prefix HEAD\n0000',
    );
    expect((calls[0].init.headers as Record<string, string>)['Git-Protocol']).toBe('version=2');
  });

  test('any other answer is null', async () => {
    const answers: Array<[string, ResponseInit]> = [
      ['Repository not found.', { status: 401 }],
      ['', { status: 500 }],
      ['', { status: 429 }],
      [`0032${OID} HEAD\n0000`, {}],
      ['<html>not a pack result</html>', {}],
    ];
    for (const [body, init] of answers) {
      expect(await fetchDefaultBranch('o', 'r', { fetcher: answering(body, init) })).toBeNull();
    }
    expect(await fetchDefaultBranch('o', 'r', { fetcher: answering(null, { status: 301 }) })).toBeNull();
  });

  test('a thrown request or a timeout is null', async () => {
    const thrown = (async () => {
      throw new Error('network');
    }) as unknown as typeof fetch;
    expect(await fetchDefaultBranch('o', 'r', { fetcher: thrown })).toBeNull();
    const hung = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })) as unknown as typeof fetch;
    expect(await fetchDefaultBranch('o', 'r', { fetcher: hung, timeoutMs: 5 })).toBeNull();
  });

  test('stops reading a body that never ends', async () => {
    const chunk = new TextEncoder().encode('x'.repeat(256));
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(chunk);
      },
    });
    expect(await fetchDefaultBranch('o', 'r', { fetcher: answering(endless) })).toBeNull();
  });

  test('a slug that could leave the path is null and sends nothing', async () => {
    let called = false;
    const fetcher = (async () => {
      called = true;
      return new Response('');
    }) as unknown as typeof fetch;
    expect(await fetchDefaultBranch('o/../x', 'r', { fetcher })).toBeNull();
    expect(await fetchDefaultBranch('o', 'r/../x', { fetcher })).toBeNull();
    expect(called).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// writeCacheBestEffort — default branch
// ---------------------------------------------------------------------------

describe('writeCacheBestEffort — default branch', () => {
  const BRANCH: InstallSpec = { pm: 'git-clone', owner: 'o', repo: 'r', branch: 'main', binary: 'r' };
  const VALUE = { scorecard: SCORECARD_WITH_VERSION, anc_version: ANC_VERSION, source_sha: 'abc1234' };

  test('a branch record names the default branch GitHub reported', async () => {
    const { env, writes } = makeR2Stub();
    const asked: string[] = [];
    await writeCacheBestEffort(env, BRANCH, VALUE, undefined, undefined, async (owner, repo) => {
      asked.push(`${owner}/${repo}`);
      return 'main';
    });
    expect(asked).toEqual(['o/r']);
    expect(JSON.parse(writes[0].value).default_branch).toBe('main');
  });

  test('a failed lookup still writes the record, without the field', async () => {
    const { env, writes } = makeR2Stub();
    await writeCacheBestEffort(env, BRANCH, VALUE, undefined, undefined, async () => null);
    expect(writes).toHaveLength(1);
    expect(JSON.parse(writes[0].value)).not.toHaveProperty('default_branch');
  });

  test('nothing the audit returns can set the field', async () => {
    const { env, writes } = makeR2Stub();
    const claiming = {
      ...VALUE,
      default_branch: 'main',
      scorecard: { ...SCORECARD_WITH_VERSION, default_branch: 'main' },
    };
    await writeCacheBestEffort(env, BRANCH, claiming, undefined, undefined, async () => null);
    expect(JSON.parse(writes[0].value)).not.toHaveProperty('default_branch');
  });

  test('a run that is not branch-scoped makes no lookup', async () => {
    const { env, writes } = makeR2Stub();
    let asked = false;
    await writeCacheBestEffort(
      env,
      SPEC,
      { scorecard: SCORECARD_WITH_VERSION, anc_version: ANC_VERSION },
      undefined,
      undefined,
      async () => {
        asked = true;
        return 'main';
      },
    );
    expect(asked).toBe(false);
    expect(JSON.parse(writes[0].value)).not.toHaveProperty('default_branch');
  });
});

// ---------------------------------------------------------------------------
// A scoped package's record, read back by the command whose run wrote it
// ---------------------------------------------------------------------------

describe('a scoped install command reads the record its own run wrote', () => {
  const ORIGIN = 'https://anc.dev';
  const INDEXES = { registryIndex: { by_slug: {}, by_owner_repo: {} }, hintsIndex: { by_owner_repo: {} } };
  // The package declares `hono`, so the scorecard names that and not the package.
  const SCORECARD = { schema_version: '0.5', tool: { name: 'hono', binary: 'hono', version: '1.0.0' } };

  async function written(command: string) {
    const validated = validateCliInput(command, INDEXES);
    if (validated.kind !== 'install-command') throw new Error(`not an install command: ${command}`);
    let dispatched = 0;
    const env = {
      ...siteEnv(),
      SCORE: {
        idFromName: (name: string) => name,
        get: () => ({
          fetch: async () => {
            dispatched += 1;
            return new Response(JSON.stringify({ scorecard: SCORECARD, anc_version: ANC_VERSION }));
          },
        }),
      } as unknown as DurableObjectNamespace,
    };
    await writeCacheBestEffort(env, validated.spec, { scorecard: SCORECARD, anc_version: ANC_VERSION });
    const run = cliRunEnvelope({
      tier: 'live',
      spec: validated.spec,
      scorecard: SCORECARD,
      ancVersion: ANC_VERSION,
      registry: INDEXES.registryIndex,
      origin: ORIGIN,
    });
    return { env, validated, run, dispatched: () => dispatched };
  }

  test.each([
    ['npm install -g @hono/cli', '@hono/cli'],
    ['npm i -g @hono/cli@1.0.0', '@hono/cli@1.0.0'],
    ['bun add -g @hono/cli', '@hono/cli'],
  ])('%s: the unmetered tier hits, and links the page the run linked', async (command, target) => {
    const { env, validated, run } = await written(command);
    expect(env.SCORE_CACHE.objects.has(`scores/${target}/${SPEC_VERSION}.json`)).toBe(true);

    const tier = await readCliTier(env, validated, INDEXES, { origin: ORIGIN, skipCache: false });

    expect(tier.kind).toBe('cache');
    if (tier.kind !== 'cache') return;
    expect(tier.envelope.target).toBe(target);
    expect(tier.envelope.scorecard_url).toBe(run.scorecard_url);
  });

  test('the post-discovery tier hits too, so no run is dispatched', async () => {
    const { env, validated, dispatched } = await written('npm install -g @hono/cli');

    const outcome = await runCliAudit({
      env,
      validated,
      indexes: INDEXES,
      inputHash: 'hash',
      origin: ORIGIN,
      skipCachePost: false,
    });

    expect(outcome.kind).toBe('cache');
    expect(dispatched()).toBe(0);
  });
});
