// /skill page and its markdown twin. Both render from the skill record, so the
// version, digest, archive URL, and install commands the page shows are the
// record's own values and cannot drift from /skill.json.
//
// Voice: the trust paragraph is VOICE.md Register 1 (third-person, failure
// mode first). Command sections are Register 2 imperative.

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SKILL_HOSTED_INSTALL_MIN_ANC, SKILL_NAME, SKILL_VERSION_POINTER_PATH } from '../shared/skill-package-routes';
import { renderMarkdown } from './render.mjs';

const ARCHIVE_FILE = `${SKILL_NAME}.tar.gz`;

const HOST_LABELS = {
  claude_code: 'Claude Code',
  codex: 'Codex',
  cursor: 'Cursor',
  factory: 'Factory Droid',
  kiro: 'Kiro',
  opencode: 'OpenCode',
};

function hostLabel(host) {
  return HOST_LABELS[host] ?? host;
}

function digestHex(digest) {
  return digest.replace(/^sha256:/, '');
}

function fenced(lines) {
  return ['```bash', ...lines, '```', ''];
}

/** The page's H1, its `<title>` and its title in `llms-full.txt`. */
export const skillPageTitle = (record) => `How do I install the ${record.name} skill?`;

/**
 * Build the markdown body for /skill. The same body is written to
 * dist/skill.md (twin for `Accept: text/markdown` agents) and fed through
 * the unified+rehype pipeline to produce dist/skill.html.
 *
 * @param {import('./skill.mjs').SkillRecord} record the skill record from buildSkillRecord()
 * @returns {string} markdown body
 */
export function buildSkillMarkdown(record) {
  const hosts = Object.keys(record.install);
  const { url, digest } = record.source;
  const origin = new URL(url).origin;
  const lines = [];

  lines.push(`# ${skillPageTitle(record)}`);
  lines.push('');
  lines.push(`> ${record.description}`);
  lines.push('');
  lines.push(
    `Install the skill with \`anc skill install <host>\`, or download and verify the package by hand. One skill, one package: version \`${record.version}\`, digest \`${digest}\`. The agent picks up \`SKILL.md\` on next launch. The same machine-readable record is at [\`/skill.json\`](/skill.json).`,
  );
  lines.push('');

  lines.push('## Install with anc');
  lines.push('');
  lines.push(
    `\`anc skill install\` installs the hosted package from \`anc\` ${SKILL_HOSTED_INSTALL_MIN_ANC} on. Run \`anc --version\`. Below ${SKILL_HOSTED_INSTALL_MIN_ANC}, use the manual install below.`,
  );
  lines.push('');
  for (const host of hosts) {
    lines.push(`### ${hostLabel(host)}`);
    lines.push('');
    lines.push(...fenced([record.install[host]]));
  }
  lines.push('To install into every known host in one run:');
  lines.push('');
  lines.push(...fenced(['anc skill install --all']));

  lines.push('## Manual install');
  lines.push('');
  lines.push(
    'For a host `anc` does not map, or an `anc` below ' +
      `${SKILL_HOSTED_INSTALL_MIN_ANC}. Replace \`<dest>\` with the host's skills directory plus \`agent-native-cli\` (the paths are in \`destinations\` in [\`/skill.json\`](/skill.json)). The \`rm -rf\` clears an older install first, so no file a newer version dropped stays behind. Each step runs only when the one before it succeeded, so a failed download or checksum leaves the current install untouched. On Linux, use \`sha256sum -c -\` in place of \`shasum -a 256 -c -\`.`,
  );
  lines.push('');
  lines.push(
    ...fenced([
      `curl -fsSL -o ${ARCHIVE_FILE} ${url} \\`,
      `  && echo "${digestHex(digest)}  ${ARCHIVE_FILE}" | shasum -a 256 -c - \\`,
      `  && rm -rf <dest> && mkdir -p <dest> && tar -xzf ${ARCHIVE_FILE} -C <dest>`,
    ]),
  );

  lines.push('## Install with npx skills');
  lines.push('');
  lines.push('The third-party `skills` CLI reads the same index on this site and checks the same digest:');
  lines.push('');
  lines.push(...fenced([`npx skills add ${origin} --skill agent-native-cli -g -a <agent> -y`]));
  lines.push(
    "`<agent>` is the `skills` CLI's agent name (`claude-code` for Claude Code). `-g` installs at user scope, where the destinations above are, and `-y` answers the prompts an agent cannot. It runs third-party code on your machine.",
  );
  lines.push('');

  lines.push('## Update');
  lines.push('');
  lines.push(...fenced([record.update]));
  lines.push(
    `\`anc skill update\` replaces the install directory, so local edits there are lost. The skill checks for a newer version on its own: \`bin/check-update\` reads \`${SKILL_VERSION_POINTER_PATH}\`.`,
  );
  lines.push('');

  lines.push('## Uninstall');
  lines.push('');
  lines.push(...fenced([record.uninstall]));

  lines.push('## Trust model');
  lines.push('');
  lines.push(
    "Piping a remote shell script into the local shell is the failure mode this install path rejects. The record and the archive both come from anc.dev over HTTPS, and the install checks the archive's SHA-256 against the record's digest before anything reaches the install directory. The check proves the archive is the one the record names. It adds no second root of trust: the record is only as trustworthy as anc.dev.",
  );
  lines.push('');

  lines.push('## Programmatic');
  lines.push('');
  lines.push(
    "Agents fetch [`/skill.json`](/skill.json) for the canonical record: `Content-Type: application/json`, and `Accept: text/markdown` returns the JSON unchanged. The archive is a single file at the record's `source.url`.",
  );
  lines.push('');

  return lines.join('\n');
}

/**
 * Render the skill markdown to HTML via the existing unified+rehype pipeline.
 *
 * @param {import('./skill.mjs').SkillRecord} record the skill record
 * @returns {Promise<{ markdown: string, html: string }>}
 */
export async function renderSkillPage(record) {
  const markdown = buildSkillMarkdown(record);
  const html = await renderMarkdown(markdown);
  return { markdown, html };
}

/**
 * Write dist/skill.md from a prebuilt markdown body.
 *
 * @param {string} markdown
 * @param {string} distDir
 */
export async function emitSkillMarkdown(markdown, distDir) {
  await writeFile(join(distDir, 'skill.md'), markdown);
}
