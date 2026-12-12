// How a result page states that its audit was scored under a check registry
// other than the current one, and how to re-run it.
//
// The HTML notice and the markdown twin's line phrase the same decision, so
// the page and its twin cannot disagree. Right after a deploy that changes
// the registry, every stored audit reads this way until it is re-run, so the
// copy states which registry each side names and never implies a fault.

import { auditPath } from '../../shared/audit-routes';
import { escHtml } from '../../shared/esc-html';
import type { RegistryCurrency } from './registry-currency';

const HEADLINE = 'Scored under older check rules';

function scoredUnder(currency: RegistryCurrency, code: (value: string) => string): string {
  const ran =
    currency.recorded === null
      ? 'This audit recorded no check registry version'
      : `This audit ran under check registry ${code(currency.recorded)}`;
  return `${ran}; the current registry is ${code(currency.current)}.`;
}

/** The notice the page opens with when its audit is outdated; empty otherwise. */
export function registryNoticeHtml(currency: RegistryCurrency | undefined, domain: string): string {
  if (!currency?.outdated) return '';
  const code = (value: string) => `<code>${escHtml(value)}</code>`;
  const form = escHtml(auditPath({ lane: 'web', target: domain }));
  return `<section class="scorecard-audience-banner" data-web-audit-registry-outdated>
  <p class="audience-banner__headline">${HEADLINE}</p>
  <p class="audience-banner__copy">${scoredUnder(currency, code)} A fresh audit scores the site under the current checks.</p>
  <p class="audience-banner__note">Re-audit from the control above or the <a href="${form}">audit form</a>, or call the <code>audit_website</code> MCP tool.</p>
</section>
`;
}

/** The twin's line for an outdated audit, or null. */
export function registryNoticeMarkdown(
  currency: RegistryCurrency | undefined,
  domain: string,
  origin: string,
): string | null {
  if (!currency?.outdated) return null;
  const code = (value: string) => `\`${value}\``;
  const form = `${origin}${auditPath({ lane: 'web', target: domain })}`;
  const call = JSON.stringify({ url: domain });
  return `**${HEADLINE}.** ${scoredUnder(currency, code)} Re-audit at [${form}](${form}), or call the \`audit_website\` MCP tool with \`${call}\`.`;
}
