import { describe, expect, test } from 'bun:test';
import { CliCacheUnavailableError } from '../src/worker/score/cache';
import type { DiscoveryHintsIndex, RegistryIndex } from '../src/worker/score/registry-lookup';
import {
  deriveShareBinary,
  lookupRegistry,
  lookupScorecard,
  resolveCuratedSlug,
  SHARE_URL_BINARY_RE,
} from '../src/worker/score/registry-lookup';
import type { ValidatedInput } from '../src/worker/score/validate';
import { ANC_VERSION, SPEC_VERSION } from '../src/worker/spec-version.gen';

const REGISTRY: RegistryIndex = {
  by_slug: {
    ripgrep: { name: 'ripgrep', binary: 'rg', install: 'brew install ripgrep', repo: 'BurntSushi/ripgrep' },
  },
  by_owner_repo: {
    'BurntSushi/ripgrep': {
      name: 'ripgrep',
      binary: 'rg',
      install: 'brew install ripgrep',
      repo: 'BurntSushi/ripgrep',
    },
  },
};

const HINTS: DiscoveryHintsIndex = {
  by_owner_repo: {
    'Aider-AI/aider': { pm: 'pip', package: 'aider-chat', binary: 'aider', note: 'foo' },
  },
};

describe('lookupRegistry', () => {
  test('slug input → registry hit by_slug', () => {
    const input: ValidatedInput = { kind: 'slug', slug: 'ripgrep' };
    const r = lookupRegistry(input, REGISTRY, HINTS);
    expect(r.kind).toBe('registry');
    if (r.kind === 'registry') expect(r.entry.name).toBe('ripgrep');
  });

  test('slug input not in registry → miss', () => {
    const input: ValidatedInput = { kind: 'slug', slug: 'not-a-real-tool' };
    expect(lookupRegistry(input, REGISTRY, HINTS).kind).toBe('miss');
  });

  test('github-url input → registry hit by_owner_repo', () => {
    const input: ValidatedInput = { kind: 'github-url', owner: 'BurntSushi', repo: 'ripgrep' };
    const r = lookupRegistry(input, REGISTRY, HINTS);
    expect(r.kind).toBe('registry');
  });

  test('github-url, registry miss, hint hit → kind: hint', () => {
    const input: ValidatedInput = { kind: 'github-url', owner: 'Aider-AI', repo: 'aider' };
    const r = lookupRegistry(input, REGISTRY, HINTS);
    expect(r.kind).toBe('hint');
    if (r.kind === 'hint') {
      expect(r.hint.pm).toBe('pip');
      expect(r.hint.package).toBe('aider-chat');
      expect(r.hint.binary).toBe('aider');
    }
  });

  test('github-url with case-mismatched owner/repo → still hits hint (case-insensitive)', () => {
    const input: ValidatedInput = { kind: 'github-url', owner: 'aider-ai', repo: 'AIDER' };
    const r = lookupRegistry(input, REGISTRY, HINTS);
    expect(r.kind).toBe('hint');
  });

  test('github-url with case-mismatched owner/repo → still hits registry (case-insensitive)', () => {
    const input: ValidatedInput = { kind: 'github-url', owner: 'burntsushi', repo: 'RIPGREP' };
    const r = lookupRegistry(input, REGISTRY, HINTS);
    expect(r.kind).toBe('registry');
  });

  test('github-url, registry AND hints miss → miss', () => {
    const input: ValidatedInput = { kind: 'github-url', owner: 'totally', repo: 'unknown' };
    expect(lookupRegistry(input, REGISTRY, HINTS).kind).toBe('miss');
  });

  test('install-command with curated binary → registry hit (cross-check by spec.binary)', () => {
    // `cargo install ripgrep` parses to binary='ripgrep'. The curated
    // by_slug map has ripgrep, so this should hit registry, not fall
    // through to the cache + live path. Catches the bat-shaped class of
    // install-command-resolving-to-curated-tool inputs that previously
    // paid sandbox cost for a tool already audited.
    const input: ValidatedInput = {
      kind: 'install-command',
      spec: { pm: 'cargo-binstall', package: 'ripgrep', binary: 'ripgrep' },
    };
    const r = lookupRegistry(input, REGISTRY, HINTS);
    expect(r.kind).toBe('registry');
    if (r.kind === 'registry') {
      expect(r.entry.name).toBe('ripgrep');
      expect(r.entry.binary).toBe('rg'); // curated entry's actual binary, not the parser's binary
    }
  });

  test('a slug or install-command binary naming an inherited object property → miss', () => {
    const slug: ValidatedInput = { kind: 'slug', slug: 'constructor' };
    expect(lookupRegistry(slug, REGISTRY, HINTS).kind).toBe('miss');
    const install: ValidatedInput = {
      kind: 'install-command',
      spec: { pm: 'brew', package: 'constructor', binary: 'constructor' },
    };
    expect(lookupRegistry(install, REGISTRY, HINTS).kind).toBe('miss');
    expect(resolveCuratedSlug('constructor', REGISTRY)).toBeNull();
  });

  test('install-command with non-curated binary → miss (live path)', () => {
    const input: ValidatedInput = {
      kind: 'install-command',
      spec: { pm: 'brew', package: 'obscure-tool', binary: 'obscure-tool' },
    };
    expect(lookupRegistry(input, REGISTRY, HINTS).kind).toBe('miss');
  });

  test('install-command binary-alias edge case (cargo install <binary-not-package>) → miss', () => {
    // Typing `cargo install rg` (the binary name, not the cargo package
    // name 'ripgrep') makes the parser report binary='rg'. by_slug has
    // 'ripgrep' but not 'rg' (rg is curated under tool.binary, not
    // tool.name). Documented edge case — falls through to live path.
    const input: ValidatedInput = {
      kind: 'install-command',
      spec: { pm: 'cargo-binstall', package: 'rg', binary: 'rg' },
    };
    expect(lookupRegistry(input, REGISTRY, HINTS).kind).toBe('miss');
  });

  test('unknown input → miss', () => {
    const input: ValidatedInput = { kind: 'unknown', error: 'unrecognized_input' };
    expect(lookupRegistry(input, REGISTRY, HINTS).kind).toBe('miss');
  });

  test('order: registry beats hint for the same owner/repo (committed scorecards win)', () => {
    const registry: RegistryIndex = {
      by_slug: {},
      by_owner_repo: {
        'foo/bar': { name: 'foo', binary: 'foo', install: 'brew install foo' },
      },
    };
    const hints: DiscoveryHintsIndex = {
      by_owner_repo: {
        'foo/bar': { pm: 'pip', package: 'foo-different', binary: 'foo' },
      },
    };
    const input: ValidatedInput = { kind: 'github-url', owner: 'foo', repo: 'bar' };
    const r = lookupRegistry(input, registry, hints);
    expect(r.kind).toBe('registry');
  });
});

