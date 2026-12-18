// scripts/ops/export-anc-dev-config.sh turns live Cloudflare state for the anc.dev zone into files that are committed.
// Its contract is what it leaves out: every output is built from named fields, so a credential, an identifier, a
// sitekey, another project's widget, or a field the API adds later never reaches the repo. A stand-in `curl` on PATH
// serves fixtures that carry tripwire values, and the script runs from a copy in a temp tree so it cannot touch the
// committed export.

import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACCOUNT, cleanupExportRuns, type ExportRun, runExportScript, TOKEN } from './helpers/export-script';

const ZONE_ID = 'aaaaaaaabbbbbbbbccccccccdddddddd';
const HEX = '0123456789abcdef0123456789abcdef';
const SETTING_IDS = [
  'always_use_https',
  'automatic_https_rewrites',
  'brotli',
  'browser_cache_ttl',
  'early_hints',
  'http3',
  '0rtt',
  'min_tls_version',
  'security_header',
  'security_level',
  'ssl',
  'tls_1_3',
];
const EXPORT_FILES = ['bot-management.json', 'dns.json', 'turnstile.json', 'zone-settings.json'];

type Fixtures = Record<'zones' | 'dns' | 'dnssec' | 'settings' | 'bot' | 'widgets', unknown>;

function page(result: unknown[]): unknown {
  return {
    success: true,
    errors: [],
    result,
    result_info: { count: result.length, page: 1, per_page: 100, total_count: result.length },
  };
}

function dnsRecord(fields: Record<string, unknown>): Record<string, unknown> {
  return {
    id: HEX,
    zone_id: ZONE_ID,
    zone_name: 'anc.dev',
    ttl: 1,
    proxied: false,
    comment: null,
    tags: ['TRIPWIRE-tag'],
    created_on: '2026-06-23T10:00:00Z',
    modified_on: '2026-06-23T10:00:00Z',
    tripwire: 'TRIPWIRE-record',
    ...fields,
  };
}

function settingValue(id: string): unknown {
  if (id === 'security_header') {
    return {
      strict_transport_security: {
        enabled: false,
        max_age: 0,
        include_subdomains: false,
        preload: false,
        nosniff: false,
        tripwire: 'TRIPWIRE-hsts',
      },
    };
  }
  if (id === 'min_tls_version') return '1.2';
  if (id === 'brotli' || id === 'early_hints') return 'on';
  return 'off';
}

function fixtures(): Fixtures {
  return {
    zones: page([
      { id: HEX, name: 'other.example', tripwire: 'TRIPWIRE-other-zone' },
      { id: ZONE_ID, name: 'anc.dev', account: { id: HEX, name: 'TRIPWIRE-account' }, name_servers: ['TRIPWIRE-ns'] },
    ]),
    dns: page([
      dnsRecord({
        type: 'MX',
        name: 'bounce.anc.dev',
        content: 'route2.mx.example',
        priority: 20,
        meta: { email_routing: true },
      }),
      dnsRecord({
        type: 'MX',
        name: 'bounce.anc.dev',
        content: 'route1.mx.example',
        priority: 10,
        meta: { email_routing: true },
      }),
      dnsRecord({ type: 'AAAA', name: 'anc.dev', content: '100::', proxied: true, meta: { origin_worker_id: HEX } }),
      dnsRecord({
        type: 'SVCB',
        name: '_mcp._agents.anc.dev',
        content: '1 anc.dev. alpn=h2 port=443',
        comment: 'dns-aid',
      }),
      dnsRecord({ type: 'TXT', name: 'anc.dev', content: '"v=spf1 -all"', comment: 'mail policy' }),
      dnsRecord({ type: 'TXT', name: 'selector._domainkey.anc.dev', content: `"v=DKIM1; p=${HEX}"`, meta: {} }),
    ]),
    dnssec: {
      success: true,
      errors: [],
      result: { status: 'active', ds: 'TRIPWIRE-ds', public_key: 'TRIPWIRE-public-key', key_tag: 1 },
    },
    settings: {
      success: true,
      errors: [],
      result: [
        ...SETTING_IDS.map((id) => ({
          id,
          value: settingValue(id),
          editable: true,
          modified_on: '2026-12-15T14:55:00Z',
        })),
        { id: 'unlisted_setting', value: 'TRIPWIRE-setting', editable: true },
      ],
    },
    bot: {
      success: true,
      errors: [],
      result: {
        fight_mode: false,
        ai_bots_protection: 'disabled',
        crawler_protection: 'disabled',
        is_robots_txt_managed: false,
        tripwire: 'TRIPWIRE-bot',
        using_latest_model: true,
      },
    },
    widgets: page([
      {
        name: 'other project - prod',
        sitekey: '0x4AAAAAAA-TRIPWIRE-other',
        secret: 'TRIPWIRE-other-secret',
        mode: 'managed',
        domains: ['other.example'],
      },
      {
        name: 'anc.dev - prod',
        sitekey: '0x4AAAAAAA-TRIPWIRE-sitekey',
        secret: 'TRIPWIRE-secret',
        mode: 'invisible',
        domains: ['www.anc.dev', 'anc.dev'],
        created_on: '2026-04-01T10:00:00Z',
        region: 'world',
      },
      {
        name: 'anc.dev - staging',
        sitekey: '0x4AAAAAAA-TRIPWIRE-staging',
        secret: 'TRIPWIRE-staging-secret',
        mode: 'managed',
        domains: ['staging.anc.dev'],
      },
    ]),
  };
}

