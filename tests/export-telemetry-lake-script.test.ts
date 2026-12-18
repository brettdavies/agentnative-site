// scripts/ops/export-telemetry-lake.sh turns live Cloudflare state into files that are committed. Its contract is
// what it leaves out: every output is built from named fields, so a credential, an identifier, or a field the API
// adds later never reaches the repo. A stand-in `curl` on PATH serves fixtures that carry tripwire values, and the
// script runs from a copy in a temp tree so it cannot touch the committed export.

import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ACCOUNT,
  cleanupExportRuns,
  type ExportRun,
  jsonResponse,
  rawResponse,
  runExportScript,
  TOKEN,
} from './helpers/export-script';

const HEX = '0123456789abcdef0123456789abcdef';
const EXPORT_FILES = ['catalog.json', 'logpush-job.json', 'pipeline.sql', 'sink.json', 'stream.json'];

const SQL =
  'INSERT INTO anc_telemetry_staging_sink\nSELECT\n  "EventTimestampMs",\n  "ScriptName"\nFROM anc_telemetry_staging_stream\nWHERE\n  "ScriptName" = \'agentnative-site-staging\'';

interface Fixtures {
  streams: unknown;
  sinks: unknown;
  pipelines: unknown;
  jobs: unknown;
  catalog: unknown;
}

function page(result: unknown[]): unknown {
  return {
    success: true,
    errors: [],
    result,
    result_info: { count: result.length, page: 1, per_page: 25, total_count: result.length },
  };
}

function fixtures(): Fixtures {
  return {
    streams: page([
      {
        id: HEX,
        name: 'anc_telemetry_staging_stream',
        endpoint: `https://${HEX}.ingest.cloudflare.com`,
        token: 'TRIPWIRE-stream-token',
        created_at: '2026-12-15T13:55:09Z',
        format: { type: 'json', timestamp_format: 'rfc3339', tripwire: 'TRIPWIRE-format' },
        http: { enabled: true, authentication: true, cors: {} },
        worker_binding: { enabled: true },
        schema: {
          fields: [
            { name: 'EventType', type: 'string', required: false, tripwire: 'TRIPWIRE-field' },
            { name: 'Logs', type: 'list', required: false, items: { name: 'item', type: 'json', required: false } },
          ],
        },
      },
      { id: 'other', name: 'some_other_stream', token: 'TRIPWIRE-other-stream' },
    ]),
    sinks: page([
      {
        id: HEX,
        name: 'anc_telemetry_staging_sink',
        type: 'r2_data_catalog',
        format: { type: 'parquet', compression: 'zstd', tripwire: 'TRIPWIRE-sink-format' },
        config: {
          bucket: 'anc-telemetry-lake-staging',
          namespace: 'telemetry',
          table_name: 'trace_events',
          token: 'TRIPWIRE-sink-token',
          rolling_policy: { file_size_bytes: 104857600, interval_seconds: 300, tripwire: 'TRIPWIRE-policy' },
        },
      },
    ]),
    pipelines: page([{ id: HEX, name: 'anc_telemetry_staging', status: 'running', sql: SQL }]),
    jobs: page([
      {
        id: 1,
        name: 'some_other_job',
        dataset: 'http_requests',
        enabled: true,
        destination_conf: 'https://elsewhere.example/?x=TRIPWIRE-other-job',
      },
      {
        id: 2096281,
        name: 'anc_telemetry_staging',
        dataset: 'workers_trace_events',
        enabled: false,
        kind: '',
        frequency: 'high',
        max_upload_bytes: 5000000,
        max_upload_records: null,
        max_upload_interval_seconds: null,
        time_created: '2026-12-15T13:55:14Z',
        destination_name: `https://${HEX}.ingest.cloudflare.com?pipeline_id=${HEX}`,
        destination_conf: `https://${HEX}.ingest.cloudflare.com?pipeline_id=${HEX}&header_Authorization=Bearer TRIPWIRE-auth&header_X-Extra=TRIPWIRE-extra`,
        output_options: { field_names: ['EventTimestampMs', 'EventType'], timestamp_format: 'unixnano' },
        filter: '{"where":{"key":"ScriptName","operator":"eq","value":"agentnative-site-staging"}}',
      },
    ]),
    catalog: {
      success: true,
      errors: [],
      result: {
        credential_status: 'present',
        tripwire: 'TRIPWIRE-catalog',
        maintenance_config: {
          interval: '1h',
          tripwire: 'TRIPWIRE-maintenance',
          compaction: { state: 'enabled', target_size_mb: '128', tripwire: 'TRIPWIRE-compaction' },
          snapshot_expiration: {
            state: 'enabled',
            min_snapshots_to_keep: 10,
            max_snapshot_age: '7d',
            tripwire: 'TRIPWIRE-expiry',
          },
        },
      },
    },
  };
}

