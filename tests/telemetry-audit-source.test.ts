// The link a digest line and a per-audit email print for what an audit was run
// against: the site, the repository, or the page the tool's own scorecard links.

import { beforeEach, describe, expect, test } from 'bun:test';
import { _resetRegistryIndexCache } from '../src/worker/score/registry-lookup';
import { SPEC_VERSION } from '../src/worker/spec-version.gen';
import { type AuditSourceInput, auditSourceLink } from '../src/worker/telemetry/audit-source';
import { withLogCapture } from './helpers/log-capture';
import { fakeSourceBindings } from './helpers/view-tally-state';

const recordKey = (target: string) => `scores/${target}/${SPEC_VERSION}.json`;
const recordWith = (install?: { pm: string; package: string }) => ({
  spec_version: SPEC_VERSION,
  anc_version: '0.5.0',
  tool_version: '1.0.0',
  ...(install ? { install } : {}),
  scorecard: {},
});

const entry = (overrides: Record<string, unknown>) => ({
  name: 'tool',
  binary: 'tool',
  install: 'brew install tool',
  anc_version: '0.3.0',
  scorecard_url: '/score/tool',
  ...overrides,
});

const registryOf = (...entries: Array<ReturnType<typeof entry>>) => ({
  by_slug: Object.fromEntries(entries.map((e) => [e.name, e])),
  by_owner_repo: {},
});

const cli = (target: string, saved = true): AuditSourceInput => ({ lane: 'cli', target, saved });

beforeEach(() => _resetRegistryIndexCache());

describe('auditSourceLink: what needs no read', () => {
  test('a website target links its site', async () => {
    const { reads, ...env } = fakeSourceBindings();
    expect(await auditSourceLink(env, { lane: 'web', target: 'example.com', saved: false })).toBe(
      'https://example.com',
    );
    expect(await auditSourceLink(env, { lane: 'web', target: 'example.com:8443', saved: true })).toBe(
      'https://example.com:8443',
    );
    expect(reads).toEqual([]);
  });

  test('a CLI branch target links the repository its target names', async () => {
    const { reads, ...env } = fakeSourceBindings();
    expect(await auditSourceLink(env, cli('owner/tool@feat/x'))).toBe('https://github.com/owner/tool');
    expect(reads).toEqual([]);
  });

  test('a target the classifier refuses, or one on the other lane, links nothing', async () => {
    const { reads, ...env } = fakeSourceBindings();
    expect(await auditSourceLink(env, { lane: 'web', target: 'not a site', saved: false })).toBeNull();
    expect(await auditSourceLink(env, { lane: 'web', target: 'grex', saved: true })).toBeNull();
    expect(await auditSourceLink(env, cli('example.com'))).toBeNull();
    expect(await auditSourceLink(env, cli('owner/repo@'))).toBeNull();
    expect(await auditSourceLink(env, cli('x'.repeat(129)))).toBeNull();
    expect(reads).toEqual([]);
  });
});

describe('auditSourceLink: a curated tool', () => {
  test('links its repository, ahead of a stored record', async () => {
    const registry = registryOf(entry({ name: 'ripgrep', binary: 'rg', repo: 'BurntSushi/ripgrep' }));
    const { reads, ...env } = fakeSourceBindings({
      registry,
      records: { [recordKey('ripgrep')]: recordWith({ pm: 'cargo-binstall', package: 'ripgrep' }) },
    });
    expect(await auditSourceLink(env, cli('ripgrep'))).toBe('https://github.com/BurntSushi/ripgrep');
    expect(await auditSourceLink(env, cli('rg'))).toBe('https://github.com/BurntSushi/ripgrep');
    expect(reads).toEqual([]);
  });

  test('links its homepage when it has no repository, and nothing when it has neither', async () => {
    const registry = registryOf(
      entry({ name: 'home', binary: 'home', url: 'https://home.example/' }),
      entry({ name: 'bare', binary: 'bare' }),
    );
    const { reads, ...env } = fakeSourceBindings({
      registry,
      records: { [recordKey('bare')]: recordWith({ pm: 'cargo-binstall', package: 'bare' }) },
    });
    expect(await auditSourceLink(env, cli('home'))).toBe('https://home.example/');
    expect(await auditSourceLink(env, cli('bare'))).toBeNull();
    expect(reads).toEqual([]);
  });

  test('an entry with no committed scorecard owns no page, so its binary reads the stored record', async () => {
    const registry = registryOf(entry({ name: 'meta', binary: 'meta', repo: 'owner/meta', scorecard_url: undefined }));
    const { reads, ...env } = fakeSourceBindings({
      registry,
      records: { [recordKey('meta')]: recordWith({ pm: 'cargo-binstall', package: 'meta' }) },
    });
    expect(await auditSourceLink(env, cli('meta'))).toBe('https://crates.io/crates/meta');
    expect(reads).toEqual([recordKey('meta')]);
  });
});

describe('auditSourceLink: the stored record', () => {
  test.each([
    ['cargo-binstall', 'grex', 'https://crates.io/crates/grex'],
    ['npm', '@scope/pkg', 'https://www.npmjs.com/package/@scope/pkg'],
    ['pip', 'httpie', 'https://pypi.org/project/httpie/'],
    ['brew', 'jq', 'https://formulae.brew.sh/formula/jq'],
  ])('a %s install of %s links %s', async (pm, pkg, url) => {
    const { reads, ...env } = fakeSourceBindings({
      records: { [recordKey('grex')]: recordWith({ pm, package: pkg }) },
    });
    expect(await auditSourceLink(env, cli('grex'))).toBe(url);
    expect(reads).toEqual([recordKey('grex')]);
  });

  test('a package name that is not a bare name links nothing', async () => {
    const { reads, ...env } = fakeSourceBindings({
      records: { [recordKey('grex')]: recordWith({ pm: 'cargo-binstall', package: 'grex@1.2.3' }) },
    });
    expect(await auditSourceLink(env, cli('grex'))).toBeNull();
    expect(reads).toEqual([recordKey('grex')]);
  });

  test('a record without install, a missing record and an unreadable bucket link nothing', async () => {
    expect(
      await auditSourceLink(fakeSourceBindings({ records: { [recordKey('grex')]: recordWith() } }), cli('grex')),
    ).toBeNull();
    expect(await auditSourceLink(fakeSourceBindings({ records: {} }), cli('grex'))).toBeNull();
    const { result } = await withLogCapture(() =>
      auditSourceLink(fakeSourceBindings({ failReads: true }), cli('grex')),
    );
    expect(result).toBeNull();
  });

  test('a run that saved nothing reads no record', async () => {
    const { reads, ...env } = fakeSourceBindings({
      records: { [recordKey('grex')]: recordWith({ pm: 'cargo-binstall', package: 'grex' }) },
    });
    expect(await auditSourceLink(env, cli('grex', false))).toBeNull();
    expect(reads).toEqual([]);
  });

  test('an unreadable registry links nothing and does not throw', async () => {
    const { reads, ...env } = fakeSourceBindings({ registryFails: true });
    expect(await auditSourceLink(env, cli('grex'))).toBeNull();
    expect(reads).toEqual([]);
  });
});