function run(opts: { fixtures?: Fixtures; env?: Record<string, string | undefined>; args?: string[] } = {}): ExportRun {
  const fx = opts.fixtures ?? fixtures();
  return runExportScript({
    script: 'export-anc-dev-config.sh',
    routes: [
      ['/zones?name=anc.dev', fx.zones],
      ['/dns_records', fx.dns],
      ['/dnssec', fx.dnssec],
      ['/settings', fx.settings],
      ['/bot_management', fx.bot],
      ['/challenges/widgets', fx.widgets],
    ],
    args: opts.args,
    env: opts.env,
  });
}

const outDir = (r: ExportRun) => join(r.root, '.cloudflare/anc-dev');

function exported(r: ExportRun): Record<string, string> {
  return Object.fromEntries(readdirSync(outDir(r)).map((f) => [f, readFileSync(join(outDir(r), f), 'utf8')]));
}

function json(r: ExportRun, file: string): Record<string, unknown> {
  return JSON.parse(exported(r)[file] ?? 'null');
}

afterEach(cleanupExportRuns);

describe('export-anc-dev-config writes only named fields', () => {
  test('writes the four files', () => {
    const r = run();
    expect(r.status).toBe(0);
    expect(Object.keys(exported(r)).sort()).toEqual(EXPORT_FILES);
  });

  test('DNS records carry their named fields, an owner, and a stable order', () => {
    const r = run();
    const dns = json(r, 'dns.json') as { zone: string; dnssec: unknown; records: Array<Record<string, unknown>> };
    expect(dns.zone).toBe('anc.dev');
    expect(dns.dnssec).toEqual({ status: 'active' });
    expect(dns.records.map((rec) => [rec.type, rec.name, rec.owner])).toEqual([
      ['AAAA', 'anc.dev', 'Worker custom domain (read-only)'],
      ['MX', 'bounce.anc.dev', 'Cloudflare Email Sending (read-only)'],
      ['MX', 'bounce.anc.dev', 'Cloudflare Email Sending (read-only)'],
      ['SVCB', '_mcp._agents.anc.dev', 'scripts/dns-aid/publish-anc-dev.sh'],
      ['TXT', 'anc.dev', 'added by hand'],
      ['TXT', 'selector._domainkey.anc.dev', 'added by hand'],
    ]);
    expect(dns.records.filter((rec) => rec.type === 'MX').map((rec) => rec.priority)).toEqual([10, 20]);
    expect(Object.keys(dns.records[0] ?? {}).sort()).toEqual(
      ['comment', 'content', 'name', 'owner', 'proxied', 'ttl', 'type'].sort(),
    );
  });

  test('a record whose content holds a 32-hex string is written with its content withheld', () => {
    const r = run();
    expect(r.status).toBe(0);
    const dns = json(r, 'dns.json') as { records: Array<Record<string, unknown>> };
    const dkim = dns.records.find((rec) => rec.name === 'selector._domainkey.anc.dev');
    expect(dkim).toMatchObject({ content: null, content_withheld: true });
    expect(exported(r)['dns.json']).not.toContain(HEX);
  });

  test('zone settings are the named list, with HSTS projected to its switches', () => {
    const r = run();
    const settings = json(r, 'zone-settings.json');
    expect(Object.keys(settings).sort()).toEqual([...SETTING_IDS].sort());
    expect(settings.min_tls_version).toBe('1.2');
    expect(settings.security_header).toEqual({
      strict_transport_security: {
        enabled: false,
        max_age: 0,
        include_subdomains: false,
        preload: false,
        nosniff: false,
      },
    });
  });

  test('bot management keeps its four switches', () => {
    const r = run();
    expect(json(r, 'bot-management.json')).toEqual({
      fight_mode: false,
      ai_bots_protection: 'disabled',
      crawler_protection: 'disabled',
      is_robots_txt_managed: false,
    });
  });

  test('the Turnstile file holds the one named widget, its mode, and sorted domains', () => {
    const r = run();
    expect(json(r, 'turnstile.json')).toEqual({
      name: 'anc.dev - prod',
      mode: 'invisible',
      domains: ['anc.dev', 'www.anc.dev'],
    });
  });

  test('no tripwire value, identifier, sitekey, other project, or timestamp reaches any output', () => {
    const r = run();
    const all = Object.values(exported(r)).join('\n');
    expect(all).not.toContain('TRIPWIRE');
    expect(all).not.toContain('0x4AAA');
    expect(all).not.toContain('other');
    expect(all).not.toMatch(/[0-9a-fA-F]{32}/);
    expect(all).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
  });

  test('the token, account id, and zone id travel in the curl config, never on argv', () => {
    const r = run();
    for (const value of [TOKEN, ACCOUNT, ZONE_ID]) {
      expect(r.argv).not.toContain(value);
      expect(r.config).toContain(value);
    }
  });
});

