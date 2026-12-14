// The day each page's search head last changed. `<title>` and the meta
// description are composed by build modules that are not among a page's dated
// inputs, because those modules also change for reasons that leave every head
// as it was. A committed record holds, for each page the build dates, a
// fingerprint of that pair and the day it last changed, and a page's content
// day is never earlier than that day.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDay } from '../shared/page-date';
import { ContentDateError, newestDate, utcDay } from './content-dates.mjs';
import { documentTitle } from './shell.mjs';

export const HEAD_RECORD_PATH = 'src/data/head-dates.json';
export const REFRESH_COMMAND = 'bun run head-dates';

const HEAD_RECORD_FILE = join(fileURLToPath(import.meta.url), '..', '..', '..', HEAD_RECORD_PATH);

/**
 * Whitespace runs in the title count as one space, as the minified page ships
 * it; attribute values reach `dist/` as written.
 *
 * @param {string} title — the `<title>` text, unescaped
 * @param {string} description — the meta description, unescaped
 * @returns {string}
 */
export function headFingerprint(title, description) {
  return createHash('sha256')
    .update(JSON.stringify([title.replace(/\s+/g, ' ').trim(), description]))
    .digest('hex')
    .slice(0, 16);
}

/**
 * The committed record. An absent or damaged one is refused, because a build
 * that read nothing from it would date every page today.
 *
 * @param {string=} file
 * @returns {Record<string, { head: string, day: string }>}
 */
export function readHeadRecord(file = HEAD_RECORD_FILE) {
  const refuse = (problem) =>
    new ContentDateError(
      `content dates: ${file} ${problem}. Restore it with \`git checkout origin/dev -- ${HEAD_RECORD_PATH}\`, then run \`${REFRESH_COMMAND}\`.`,
    );
  let record;
  try {
    record = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') throw refuse('is missing');
    if (err instanceof SyntaxError) throw refuse(`is not valid JSON (${err.message})`);
    throw err;
  }
  for (const [path, entry] of Object.entries(record)) {
    if (!isDay(entry?.day)) throw refuse(`gives ${path} the day "${entry?.day}", which is not a YYYY-MM-DD day`);
  }
  return record;
}

/**
 * @param {string=} file — the record to read, and to rewrite on `save`
 * @returns {((page: { canonicalPath: string, title: string, headTitle?: string, description: string }, inputDay: string) => string)
 *   & { save: () => { total: number, changed: string[], removed: string[] } }}
 *   a page's content day: the newer of `inputDay` and the day its head last
 *   changed, which is today for a head the record does not hold. `save`
 *   rewrites the record to the pages dated since it was loaded.
 */
export function loadHeadDates(file = HEAD_RECORD_FILE) {
  const recorded = readHeadRecord(file);
  const today = utcDay(Date.now());
  const rendered = new Map();

  const pageDate = (page, inputDay) => {
    const head = headFingerprint(documentTitle(page), page.description);
    const known = recorded[page.canonicalPath];
    const entry = known?.head === head ? known : { head, day: today };
    rendered.set(page.canonicalPath, entry);
    return newestDate([inputDay, entry.day]);
  };

  pageDate.save = () => {
    const paths = [...rendered.keys()].sort();
    // One line per page keeps a head change to a one-line diff.
    const lines = paths.map((path) => {
      const { head, day } = rendered.get(path);
      return `  ${JSON.stringify(path)}: { "head": "${head}", "day": "${day}" }`;
    });
    writeFileSync(file, `{\n${lines.join(',\n')}\n}\n`);
    return {
      total: paths.length,
      changed: paths.filter((path) => rendered.get(path) !== recorded[path]),
      removed: Object.keys(recorded).filter((path) => !rendered.has(path)),
    };
  };
  return pageDate;
}