afterEach(cleanupExportRuns);

function run(opts: { fixtures?: Fixtures; env?: Record<string, string | undefined>; args?: string[] } = {}): Run {
  const fx = opts.fixtures ?? fixtures();
  const r = runExportScript({
    script: 'export-telemetry-lake.sh',
    routes: [
      ['/pipelines/v1/streams', fx.streams],
      ['/pipelines/v1/sinks', fx.sinks],
      ['/pipelines/v1/pipelines', fx.pipelines],
      ['/logpush/jobs', fx.jobs],
      ['/maintenance-configs', fx.catalog],
    ],
    args: opts.args ?? ['staging'],
    env: opts.env,
  });
  return { ...r, outDir: join(r.root, '.cloudflare/telemetry-lake/staging') };
}

type Run = ExportRun & { outDir: string };

function exported(r: Run): Record<string, string> {
  return Object.fromEntries(readdirSync(r.outDir).map((f) => [f, readFileSync(join(r.outDir, f), 'utf8')]));
}

describe('export-telemetry-lake writes only named fields', () => {
  test('writes each of the five files whole, from the matching resources', () => {
    const r = run();
    expect(r.status).toBe(0);
    const files = exported(r);
    expect(Object.keys(files).sort()).toEqual(EXPORT_FILES);
    expect(JSON.parse(files['stream.json'] ?? '')).toEqual({
      name: 'anc_telemetry_staging_stream',
      format: { type: 'json', timestamp_format: 'rfc3339' },
      http: { enabled: true, authentication: true, cors: {} },
      worker_binding: { enabled: true },
      schema: {
        fields: [
          { name: 'EventType', type: 'string', required: false },
          { name: 'Logs', type: 'list', required: false, items: { type: 'json', required: false } },
        ],
      },
    });
    expect(JSON.parse(files['sink.json'] ?? '')).toEqual({
      name: 'anc_telemetry_staging_sink',
      type: 'r2_data_catalog',
      format: { type: 'parquet', compression: 'zstd' },
      config: {
        bucket: 'anc-telemetry-lake-staging',
        namespace: 'telemetry',
        table_name: 'trace_events',
        rolling_policy: { file_size_bytes: 104857600, interval_seconds: 300 },
      },
    });
    expect(files['pipeline.sql']).toBe(`${SQL}\n`);
    expect(JSON.parse(files['logpush-job.json'] ?? '')).toEqual({
      name: 'anc_telemetry_staging',
      dataset: 'workers_trace_events',
      enabled: false,
      kind: '',
      frequency: 'high',
      max_upload_bytes: 5000000,
      max_upload_records: null,
      max_upload_interval_seconds: null,
      output_options: { field_names: ['EventTimestampMs', 'EventType'], timestamp_format: 'unixnano' },
      filter: '{"where":{"key":"ScriptName","operator":"eq","value":"agentnative-site-staging"}}',
      destination_conf:
        'https://<stream ingest host>?header_Authorization=<secret: stream token>&header_X-Extra=<redacted>&pipeline_id=<pipeline id>',
    });
    expect(JSON.parse(files['catalog.json'] ?? '')).toEqual({
      bucket: 'anc-telemetry-lake-staging',
      credential_status: 'present',
      maintenance_config: {
        interval: '1h',
        compaction: { state: 'enabled', target_size_mb: '128' },
        snapshot_expiration: { state: 'enabled', min_snapshots_to_keep: 10, max_snapshot_age: '7d' },
      },
    });
  });

  test('no tripwire value, identifier, or ingest host reaches any output', () => {
    const r = run();
    expect(r.status).toBe(0);
    const all = Object.values(exported(r)).join('\n');
    expect(all).not.toContain('TRIPWIRE');
    expect(all).not.toContain('Bearer');
    expect(all).not.toContain('ingest.cloudflare.com');
    expect(all).not.toMatch(/[0-9a-fA-F]{32}/);
    expect(all).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
  });

  test('the job destination keeps its query keys with placeholder values', () => {
    const r = run();
    const job = JSON.parse(exported(r)['logpush-job.json'] ?? '');
    expect(job.destination_conf).toBe(
      'https://<stream ingest host>?header_Authorization=<secret: stream token>&header_X-Extra=<redacted>&pipeline_id=<pipeline id>',
    );
  });

  test('a successful run says how to review what it wrote', () => {
    const r = run();
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('wrote .cloudflare/telemetry-lake/staging');
    expect(r.stdout).toContain('git diff -- .cloudflare/telemetry-lake/staging');
  });

  test('the token and account id travel in the curl config, never on argv', () => {
    const r = run();
    expect(r.argv).not.toContain(TOKEN);
    expect(r.argv).not.toContain(ACCOUNT);
    expect(r.config).toContain(TOKEN);
    expect(r.config).toContain(ACCOUNT);
  });
});