describe('export-anc-dev-config refuses before writing', () => {
  test.each([
    ['a DNS record comment', 'dns.json'],
    ['a zone setting value', 'zone-settings.json'],
    ['a bot-management switch', 'bot-management.json'],
    ['a Turnstile domain', 'turnstile.json'],
  ] as const)('a 32-hex string in %s stops the export', (_name, file) => {
    const fx = fixtures();
    if (file === 'dns.json') {
      const first = (fx.dns as { result: Array<Record<string, unknown>> }).result[0];
      if (!first) throw new Error('fixture shape');
      first.comment = `ticket ${HEX}`;
    } else if (file === 'zone-settings.json') {
      const level = (fx.settings as { result: Array<{ id: string; value: unknown }> }).result.find(
        (setting) => setting.id === 'security_level',
      );
      if (!level) throw new Error('fixture shape');
      level.value = HEX;
    } else if (file === 'bot-management.json') {
      (fx.bot as { result: Record<string, unknown> }).result.ai_bots_protection = HEX;
    } else {
      const widget = (fx.widgets as { result: Array<Record<string, unknown>> }).result.find(
        (w) => w.name === 'anc.dev - prod',
      );
      if (!widget) throw new Error('fixture shape');
      widget.domains = [`${HEX}.anc.dev`];
    }
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('identifier-in-output');
    expect(r.stderr).toContain(file);
    expect(r.stderr).not.toContain(HEX);
    expect(existsSync(outDir(r))).toBe(false);
  });

  test.each([
    ['a setting the zone does not report', 'settings'],
    ['no widget by the exported name', 'widgets'],
    ['no zone by the exported name', 'zones'],
  ])('%s stops the export', (_name, key) => {
    const fx = fixtures();
    if (key === 'settings') {
      const settings = fx.settings as { result: Array<{ id: string }> };
      settings.result = settings.result.filter((s) => s.id !== 'http3');
    } else if (key === 'widgets') {
      fx.widgets = page([]);
    } else {
      fx.zones = page([]);
    }
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('resource-not-found');
    expect(existsSync(outDir(r))).toBe(false);
  });

  test('a setting that is not a scalar stops the export', () => {
    const fx = fixtures();
    const settings = fx.settings as { result: Array<{ id: string; value: unknown }> };
    const brotli = settings.result.find((s) => s.id === 'brotli');
    if (!brotli) throw new Error('fixture shape');
    brotli.value = { nested: 'TRIPWIRE-nested' };
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('resource-not-found');
    expect(existsSync(outDir(r))).toBe(false);
  });

  test.each(['dns', 'widgets'] as const)('a %s list that spans more than one page stops the export', (key) => {
    const fx = fixtures();
    fx[key] = {
      success: true,
      errors: [],
      result: [],
      result_info: { count: 0, page: 1, per_page: 100, total_count: 101 },
    };
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('list-paged');
    expect(existsSync(outDir(r))).toBe(false);
  });

  test.each([
    ['bot', 'bot-management.json'],
    ['widgets', 'turnstile.json'],
  ] as const)(
    'a refused %s read stops the export, names the file and code, and prints no credential or id',
    (key, file) => {
      const fx = fixtures();
      fx[key] = { success: false, errors: [{ code: 10000, message: 'Authentication error' }], result: null };
      const r = run({ fixtures: fx });
      expect(r.status).toBe(4);
      expect(r.stderr).toContain('api-error');
      expect(r.stderr).toContain(file);
      expect(r.stderr).toContain('code 10000');
      expect(r.stderr).toContain('Authentication error');
      for (const value of [TOKEN, ACCOUNT, ZONE_ID]) expect(r.stderr).not.toContain(value);
      expect(existsSync(outDir(r))).toBe(false);
    },
  );

  test('a proxied record that is not a Worker custom domain is written with its content withheld', () => {
    const fx = fixtures();
    const dns = fx.dns as { result: unknown[] };
    dns.result.push(dnsRecord({ type: 'A', name: 'origin.anc.dev', content: '203.0.113.7', proxied: true }));
    dns.result.push(
      dnsRecord({
        type: 'CNAME',
        name: 'tunnel.anc.dev',
        content: '11111111-2222-4333-8444-555555555555.cfargotunnel.com',
        proxied: true,
      }),
    );
    const r = run({ fixtures: fx });
    expect(r.status).toBe(0);
    const records = (json(r, 'dns.json') as { records: Array<Record<string, unknown>> }).records;
    for (const name of ['origin.anc.dev', 'tunnel.anc.dev']) {
      expect(records.find((rec) => rec.name === name)).toMatchObject({ content: null, content_withheld: true });
    }
    const worker = records.find((rec) => rec.type === 'AAAA' && rec.name === 'anc.dev');
    expect(worker).toMatchObject({ content: '100::', proxied: true });
    expect(exported(r)['dns.json']).not.toContain('203.0.113.7');
  });

  test('Cloudflare error text that names the account or an identifier is redacted', () => {
    const fx = fixtures();
    fx.widgets = {
      success: false,
      errors: [
        {
          code: 7003,
          message: `Could not route to /client/v4/accounts/${ACCOUNT}/challenges/widgets, zone ${HEX}, token ${TOKEN}`,
        },
      ],
      result: null,
    };
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('code 7003');
    for (const value of [ACCOUNT, HEX, ZONE_ID, TOKEN]) expect(r.stderr).not.toContain(value);
  });

  test('a zone id that is not 32 lowercase hex characters stops the export before it reaches a request', () => {
    const fx = fixtures();
    fx.zones = page([{ id: 'abc"\nurl = "https://elsewhere.example/', name: 'anc.dev' }]);
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('unexpected-shape');
    expect(r.config).not.toContain('elsewhere.example');
    expect(existsSync(outDir(r))).toBe(false);
  });

  test.each([
    ['a DNS record without content', 'dns', 'dns.json'],
    ['a widget without domains', 'widgets', 'turnstile.json'],
  ] as const)('%s stops with a reason, not a raw jq error', (_name, key, file) => {
    const fx = fixtures();
    if (key === 'dns') {
      const dns = fx.dns as { result: Array<Record<string, unknown>> };
      const first = dns.result[0];
      if (!first) throw new Error('fixture shape');
      delete first.content;
    } else {
      const widgets = fx.widgets as { result: Array<Record<string, unknown>> };
      const widget = widgets.result.find((w) => w.name === 'anc.dev - prod');
      if (!widget) throw new Error('fixture shape');
      delete widget.domains;
    }
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('unexpected-shape');
    expect(r.stderr).toContain(file);
    expect(r.stderr).toContain('next:');
    expect(r.stderr).not.toContain('jq: error');
    expect(existsSync(outDir(r))).toBe(false);
  });

  test.each([
    ['an argument', ['staging'], {}, 'invalid-argument'],
    ['no token', [], { CLOUDFLARE_API_TOKEN: '' }, 'missing-token'],
    ['no account id', [], { CLOUDFLARE_ACCOUNT_ID: '' }, 'missing-account-id'],
  ])('%s exits 3 with a reason and a next step', (_name, args, env, reason) => {
    const r = run({ args, env });
    expect(r.status).toBe(3);
    expect(r.stderr).toContain(reason);
    expect(r.stderr).toContain('next:');
    expect(existsSync(outDir(r))).toBe(false);
  });

  test('--help prints the header and exits 0', () => {
    const r = run({ args: ['--help'] });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('scripts/ops/export-anc-dev-config.sh');
    expect(r.stdout).toContain('Exit: 0 written');
    expect(existsSync(outDir(r))).toBe(false);
  });
});