describe('deriveShareBinary — branch-aware', () => {
  test('github-url WITHOUT branch + matching hint → binary derived from hint', () => {
    const input: ValidatedInput = { kind: 'github-url', owner: 'Aider-AI', repo: 'aider' };
    expect(deriveShareBinary(input, HINTS)).toBe('aider');
  });

  test('github-url WITH branch returns null (branch-scoped scores are one-off, no share URL)', () => {
    // /score/live/<binary> is keyed by binary alone. Returning a share
    // URL for a branch-scoped score would clobber the default-branch
    // scorecard at the same key on subsequent lookups. The branch
    // request returns inline; the user keeps the scorecard, can't
    // bookmark a branch-scoped URL today.
    const input: ValidatedInput = { kind: 'github-url', owner: 'Aider-AI', repo: 'aider', branch: 'main' };
    expect(deriveShareBinary(input, HINTS)).toBeNull();
  });

  test('install-command kind passes through unchanged (no branch concept)', () => {
    const input: ValidatedInput = {
      kind: 'install-command',
      spec: { pm: 'pip', package: 'black', binary: 'black' },
    };
    expect(deriveShareBinary(input, HINTS)).toBe('black');
  });

  test('install-command with slug-incompatible binary (uppercase) → null', () => {
    // Defense in depth — install-command parser doesn't normalize case,
    // so a hypothetical paste like `pip install MyTool` (where the
    // package == binary == 'MyTool') must not mint a URL the
    // /score/live/<binary> route refuses to serve.
    const input: ValidatedInput = {
      kind: 'install-command',
      spec: { pm: 'pip', package: 'MyTool', binary: 'MyTool' },
    };
    expect(deriveShareBinary(input, HINTS)).toBeNull();
  });

  test('hint with slug-incompatible binary → null', () => {
    // Hints are author-curated, but the same slug-shape gate applies so
    // a typo in src/data/hints/ can't bypass the route's regex.
    const hints: DiscoveryHintsIndex = {
      by_owner_repo: { 'foo/bar': { pm: 'pip', package: 'foo', binary: 'My_Tool' } },
    };
    const input: ValidatedInput = { kind: 'github-url', owner: 'foo', repo: 'bar' };
    expect(deriveShareBinary(input, hints)).toBeNull();
  });
});

