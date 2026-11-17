// A hand-built skill record and SKILL.md description for tests that call the
// discovery emitters without running the package builder.

import { buildSkillRecord } from '../../src/build/skill.mjs';

export const FIXTURE_SKILL_DESCRIPTION = 'Guide to building CLI tools that AI agents can operate reliably.';

export const FIXTURE_SKILL_RECORD = buildSkillRecord(
  {
    schema_version: 1,
    type: 'agent-skill',
    name: 'agent-native-cli',
    description: 'Build CLI tools that AI agents can operate reliably.',
    principles_url: 'https://anc.dev/p1',
    license: 'MIT OR Apache-2.0',
    destinations: { claude_code: '~/.claude/skills/agent-native-cli' },
    uninstall: 'rm -rf <install-dir>',
    skill_page_html: 'https://anc.dev/skill',
  },
  {
    version: '0.6.0',
    files: [{ digest: `sha256:${'b'.repeat(64)}`, path: 'SKILL.md', size: 10 }],
    digest: `sha256:${'a'.repeat(64)}`,
    size: 2048,
  },
  'https://example.test',
);
