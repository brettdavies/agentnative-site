// Pass rates: the committed snapshot read once per build, and the one text
// every page prints for a check's rate. The guides, the fix pages and
// /pass-rates take their text from the object this returns, so no surface
// formats a rate on its own.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { fixPath } from '../shared/audit-routes';
import { formatPassRate, measuredLine, NOT_MEASURED_TEXT, parsePassRateSnapshot } from '../shared/pass-rate.ts';
import { guidePath, readRemediation } from './16-guides.mjs';

export const PASS_RATES_PLACEHOLDER = '{{PASS_RATES}}';

const SNAPSHOT_FILE = 'src/data/web-audit/pass-rates.json';

// The files whose edits change the text a rate prints, so they date each page that carries one.
const TEXT_SOURCES = [
  fileURLToPath(import.meta.url),
  fileURLToPath(new URL('../shared/pass-rate.ts', import.meta.url)),
];

/**
 * Read the snapshot and fix the text each check's rate takes.
 *
 * @param {{ path: string, checkIds: string[] }} opts `checkIds` are the registry's live checks
 * @returns {Promise<{
 *   path: string,
 *   inputs: string[],
 *   warnings: string[],
 *   measured: string,
 *   rate: (id: string) => string,
 *   line: (id: string) => string,
 * }>}
 *   `inputs` are the files that date a page showing a rate; `warnings` name snapshot ids the registry lacks, which no
 *   page shows; `rate` is a check's text and `line` its sentence, which names the set and the audit days when the check
 *   has a measured rate.
 */
export async function loadPassRates({ path, checkIds }) {
  const snapshot = parsePassRateSnapshot(JSON.parse(await readFile(path, 'utf8')), SNAPSHOT_FILE);
  const live = new Set(checkIds);
  const warnings = Object.keys(snapshot.checks)
    .filter((id) => !live.has(id))
    .map((id) => `${SNAPSHOT_FILE} holds "${id}", which is not a live check; its rate is left out of every page`);
  const measured = measuredLine(snapshot);
  const rate = (id) => formatPassRate(snapshot.checks[id]);
  const line = (id) =>
    rate(id) === NOT_MEASURED_TEXT ? `Pass rate: ${rate(id)}.` : `Pass rate: ${rate(id)}. ${measured}`;
  return { path, inputs: [path, ...TEXT_SOURCES], warnings, measured, rate, line };
}

/**
 * The slot that fills /pass-rates: the set and the audit days, then one table
 * per guide that holds checks, each check linked to its fix page. The HTML
 * page and the twin carry the same markdown.
 *
 * @param {{ loaded: Awaited<ReturnType<typeof import('./16-guides.mjs').loadGuides>>, remediationPath: string, passRates: Awaited<ReturnType<typeof loadPassRates>> }} opts
 */
export async function passRatesWidget({ loaded, remediationPath, passRates }) {
  const remediation = await readRemediation(remediationPath, loaded);
  const tables = loaded.guides
    .filter((guide) => guide.checks.length > 0)
    .map((guide) => {
      const rows = guide.checks.map(
        (id) => `| [${remediation[id].question}](${fixPath(id)}) (\`${id}\`) | ${passRates.rate(id)} |`,
      );
      const heading = `### [${guide.question}](${guidePath(guide.slug)})`;
      return [heading, '', '| Check | Pass rate |', '| --- | --- |', ...rows].join('\n');
    });
  const markdown = [passRates.measured, ...tables].join('\n\n');
  return {
    placeholder: PASS_RATES_PLACEHOLDER,
    // Blank lines keep the markdown inside the wrapper rendering as markdown.
    html: `<div class="pass-rates">\n\n${markdown}\n\n</div>`,
    md: markdown,
    sources: [...passRates.inputs, loaded.guidesPath, remediationPath],
  };
}