describe('SHARE_URL_BINARY_RE — invariant', () => {
  test('pins the pre-discovery cache-key slug shape', () => {
    // A hint or install-command binary becomes an R2 key only when it has
    // this shape, so the source string is pinned and a drift fails loudly.
    expect(SHARE_URL_BINARY_RE.source).toBe('^[a-z0-9][a-z0-9-]{0,63}$');
  });
});

// ---------------------------------------------------------------------------
// A binary key never names a branch record: a slash marks the branch family.
// ---------------------------------------------------------------------------

describe('cache-tier keys never alias a branch record', () => {
  test('an install command whose package name carries a slash reads no record', async () => {
    const stored = new Map<string, string>([
      [
        `scores/o/r@feature/${SPEC_VERSION}.json`,
        JSON.stringify({
          spec_version: SPEC_VERSION,
          anc_version: ANC_VERSION,
          tool_version: '',
          source_sha: 'f'.repeat(40),
          scorecard: {},
        }),
      ],
    ]);
    const env = {
      ASSETS: { fetch: async () => new Response('{}', { status: 200 }) } as unknown as Fetcher,
      SCORE_CACHE: {
        async get(key: string) {
          const raw = stored.get(key);
          return raw === undefined ? null : { json: async () => JSON.parse(raw) };
        },
        async delete() {},
      } as unknown as R2Bucket,
    };
    const input: ValidatedInput = {
      kind: 'install-command',
      spec: { pm: 'brew', package: 'o/r@feature', binary: 'o/r@feature' },
    };
    const result = await lookupScorecard(
      input,
      env,
      { by_slug: {}, by_owner_repo: {} },
      { by_owner_repo: {} },
      {
        specVersion: SPEC_VERSION,
      },
    );
    expect(result.kind).toBe('miss');
  });
});

// A record R2 could not read is not a record that does not exist: a miss here
// sends get_scorecard to `found: false` and score_cli to a metered re-audit.
describe('an unreadable cache-tier record', () => {
  test('is unavailable, never a miss, and the record is left in place', async () => {
    const key = `scores/somelib/${SPEC_VERSION}.json`;
    const stored = new Map<string, string>([
      [
        key,
        JSON.stringify({ spec_version: SPEC_VERSION, anc_version: ANC_VERSION, tool_version: '1.0.0', scorecard: {} }),
      ],
    ]);
    const env = {
      ASSETS: { fetch: async () => new Response('{}', { status: 200 }) } as unknown as Fetcher,
      SCORE_CACHE: {
        async get(k: string) {
          if (!stored.has(k)) return null;
          return {
            json: async () => {
              throw new TypeError('Network connection lost.');
            },
          };
        },
        async delete(k: string) {
          stored.delete(k);
        },
      } as unknown as R2Bucket,
    };
    const input: ValidatedInput = {
      kind: 'install-command',
      spec: { pm: 'npm', package: 'somelib', binary: 'somelib' },
    };
    const lookup = lookupScorecard(
      input,
      env,
      { by_slug: {}, by_owner_repo: {} },
      { by_owner_repo: {} },
      { specVersion: SPEC_VERSION },
    );
    await expect(lookup).rejects.toBeInstanceOf(CliCacheUnavailableError);
    expect(stored.has(key)).toBe(true);
  });
});
