// The daily digest's email, rendered from a summary: the previous day's totals,
// then a section per type. Pure: every link in the summary is resolved before
// it gets here. Plain text, one line per item, because mail clients render
// proportional fonts and link a bare URL.

import type { Lane } from '../../shared/audit-routes';
import { DAILY_CAP, oneLine, resultText, SURFACE_LABELS } from '../audit/notice';
import type { ResourceKind } from './agent-resource';
import { CLIENT_CLASSES, type ClientClass } from './client-class';
import { type AnswerSurface, type AuditResult, isSavedResult, SURFACES } from './view-tally';

export type ByClass = ReadonlyMap<ClientClass, number>;

export type AuditLine = {
  target: string;
  surface: AnswerSurface;
  result: AuditResult;
  count: number;
  scorecard: string | null;
  source: string | null;
};

export type ViewLine = { target: string; total: number; byClass: ByClass; scorecard: string | null };

export type ResourceLine = { kind: ResourceKind; total: number; byClass: ByClass };

export type DigestSummary = {
  audits: Record<Lane, AuditLine[]>;
  answers: Record<Lane, Record<AnswerSurface, number>>;
  views: Record<Lane, ViewLine[]>;
  /** Null when the agent-resource counts could not be read. */
  resources: ResourceLine[] | null;
  walks: Record<string, number>;
  auditNotices: number;
};

const LANES: ReadonlyArray<readonly [Lane, string]> = [
  ['web', 'website'],
  ['cli', 'CLI'],
];

const sum = (counts: Iterable<number>): number => [...counts].reduce((total, count) => total + count, 0);

const classCounts = (byClass: ByClass): string =>
  CLIENT_CLASSES.map((name) => `${name} ${byClass.get(name) ?? 0}`).join(', ');

const surfaceCounts = (count: (surface: AnswerSurface) => number): string =>
  SURFACES.map((surface) => `${SURFACE_LABELS[surface]} ${count(surface)}`).join(', ');

const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

function mergeClasses(lines: Array<{ byClass: ByClass }>): ByClass {
  const merged = new Map<ClientClass, number>();
  for (const { byClass } of lines) {
    for (const [name, count] of byClass) merged.set(name, (merged.get(name) ?? 0) + count);
  }
  return merged;
}

/** The totals the subject, the summary and the record carry. */
export function digestTotals(summary: DigestSummary) {
  const auditLines = LANES.flatMap(([lane]) => summary.audits[lane]);
  const viewLines = LANES.flatMap(([lane]) => summary.views[lane]);
  return {
    audits: sum(auditLines.map((line) => line.count)),
    answers: sum(LANES.flatMap(([lane]) => Object.values(summary.answers[lane]))),
    views: sum(viewLines.map((line) => line.total)),
    scorecards: viewLines.length,
    agentRequests: summary.resources ? sum(summary.resources.map((line) => line.total)) : null,
  };
}

function auditSummary(summary: DigestSummary, total: number): string {
  if (total === 0) return 'Audits: 0';
  const lanes = LANES.map(([lane, name]) => {
    const lines = summary.audits[lane];
    const count = (surface: AnswerSurface) =>
      sum(lines.filter((line) => line.surface === surface).map((line) => line.count));
    return `${name} ${sum(lines.map((line) => line.count))}: ${surfaceCounts(count)}`;
  });
  const lines = LANES.flatMap(([lane]) => summary.audits[lane]);
  const within = (keep: (result: AuditResult) => boolean) =>
    sum(lines.filter((line) => keep(line.result)).map((line) => line.count));
  const groups = [
    ['saved', within(isSavedResult)],
    ['unsaved', within((result) => result === 'unsaved')],
    ['incomplete', within((result) => result === 'incomplete')],
    ['failed', within((result) => result.startsWith('bounce:') || result.startsWith('error:'))],
  ] as const;
  const outcomes = groups.filter(([, count]) => count > 0).map(([name, count]) => `${count} ${name}`);
  return `Audits: ${total} (${lanes.join('; ')}); ${outcomes.join(', ')}`;
}

