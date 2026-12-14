// What a release's IndexNow send did, read from submit.py's report. Neither
// its exit code nor its N2 row alone says whether the URLs went out: a key file
// that fails N1 holds every URL while N2 reads pass ("nothing was due"), and a
// rate limit reads N2 warn with exit 0.

import { childMessage, type Ran } from './steps';

export interface SubmitReport {
  applied: boolean;
  rows: { id: string; status: string; detail: string }[];
  plan: { url: string; channels: { indexnow: { action: string; reason?: string } } }[];
}

export interface Submitted {
  sent: number;
  unchanged: number;
  skipped: number;
}

export function parseSubmitReport(stdout: string): SubmitReport | null {
  try {
    const data = JSON.parse(stdout) as Partial<SubmitReport>;
    const complete = typeof data.applied === 'boolean' && Array.isArray(data.rows) && Array.isArray(data.plan);
    return complete ? (data as SubmitReport) : null;
  } catch {
    return null;
  }
}

/** Why an applied send did not count, or null when it did. */
export function judgeSend(ran: Ran, selected: string[]): string | null {
  if (ran.exit !== 0 && ran.exit !== 1) return `submit.py exited ${ran.exit}: ${childMessage(ran)}`;
  const report = parseSubmitReport(ran.stdout);
  if (!report) return `submit.py exited ${ran.exit} with no complete report`;
  if (!report.applied) return 'submit.py reported a dry run';
  const planned = new Set(report.plan.map((entry) => entry.url));
  const missing = selected.filter((url) => !planned.has(url)).length;
  if (missing) return `the report leaves out ${missing} of the selected URLs`;
  const unmet = (id: string) => {
    const row = report.rows.find((r) => r.id === id);
    return row?.status === 'pass' ? null : `${id} ${row ? `${row.status}: ${row.detail}` : 'is not in the report'}`;
  };
  const keyFile = unmet('N1');
  if (keyFile) return keyFile;
  const held = report.plan.filter((entry) => entry.channels.indexnow.action === 'hold');
  if (held.length) {
    const reasons = [...new Set(held.map((entry) => entry.channels.indexnow.reason))].join(', ');
    return `${held.length} URLs held (${reasons})`;
  }
  return unmet('N2');
}

export function countSubmitted(report: SubmitReport): Submitted {
  const counts = { sent: 0, unchanged: 0, skipped: 0 };
  for (const { channels } of report.plan) {
    if (channels.indexnow.action === 'send') counts.sent++;
    else if (channels.indexnow.reason === 'unchanged') counts.unchanged++;
    else counts.skipped++;
  }
  return counts;
}

/** Selected pages the skill skipped for a reason other than "unchanged": it recorded nothing for them. */
export function unsentPages(report: SubmitReport): string[] {
  return report.plan
    .filter(({ channels }) => channels.indexnow.action === 'skip' && channels.indexnow.reason !== 'unchanged')
    .map((entry) => entry.url);
}
