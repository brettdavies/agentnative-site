// Lake-freshness tests: the daily stall check over the TELEMETRY_LAKE
// binding — threshold verdicts, the single status line per run, the
// KV-deduped alert path, staging log-only, the unscoped-prefix fail-closed
// guard, and the scheduled() cron dispatch through the Worker default
// export.

import { describe, expect, test } from 'bun:test';
import worker, { type Env } from '../src/worker/index';
import {
  LAKE_FRESHNESS_CRON,
  LAKE_INGEST_PREFIX,
  LAKE_STALE_THRESHOLD_MS,
  type LakeFreshnessEnv,
  runLakeFreshnessCheck,
} from '../src/worker/telemetry/lake-freshness';
import { captureLogs, type LogCapture } from './helpers/log-capture';
import { fakeKv, type SentMessage } from './helpers/notify-fakes';
import { fakeTallyNamespace } from './helpers/view-tally-state';

const NOW = Date.parse('2026-09-02T06:00:00Z');
const HOUR_MS = 3_600_000;

const TABLE_ROOT = `${LAKE_INGEST_PREFIX}c0000000-0000-4000-8000-000000000001/t0000000-0000-4000-8000-000000000002`;
const dataKey = (name: string) => `${TABLE_ROOT}/data/${name}.parquet`;
const compactedKey = (name: string) => `${TABLE_ROOT}/data/compacted-${name}.parquet`;
const metadataKey = (name: string) => `${TABLE_ROOT}/metadata/${name}.avro`;

type LakeObject = { key: string; uploaded: Date };
type ListCall = { prefix?: string; cursor?: string };

function lakeBucket(pages: LakeObject[][], listCalls: ListCall[] = []): R2Bucket {
  return {
    async list(opts: ListCall = {}) {
      listCalls.push(opts);
      const index = opts.cursor ? Number(opts.cursor) : 0;
      const objects = pages[index] ?? [];
      const truncated = index + 1 < pages.length;
      return truncated ? { objects, truncated, cursor: String(index + 1) } : { objects, truncated: false };
    },
  } as unknown as R2Bucket;
}

function alertEnv(sent: SentMessage[]): Pick<LakeFreshnessEnv, 'EMAIL' | 'SCORE_KV'> {
  return {
    EMAIL: {
      send: async (m: SentMessage) => {
        sent.push(m);
        return {};
      },
    },
    SCORE_KV: fakeKv(),
  };
}

function scopedLines(logs: LogCapture, scope: string): Array<Record<string, unknown>> {
  return logs.records.map((r) => r.record).filter((r) => r.scope === scope);
}

function statusLines(logs: LogCapture): Array<Record<string, unknown>> {
  return scopedLines(logs, 'telemetry.lake-freshness');
}

