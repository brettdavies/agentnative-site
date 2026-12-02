// /skill and its markdown twin render from the record, so every fact the page
// states (version, digest, archive URL, install commands) is the record's own
// value. These cases check the page text and its rendered HTML against a
// hand-built record.

import { describe, expect, test } from 'bun:test';
import { buildSkillRecord } from '../src/build/skill.mjs';
import { buildSkillMarkdown, renderSkillPage } from '../src/build/skill-page.mjs';

const HEX = 'a1'.repeat(32);

const RECORD = buildSkillRecord(
  {
    schema_version: 1,
    type: 'agent-skill',
    name: 'agent-native-cli',
    description: 'Build CLI tools that AI agents can operate reliably.',
    principles_url: 'https://anc.dev/p1',
    license: 'MIT OR Apache-2.0',
    destinations: {
      claude_code: '~/.claude/skills/agent-native-cli',
      codex: '~/.codex/skills/agent-native-cli',
      opencode: '~/.config/opencode/skills/agent-native-cli',
    },
    uninstall: 'rm -rf <install-dir>',
    skill_page_html: 'https://anc.dev/skill',
  },
  {
    version: '0.6.0',
    files: [{ digest: `sha256:${'b'.repeat(64)}`, path: 'SKILL.md', size: 10 }],
    digest: `sha256:${HEX}`,
    size: 2048,
  },
  'https://anc.dev',
);

const markdown = buildSkillMarkdown(RECORD);

describe('buildSkillMarkdown', () => {
  test('states the version, digest, and archive URL exactly as the record has them', () => {
    expect(markdown).toContain(RECORD.version);
    expect(markdown).toContain(RECORD.source.digest);
    expect(markdown).toContain(RECORD.source.url);
  });

  test('carries each host install line, the all-hosts line, and the update line', () => {
    for (const command of Object.values(RECORD.install)) expect(markdown).toContain(command);
    expect(markdown).toContain('anc skill install --all');
    expect(markdown).toContain('anc skill update <host>');
  });

  test('the manual install block carries the record URL and the hex digest', () => {
    expect(markdown).toContain(`curl -fsSL -o agent-native-cli.tar.gz ${RECORD.source.url}`);
    expect(markdown).toContain(`echo "${HEX}  agent-native-cli.tar.gz" | shasum -a 256 -c -`);
    expect(markdown).toContain('rm -rf <dest> && mkdir -p <dest> && tar -xzf agent-native-cli.tar.gz -C <dest>');
  });

  test('the manual install block is one && chain with no comment, so a failed download or checksum stops before anything is removed', () => {
    const block = [...markdown.matchAll(/```bash\n([\s\S]*?)```/g)]
      .map((match) => match[1])
      .find((candidate) => candidate.includes('tar -xzf'));
    expect(block).toBeDefined();
    const chain = (block ?? '').replaceAll('\\\n', ' ').trim();
    expect(chain).not.toContain('\n');
    expect(chain).not.toContain('#');
    expect(chain.split('&&').map((step) => step.trim())).toEqual([
      `curl -fsSL -o agent-native-cli.tar.gz ${RECORD.source.url}`,
      `echo "${HEX}  agent-native-cli.tar.gz" | shasum -a 256 -c -`,
      'rm -rf <dest>',
      'mkdir -p <dest>',
      'tar -xzf agent-native-cli.tar.gz -C <dest>',
    ]);
    expect(markdown).toContain('`sha256sum -c -`');
  });

  test('names no git install', () => {
    for (const marker of ['git clone', 'git pull', 'git checkout', 'agentnative-skill']) {
      expect(markdown).not.toContain(marker);
    }
  });

  test('lists the third-party installer with its user-scope and non-interactive flags', () => {
    expect(markdown).toContain('npx skills add https://anc.dev --skill agent-native-cli -g -a <agent> -y');
    expect(markdown).toContain('`claude-code`');
  });

  test('gives the anc version check and the minimum version', () => {
    expect(markdown).toContain('anc --version');
    expect(markdown).toContain('0.8.0');
  });

  test('says an update replaces the install directory', () => {
    expect(markdown).toMatch(/replaces the install directory, so local edits there are lost/);
  });

  test('the trust paragraph names the HTTPS origin and adds no second root of trust', () => {
    expect(markdown).toContain('both come from anc.dev over HTTPS');
    expect(markdown).toContain('no second root of trust');
  });
});

describe('renderSkillPage', () => {
  test('renders the same markdown and an HTML body that carries the record values as text', async () => {
    const page = await renderSkillPage(RECORD);
    expect(page.markdown).toBe(markdown);
    const text = page.html
      .replace(/<[^>]+>/g, '')
      .replace(/&#x2F;/g, '/')
      .replace(/&#x26;/g, '&');
    expect(text).toContain(RECORD.source.digest);
    expect(text).toContain(RECORD.source.url);
    for (const command of Object.values(RECORD.install)) expect(text).toContain(command);
  });
});
