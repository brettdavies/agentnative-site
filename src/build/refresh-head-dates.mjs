// `bun run head-dates`: build the site, then rewrite the head record from the
// heads the build rendered (head-dates.mjs).

import { build } from './build.mjs';
import { ContentDateError } from './content-dates.mjs';
import { HEAD_RECORD_PATH, loadHeadDates } from './head-dates.mjs';

try {
  const pageDate = loadHeadDates();
  await build({ pageDate });
  const { total, changed, removed } = pageDate.save();
  console.log(`${HEAD_RECORD_PATH}: ${total} pages recorded, ${changed.length} re-dated, ${removed.length} removed`);
} catch (err) {
  if (!(err instanceof ContentDateError)) throw err;
  console.error(`error: ${err.message}`);
  process.exit(1);
}
