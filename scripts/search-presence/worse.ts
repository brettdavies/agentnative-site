// What got worse, one line each, in the one form the report, the job summary and
// the annotations all use. The skill compares what it measures; whether this
// run's own sends went out is known only here.

import type { Measured, Worsening } from './measure';
import type { Sent } from './send';

export interface WorseLine {
  rule: string;
  text: string;
}

const OWN_RULE = 'A release run';

function fromSkill({ rule, id, subject, before, after }: Worsening): WorseLine {
  const what = subject ? `${id} ${subject}` : id;
  const change = `${before.status ?? before.value} → ${after.status ?? after.value}`;
  return { rule, text: `${rule}: ${what}: ${change} (since ${before.at.slice(0, 10)})` };
}

export function worseLines(sent: Sent, measured: Measured): WorseLine[] {
  const unsent = [
    sent.why && `IndexNow not sent: ${sent.why}`,
    sent.removed.failure && `Removed URLs not sent: ${sent.removed.failure}`,
  ];
  const own = unsent.flatMap((why) => (why ? [{ rule: OWN_RULE, text: `${OWN_RULE}: ${why}` }] : []));
  return [...own, ...(measured.worse?.worse.map(fromSkill) ?? [])];
}

const escapeData = (text: string) => text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');

/** A workflow command that puts the cause on the run page. A property value also ends at `:` or `,`. */
export function errorAnnotation(title: string, message: string): string {
  const property = escapeData(title).replaceAll(':', '%3A').replaceAll(',', '%2C');
  return `::error title=${property}::${escapeData(message)}`;
}