describe('export-telemetry-lake refuses before writing', () => {
  test('an output option the script does not name stops the export', () => {
    const fx = fixtures();
    const jobs = fx.jobs as { result: Array<{ output_options?: Record<string, unknown> }> };
    const job = jobs.result[1];
    if (!job?.output_options) throw new Error('fixture shape');
    job.output_options.record_prefix = 'x';
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('unexpected-output-option');
    expect(r.stderr).toContain('record_prefix');
    expect(existsSync(r.outDir)).toBe(false);
  });

  test.each([
    ['a stream field name', 'stream.json'],
    ['the sink table name', 'sink.json'],
    ['the pipeline SQL', 'pipeline.sql'],
    ['the Logpush filter', 'logpush-job.json'],
    ['the catalog credential status', 'catalog.json'],
  ] as const)('a 32-hex string in %s stops the export and names its file', (_name, file) => {
    const fx = fixtures();
    const stream = (fx.streams as { result: Array<{ name: string; schema: { fields: Array<{ name: string }> } }> })
      .result[0];
    const sink = (fx.sinks as { result: Array<{ config: { table_name: string } }> }).result[0];
    const pipeline = (fx.pipelines as { result: Array<{ sql: string }> }).result[0];
    const job = (fx.jobs as { result: Array<{ filter: string }> }).result[1];
    const catalog = fx.catalog as { result: { credential_status: string } };
    if (!stream?.schema.fields[0] || !sink || !pipeline || !job) throw new Error('fixture shape');
    if (file === 'stream.json') stream.schema.fields[0].name = HEX;
    else if (file === 'sink.json') sink.config.table_name = HEX;
    else if (file === 'pipeline.sql') pipeline.sql = `${SQL}\n-- ${HEX}`;
    else if (file === 'logpush-job.json') job.filter = `${job.filter} ${HEX}`;
    else catalog.result.credential_status = HEX;
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('identifier-in-output');
    expect(r.stderr).toContain(file);
    expect(r.stderr).not.toContain(HEX);
    expect(existsSync(r.outDir)).toBe(false);
  });

  test('a missing resource stops the export', () => {
    const fx = fixtures();
    fx.pipelines = page([]);
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('resource-not-found');
    expect(existsSync(r.outDir)).toBe(false);
  });

  test.each([
    ['streams', 'stream.json'],
    ['sinks', 'sink.json'],
    ['pipelines', 'pipeline.sql'],
    ['jobs', 'logpush-job.json'],
    ['catalog', 'catalog.json'],
  ] as const)(
    'a refused %s read stops the export with that one error and prints no credential or account id',
    (key, file) => {
      const fx = fixtures();
      fx[key] = { success: false, errors: [{ code: 10000, message: 'Authentication error' }], result: null };
      const r = run({ fixtures: fx });
      expect(r.status).toBe(4);
      expect(r.stderr).toContain('api-error');
      expect(r.stderr).toContain(file);
      expect(r.stderr).toContain('code 10000');
      expect(r.stderr).toContain('Authentication error');
      expect(r.stderr).not.toContain('resource-not-found');
      expect(r.stderr).not.toContain(TOKEN);
      expect(r.stderr).not.toContain(ACCOUNT);
      expect(existsSync(r.outDir)).toBe(false);
    },
  );

  test('a refusal that echoes the token, the account id, or a 32-hex id prints each redacted', () => {
    const fx = fixtures();
    fx.streams = {
      success: false,
      errors: [{ code: 10000, message: `denied for ${TOKEN} in account ${ACCOUNT} on ${HEX}` }],
      result: null,
    };
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('denied for <token> in account <account> on <id>');
    expect(r.stderr).not.toContain(TOKEN);
    expect(r.stderr).not.toContain(ACCOUNT);
    expect(r.stderr).not.toContain(HEX);
  });

  test('a gateway page that is not JSON reports its HTTP status, not a token problem', () => {
    const fx = fixtures();
    fx.streams = rawResponse('<html><body>502 Bad Gateway</body></html>', 502);
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('api-error');
    expect(r.stderr).toContain('HTTP 502');
    expect(r.stderr).toContain('stream.json');
    expect(r.stderr).not.toContain('permission groups');
    expect(existsSync(r.outDir)).toBe(false);
  });

  test("a refusal reports its HTTP status beside Cloudflare's code", () => {
    const fx = fixtures();
    fx.streams = jsonResponse(
      { success: false, errors: [{ code: 10000, message: 'Authentication error' }], result: null },
      403,
    );
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('code 10000');
    expect(r.stderr).toContain('HTTP 403');
  });

  test.each([
    ['a usage error', (): Run => run({ args: [] })],
    [
      'a refused read',
      (): Run => {
        const fx = fixtures();
        fx.sinks = { success: false, errors: [{ code: 10000, message: 'Authentication error' }], result: null };
        return run({ fixtures: fx });
      },
    ],
    [
      'a response that lacks a named field',
      (): Run => {
        const fx = fixtures();
        const streams = fx.streams as { result: Array<Record<string, unknown>> };
        delete streams.result[0]?.schema;
        return run({ fixtures: fx });
      },
    ],
    [
      'an identifier in the output',
      (): Run => {
        const fx = fixtures();
        (fx.pipelines as { result: Array<{ sql: string }> }).result[0]!.sql = `${SQL}\n-- ${HEX}`;
        return run({ fixtures: fx });
      },
    ],
  ])('%s says that nothing was written', (_name, go) => {
    const r = go();
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('nothing was written');
    expect(existsSync(r.outDir)).toBe(false);
  });

  test('a stream without the schema the export names stops with a reason, not a raw jq error', () => {
    const fx = fixtures();
    const streams = fx.streams as { result: Array<Record<string, unknown>> };
    const stream = streams.result[0];
    if (!stream) throw new Error('fixture shape');
    delete stream.schema;
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('unexpected-shape');
    expect(r.stderr).toContain('stream.json');
    expect(r.stderr).toContain('next:');
    expect(r.stderr).not.toContain('jq: error');
    expect(existsSync(r.outDir)).toBe(false);
  });

  test('an unknown environment is echoed back', () => {
    const r = run({ args: ['prod'] });
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('invalid-environment');
    expect(r.stderr).toContain("'prod'");
  });

  test('an option the script does not take is named, not read as an environment', () => {
    const r = run({ args: ['--version'] });
    expect(r.status).toBe(3);
    expect(r.stderr).toContain("'--version'");
  });

  test('--help prints the exit codes and writes nothing', () => {
    const r = run({ args: ['--help'] });
    expect(r.status).toBe(0);
    expect(r.stdout.trimEnd().endsWith('4 export refused or Cloudflare error.')).toBe(true);
    expect(r.stdout).not.toContain('set -euo');
    expect(existsSync(r.outDir)).toBe(false);
  });

  test('a second argument is refused, not ignored', () => {
    const r = run({ args: ['staging', 'production'] });
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('invalid-environment');
    expect(r.stderr).toContain('one environment');
    expect(existsSync(r.outDir)).toBe(false);
  });

  test.each([
    ['no environment', [], {}, 'invalid-environment'],
    ['an unknown environment', ['qa'], {}, 'invalid-environment'],
    ['no token', ['staging'], { CLOUDFLARE_API_TOKEN: '' }, 'missing-token'],
    ['no account id', ['staging'], { CLOUDFLARE_ACCOUNT_ID: '' }, 'missing-account-id'],
  ])('%s exits 3 with a reason and a next step', (_name, args, env, reason) => {
    const r = run({ args, env });
    expect(r.status).toBe(3);
    expect(r.stderr).toContain(reason);
    expect(r.stderr).toContain('next:');
    expect(existsSync(r.outDir)).toBe(false);
  });
});
