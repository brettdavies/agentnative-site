// The IndexNow half of a run: submit.py gets the added, changed and tied URLs,
// the removed ones go out from here, and the baseline moves only past what
// IndexNow accepted.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Deps, ORIGIN } from './contract';
import { countSubmitted, judgeSend, parseSubmitReport, type Submitted, unsentPages } from './indexnow';
import type { StepState } from './measure';
import type { Release } from './release';
import { type Removed, sendRemoved } from './removed';
import { type Baseline, forSubmit, nextBaseline, type PageDate, removedUrls, type Selection, writeBaseline } from './select';
import type { Ran, SkillRunner } from './steps';

export interface Sent {
  step: StepState;
  indexnow: 'sent' | 'dry-run' | 'nothing-to-send' | 'not-sent';
  /** Why an applied send did not count. */
  why: string | null;
  /** On a dry run, `sent` counts what would go out. */
  submitted: Submitted;
  /** Where submit.py's report was written, when it printed one. */
  reportFile: string | null;
  /** Selected pages the skill recorded nothing for. */
  unsent: string[];
  removed: Removed;
  /** The preview that failed: nothing else would report it. */
  failed: Ran | null;
}

export async function send(
  deps: Deps,
  run: SkillRunner,
  input: { selection: Selection; key: string; apply: boolean; crawlerHints: 'on' | 'off'; out: string },
): Promise<Sent> {
  const urls = forSubmit(input.selection);
  const result: Sent = {
    step: 'skipped',
    indexnow: 'nothing-to-send',
    why: null,
    submitted: { sent: 0, unchanged: 0, skipped: 0 },
    reportFile: null,
    unsent: [],
    removed: { gone: [], stillServed: [], unread: [], failure: null },
    failed: null,
  };
  if (urls.length > 0) {
    const urlFile = join(input.out, 'logs', 'submit-urls.txt');
    writeFileSync(urlFile, `${urls.join('\n')}\n`);
    const ran = await run({
      step: 'submit',
      script: 'submit.py',
      args: [
        ...['--origin', ORIGIN, '--channel', 'indexnow', '--url-file', urlFile],
        ...['--crawler-hints', input.crawlerHints, '--hints-overlap', 'send'],
        ...(input.apply ? ['--apply'] : []),
        '--json',
      ],
      indexNowKey: input.key,
    });
    const report = parseSubmitReport(ran.stdout);
    const completed = (ran.exit === 0 || ran.exit === 1) && report !== null;
    result.step = completed ? 'ran' : 'failed';
    if (report) {
      result.reportFile = join(input.out, 'submit.json');
      writeFileSync(result.reportFile, ran.stdout);
      result.submitted = countSubmitted(report);
      result.unsent = unsentPages(report);
    }
    if (input.apply) {
      result.why = judgeSend(ran, urls);
      result.indexnow = result.why ? 'not-sent' : 'sent';
      if (result.why) result.submitted.sent = 0;
    } else {
      result.indexnow = 'dry-run';
      if (!completed) result.failed = ran;
    }
  }
  result.removed = await sendRemoved(deps, removedUrls(input.selection), { key: input.key, apply: input.apply });
  // A removed URL is something to send even when submit.py had nothing.
  if (!input.apply && result.removed.gone.length > 0) result.indexnow = 'dry-run';
  return result;
}

/** Records what this applied run got out, so the next release selects everything else again. */
export function advanceBaseline(input: {
  stateDir: string;
  release: Release;
  sentAt: string;
  live: PageDate[];
  previous: Baseline | null;
  sent: Sent;
}): Baseline | null {
  const { sent } = input;
  if (sent.indexnow !== 'sent' && sent.indexnow !== 'nothing-to-send') return input.previous;
  const accepted = sent.removed.failure ? [] : sent.removed.gone.map((gone) => gone.url);
  const baseline = nextBaseline({
    release: input.release,
    sentAt: input.sentAt,
    live: input.live,
    previous: input.previous,
    unsent: new Set(sent.unsent),
    dropped: new Set(accepted),
  });
  writeBaseline(input.stateDir, baseline);
  return baseline;
}