describe('runLakeFreshnessCheck', () => {
  test('a fresh lake emits exactly one status line and never alerts', async () => {
    const logSpy = captureLogs();
    try {
      const sent: SentMessage[] = [];
      const env: LakeFreshnessEnv = {
        TELEMETRY_LAKE: lakeBucket([[{ key: dataKey('a'), uploaded: new Date(NOW - HOUR_MS) }]]),
        TELEMETRY_ENVIRONMENT: 'production',
        ...alertEnv(sent),
      };
      await runLakeFreshnessCheck(env, NOW);
      expect(sent).toEqual([]);
      const lines = statusLines(logSpy);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toEqual({
        scope: 'telemetry.lake-freshness',
        environment: 'production',
        newest_age_ms: HOUR_MS,
        stale: false,
        notify: 'skipped',
      });
    } finally {
      logSpy.restore();
    }
  });

  test('a stalled production lake emails once, naming the environment and the stale age', async () => {
    const logSpy = captureLogs();
    try {
      const sent: SentMessage[] = [];
      const env: LakeFreshnessEnv = {
        TELEMETRY_LAKE: lakeBucket([[{ key: dataKey('a'), uploaded: new Date(NOW - 30 * HOUR_MS) }]]),
        TELEMETRY_ENVIRONMENT: 'production',
        ...alertEnv(sent),
      };
      await runLakeFreshnessCheck(env, NOW);
      expect(sent).toHaveLength(1);
      expect(sent[0].subject).toContain('production');
      expect(sent[0].text).toContain('production');
      expect(sent[0].text).toContain('30');
      const lines = statusLines(logSpy);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toEqual({
        scope: 'telemetry.lake-freshness',
        environment: 'production',
        newest_age_ms: 30 * HOUR_MS,
        stale: true,
        notify: 'sent',
      });
    } finally {
      logSpy.restore();
    }
  });

  test('an empty ingest prefix is a stall (a never-started sink alerts)', async () => {
    const logSpy = captureLogs();
    try {
      const sent: SentMessage[] = [];
      const env: LakeFreshnessEnv = {
        TELEMETRY_LAKE: lakeBucket([[]]),
        TELEMETRY_ENVIRONMENT: 'production',
        ...alertEnv(sent),
      };
      await runLakeFreshnessCheck(env, NOW);
      expect(sent).toHaveLength(1);
      expect(sent[0].subject).toContain('production');
      expect(sent[0].text).toContain('no sink data files');
      const lines = statusLines(logSpy);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toEqual({
        scope: 'telemetry.lake-freshness',
        environment: 'production',
        newest_age_ms: null,
        stale: true,
        notify: 'sent',
      });
    } finally {
      logSpy.restore();
    }
  });

  test('an unprovisioned email path lands on the status line and nothing throws', async () => {
    const logSpy = captureLogs();
    try {
      const env: LakeFreshnessEnv = {
        TELEMETRY_LAKE: lakeBucket([[{ key: dataKey('a'), uploaded: new Date(NOW - 30 * HOUR_MS) }]]),
        TELEMETRY_ENVIRONMENT: 'production',
      };
      await runLakeFreshnessCheck(env, NOW);
      const lines = statusLines(logSpy);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toEqual({
        scope: 'telemetry.lake-freshness',
        environment: 'production',
        newest_age_ms: 30 * HOUR_MS,
        stale: true,
        notify: 'unprovisioned',
      });
    } finally {
      logSpy.restore();
    }
  });

  test('a stale staging lake is log-only even with the email path provisioned', async () => {
    const logSpy = captureLogs();
    try {
      const sent: SentMessage[] = [];
      const env: LakeFreshnessEnv = {
        TELEMETRY_LAKE: lakeBucket([[{ key: dataKey('a'), uploaded: new Date(NOW - 30 * HOUR_MS) }]]),
        TELEMETRY_ENVIRONMENT: 'staging',
        ...alertEnv(sent),
      };
      await runLakeFreshnessCheck(env, NOW);
      expect(sent).toEqual([]);
      const lines = statusLines(logSpy);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toEqual({
        scope: 'telemetry.lake-freshness',
        environment: 'staging',
        newest_age_ms: 30 * HOUR_MS,
        stale: true,
        notify: 'log-only',
      });
    } finally {
      logSpy.restore();
    }
  });

  test('the deployed ingest prefix is the catalog root both lake buckets share', () => {
    expect(LAKE_INGEST_PREFIX).toBe('__r2_data_catalog/');
  });

  test('an unscoped ingest prefix renders no verdict and never alerts (fail closed)', async () => {
    const logSpy = captureLogs();
    try {
      const sent: SentMessage[] = [];
      const listCalls: ListCall[] = [];
      const env: LakeFreshnessEnv = {
        TELEMETRY_LAKE: lakeBucket([[]], listCalls),
        TELEMETRY_ENVIRONMENT: 'production',
        ...alertEnv(sent),
      };
      await runLakeFreshnessCheck(env, NOW, '');
      expect(sent).toEqual([]);
      expect(listCalls).toEqual([]);
      const lines = statusLines(logSpy);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toEqual({
        scope: 'telemetry.lake-freshness',
        environment: 'production',
        error: 'ingest_prefix_unrecorded',
        newest_age_ms: null,
        stale: null,
        notify: 'skipped',
      });
    } finally {
      logSpy.restore();
    }
  });

  test('a missing TELEMETRY_LAKE binding logs and returns (best-effort, no alert)', async () => {
    const logSpy = captureLogs();
    try {
      const sent: SentMessage[] = [];
      const env: LakeFreshnessEnv = {
        TELEMETRY_ENVIRONMENT: 'production',
        ...alertEnv(sent),
      };
      await runLakeFreshnessCheck(env, NOW);
      expect(sent).toEqual([]);
      const lines = statusLines(logSpy);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toEqual({
        scope: 'telemetry.lake-freshness',
        environment: 'production',
        error: 'lake_binding_missing',
        newest_age_ms: null,
        stale: null,
        notify: 'skipped',
      });
    } finally {
      logSpy.restore();
    }
  });

  test('a production R2 list failure alerts once through the check-failed key', async () => {
    const logSpy = captureLogs();
    try {
      const sent: SentMessage[] = [];
      const env: LakeFreshnessEnv = {
        TELEMETRY_LAKE: {
          list: async () => {
            throw new Error('r2 unavailable');
          },
        } as unknown as R2Bucket,
        TELEMETRY_ENVIRONMENT: 'production',
        ...alertEnv(sent),
      };
      await runLakeFreshnessCheck(env, NOW);
      expect(sent).toHaveLength(1);
      expect(sent[0].subject).toContain('production');
      expect(sent[0].text).toContain('r2 unavailable');
      const lines = statusLines(logSpy);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toEqual({
        scope: 'telemetry.lake-freshness',
        environment: 'production',
        error: 'r2 unavailable',
        newest_age_ms: null,
        stale: null,
        notify: 'sent',
      });
    } finally {
      logSpy.restore();
    }
  });

  test('a staging R2 list failure is log-only', async () => {
    const logSpy = captureLogs();
    try {
      const sent: SentMessage[] = [];
      const env: LakeFreshnessEnv = {
        TELEMETRY_LAKE: {
          list: async () => {
            throw new Error('r2 unavailable');
          },
        } as unknown as R2Bucket,
        TELEMETRY_ENVIRONMENT: 'staging',
        ...alertEnv(sent),
      };
      await runLakeFreshnessCheck(env, NOW);
      expect(sent).toEqual([]);
      const lines = statusLines(logSpy);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toEqual({
        scope: 'telemetry.lake-freshness',
        environment: 'staging',
        error: 'r2 unavailable',
        newest_age_ms: null,
        stale: null,
        notify: 'log-only',
      });
    } finally {
      logSpy.restore();
    }
  });

  test('a compacted file newer than every sink data file cannot mask a stall', async () => {
    const logSpy = captureLogs();
    try {
      const sent: SentMessage[] = [];
      const env: LakeFreshnessEnv = {
        TELEMETRY_LAKE: lakeBucket([
          [
            { key: dataKey('a'), uploaded: new Date(NOW - 30 * HOUR_MS) },
            { key: compactedKey('a'), uploaded: new Date(NOW - HOUR_MS) },
          ],
        ]),
        TELEMETRY_ENVIRONMENT: 'production',
        ...alertEnv(sent),
      };
      await runLakeFreshnessCheck(env, NOW);
      expect(sent).toHaveLength(1);
      const lines = statusLines(logSpy);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ newest_age_ms: 30 * HOUR_MS, stale: true, notify: 'sent' });
    } finally {
      logSpy.restore();
    }
  });

  test('metadata files newer than every data file are ignored', async () => {
    const logSpy = captureLogs();
    try {
      const sent: SentMessage[] = [];
      const env: LakeFreshnessEnv = {
        TELEMETRY_LAKE: lakeBucket([
          [
            { key: dataKey('a'), uploaded: new Date(NOW - 30 * HOUR_MS) },
            { key: metadataKey('snap-1'), uploaded: new Date(NOW - HOUR_MS) },
          ],
        ]),
        TELEMETRY_ENVIRONMENT: 'production',
        ...alertEnv(sent),
      };
      await runLakeFreshnessCheck(env, NOW);
      expect(sent).toHaveLength(1);
      const lines = statusLines(logSpy);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ newest_age_ms: 30 * HOUR_MS, stale: true, notify: 'sent' });
    } finally {
      logSpy.restore();
    }
  });

  test('a fresh Parquet file outside the sink directory cannot mask a stall', async () => {
    const logSpy = captureLogs();
    try {
      const sent: SentMessage[] = [];
      const env: LakeFreshnessEnv = {
        TELEMETRY_LAKE: lakeBucket([
          [
            { key: dataKey('a'), uploaded: new Date(NOW - 30 * HOUR_MS) },
            { key: `${TABLE_ROOT}/data/__ingest_ts_day=2026-12-16/part-0.parquet`, uploaded: new Date(NOW - HOUR_MS) },
            { key: `${TABLE_ROOT}/metadata/stats-0.parquet`, uploaded: new Date(NOW - HOUR_MS) },
          ],
        ]),
        TELEMETRY_ENVIRONMENT: 'production',
        ...alertEnv(sent),
      };
      await runLakeFreshnessCheck(env, NOW);
      expect(sent).toHaveLength(1);
      expect(statusLines(logSpy)[0]).toMatchObject({ newest_age_ms: 30 * HOUR_MS, stale: true, notify: 'sent' });
    } finally {
      logSpy.restore();
    }
  });

  test('a lake holding only compacted and metadata files is a stall, and staging only logs it', async () => {
    for (const environment of ['production', 'staging']) {
      const logSpy = captureLogs();
      try {
        const sent: SentMessage[] = [];
        const env: LakeFreshnessEnv = {
          TELEMETRY_LAKE: lakeBucket([
            [
              { key: compactedKey('a'), uploaded: new Date(NOW - HOUR_MS) },
              { key: metadataKey('snap-1'), uploaded: new Date(NOW - HOUR_MS) },
            ],
          ]),
          TELEMETRY_ENVIRONMENT: environment,
          ...alertEnv(sent),
        };
        await runLakeFreshnessCheck(env, NOW);
        expect(sent).toHaveLength(environment === 'production' ? 1 : 0);
        const lines = statusLines(logSpy);
        expect(lines).toHaveLength(1);
        expect(lines[0]).toMatchObject({
          newest_age_ms: null,
          stale: true,
          notify: environment === 'production' ? 'sent' : 'log-only',
        });
      } finally {
        logSpy.restore();
      }
    }
  });

  test('a truncated listing pages through and picks the true newest across pages', async () => {
    const logSpy = captureLogs();
    try {
      const sent: SentMessage[] = [];
      const listCalls: ListCall[] = [];
      const env: LakeFreshnessEnv = {
        TELEMETRY_LAKE: lakeBucket(
          [
            [{ key: dataKey('old'), uploaded: new Date(NOW - 40 * HOUR_MS) }],
            [{ key: dataKey('new'), uploaded: new Date(NOW - 2 * HOUR_MS) }],
          ],
          listCalls,
        ),
        TELEMETRY_ENVIRONMENT: 'production',
        ...alertEnv(sent),
      };
      await runLakeFreshnessCheck(env, NOW);
      expect(sent).toEqual([]);
      expect(listCalls).toHaveLength(2);
      expect(listCalls[1].cursor).toBe('1');
      for (const call of listCalls) {
        expect(call.prefix).toBe(LAKE_INGEST_PREFIX);
      }
      const lines = statusLines(logSpy);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toEqual({
        scope: 'telemetry.lake-freshness',
        environment: 'production',
        newest_age_ms: 2 * HOUR_MS,
        stale: false,
        notify: 'skipped',
      });
    } finally {
      logSpy.restore();
    }
  });
});