const answerLines = (summary: DigestSummary): string[] =>
  LANES.map(([lane, name]) => `${name}: ${surfaceCounts((surface) => summary.answers[lane][surface])}`);

function answerSummary(summary: DigestSummary, total: number): string {
  const lanes = answerLines(summary).join('; ');
  return `Answered from an existing scorecard: ${total}${total === 0 ? '' : ` (${lanes})`}`;
}

function agentSummary(resources: ResourceLine[] | null, total: number | null): string {
  if (resources === null || total === null) return 'Agent-resource requests: unavailable';
  const kinds = resources.map((line) => `${line.kind} ${line.total}`);
  return `Agent-resource requests: ${total}${kinds.length > 0 ? ` (${kinds.join(', ')})` : ''}`;
}

// An audit that saved no scorecard lists the text the visitor typed. A JSON
// string keeps all of it inside quotes, where it cannot read as a count, label
// or link of the line around it.
function auditLine(line: AuditLine, lane: Lane): string {
  const link = line.source ? ` ${lane === 'web' ? 'site' : 'source'} ${line.source}` : '';
  const target = isSavedResult(line.result) ? oneLine(line.target) : JSON.stringify(oneLine(line.target));
  const head = `${target}: ${line.count} (${SURFACE_LABELS[line.surface]}, ${resultText(line.result)})`;
  return `${head}${line.scorecard ? ` ${line.scorecard}` : ''}${link}`;
}

const viewLine = ({ target, total, byClass, scorecard }: ViewLine): string =>
  `${oneLine(target)}: ${total} (${classCounts(byClass)})${scorecard ? ` ${scorecard}` : ''}`;

const resourceLine = ({ kind, total, byClass }: ResourceLine): string => `${kind}: ${total} (${classCounts(byClass)})`;

const section = (title: string, lines: string[]): string[] => ['', title, ...(lines.length > 0 ? lines : ['none'])];

// Claims past the cap are the audits that went unemailed.
function auditEmailLine(claimed: number): string {
  const sent = Math.min(claimed, DAILY_CAP);
  return `Audit emails: ${sent} sent, ${claimed - sent} audits not emailed`;
}

export function digestEmail(day: string, summary: DigestSummary) {
  const totals = digestTotals(summary);
  const agents =
    totals.agentRequests === null ? 'agent requests unavailable' : `${totals.agentRequests} agent requests`;
  const views = LANES.flatMap(([lane]) => summary.views[lane]);
  return {
    subject: `anc.dev daily ${day}: ${totals.audits} audits, ${totals.answers} answers, ${totals.views} views, ${agents}`,
    text: [
      `anc.dev on ${day} (UTC)`,
      auditSummary(summary, totals.audits),
      answerSummary(summary, totals.answers),
      `Scorecard views: ${totals.views} across ${totals.scorecards} scorecards (${classCounts(mergeClasses(views))})`,
      agentSummary(summary.resources, totals.agentRequests),
      auditEmailLine(summary.auditNotices),
      ...LANES.flatMap(([lane, name]) =>
        section(
          `${capital(name)} audits`,
          summary.audits[lane].map((line) => auditLine(line, lane)),
        ),
      ),
      ...section('Answered from an existing scorecard', answerLines(summary)),
      ...LANES.flatMap(([lane, name]) =>
        section(`${capital(name)} scorecard views`, summary.views[lane].map(viewLine)),
      ),
      ...section(
        'Agent-resource requests',
        summary.resources ? summary.resources.map(resourceLine) : ['The agent-resource counts could not be read.'],
      ),
      '',
      'Site walks, not counted as views:',
      ...Object.entries(summary.walks).map(([walk, count]) => `${walk}: ${count}`),
      '',
      'environment: production',
    ].join('\n'),
  };
}