describe('scheduled() cron dispatch', () => {
  test('the deployed daily cron literal routes to the freshness check', async () => {
    // The dispatch constant must equal the string wrangler.jsonc deploys;
    // a drifted constant would leave the daily tick unrecognized.
    expect(LAKE_FRESHNESS_CRON).toBe('0 6 * * *');
    // Exactly 24 hours: a full day with no delivery is the stall line.
    expect(LAKE_STALE_THRESHOLD_MS).toBe(24 * HOUR_MS);

    const logSpy = captureLogs();
    try {
      const listCalls: ListCall[] = [];
      const env = {
        TELEMETRY_LAKE: lakeBucket([[{ key: dataKey('a'), uploaded: new Date(Date.now() - HOUR_MS) }]], listCalls),
        TELEMETRY_ENVIRONMENT: 'staging',
      } as unknown as Env;
      await worker.scheduled?.(
        { scheduledTime: Date.now(), cron: '0 6 * * *', noRetry: () => {} } as ScheduledController,
        env,
        {} as ExecutionContext,
      );
      expect(listCalls).toHaveLength(1);
      expect(listCalls[0].prefix).toBe(LAKE_INGEST_PREFIX);
      const lines = statusLines(logSpy);
      expect(lines).toHaveLength(1);
      expect(lines[0].stale).toBe(false);
    } finally {
      logSpy.restore();
    }
  });

  function dailyTick(env: Env) {
    return worker.scheduled?.(
      { scheduledTime: Date.now(), cron: LAKE_FRESHNESS_CRON, noRetry: () => {} } as ScheduledController,
      env,
      {} as ExecutionContext,
    );
  }

  test('the daily tick runs the freshness check and the views digest', async () => {
    const logSpy = captureLogs();
    try {
      await dailyTick({ TELEMETRY_ENVIRONMENT: 'staging', VIEW_TALLY: fakeTallyNamespace() } as unknown as Env);
      expect(statusLines(logSpy)).toHaveLength(1);
      expect(scopedLines(logSpy, 'notify.views-digest')).toHaveLength(1);
    } finally {
      logSpy.restore();
    }
  });

  test('a freshness check that throws still runs the views digest', async () => {
    const logSpy = captureLogs();
    try {
      const env = {
        TELEMETRY_ENVIRONMENT: 'staging',
        VIEW_TALLY: fakeTallyNamespace(),
        get TELEMETRY_LAKE(): never {
          throw new Error('lake binding exploded');
        },
      } as unknown as Env;
      await expect(dailyTick(env)).rejects.toThrow('lake binding exploded');
      expect(scopedLines(logSpy, 'notify.views-digest')).toHaveLength(1);
    } finally {
      logSpy.restore();
    }
  });

  test('an unrecognized cron string logs one scoped line and does nothing', async () => {
    const logSpy = captureLogs();
    try {
      const createdIds: string[] = [];
      const listCalls: ListCall[] = [];
      const env = {
        TELEMETRY_LAKE: lakeBucket([[]], listCalls),
        WEB_RESCORE_WORKFLOW: {
          get: async () => ({ status: async () => ({ status: 'complete' }) }),
          create: async (options?: { id?: string }) => {
            createdIds.push(options?.id ?? 'auto');
            return { id: options?.id ?? 'auto' };
          },
        },
      } as unknown as Env;
      await worker.scheduled?.(
        { scheduledTime: Date.now(), cron: '15 3 * * *', noRetry: () => {} } as ScheduledController,
        env,
        {} as ExecutionContext,
      );
      expect(createdIds).toEqual([]);
      expect(listCalls).toEqual([]);
      expect(statusLines(logSpy)).toHaveLength(0);
      const dispatchLines = scopedLines(logSpy, 'scheduled');
      expect(dispatchLines).toHaveLength(1);
      expect(dispatchLines[0]).toEqual({ scope: 'scheduled', error: 'unrecognized_cron', cron: '15 3 * * *' });
    } finally {
      logSpy.restore();
    }
  });
});
