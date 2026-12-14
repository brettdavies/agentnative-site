import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { loadInstallCommands } from '../src/build/install-commands.mjs';
import { INSTALL_PMS, nextPm, PM_LABEL, pmSwitchLabel, resolvePm } from '../src/client/install-cmd';

const CONTENT_DIR = join(import.meta.dir, '../content');

describe('loadInstallCommands', () => {
  test('reads brew + cargo install + cargo binstall fences from content/install.md', () => {
    const cmds = loadInstallCommands(CONTENT_DIR);
    expect(cmds.brew).toBe('brew install brettdavies/tap/agentnative');
    expect(cmds.cargo).toBe('cargo install agentnative');
    expect(cmds.binstall).toBe('cargo binstall agentnative');
  });
});

describe('resolvePm', () => {
  test('honors a stored brew, cargo, or binstall preference', () => {
    expect(resolvePm('brew')).toBe('brew');
    expect(resolvePm('cargo')).toBe('cargo');
    expect(resolvePm('binstall')).toBe('binstall');
  });

  test('picks randomly when nothing is stored', () => {
    expect(resolvePm(null, () => 0)).toBe('brew');
    expect(resolvePm(null, () => 0.4)).toBe('cargo');
    expect(resolvePm(null, () => 0.9)).toBe('binstall');
    expect(resolvePm('npm', () => 0)).toBe('brew');
  });
});

describe('nextPm', () => {
  test('cycles brew → cargo → binstall → brew', () => {
    expect(nextPm('brew')).toBe('cargo');
    expect(nextPm('cargo')).toBe('binstall');
    expect(nextPm('binstall')).toBe('brew');
  });
});

// WCAG 2.5.3 Label in Name, as axe 4.14 checks it: the visible label's words
// appear, in order, in the accessible name once parenthesized text is dropped.
describe('pmSwitchLabel', () => {
  test('speaks each visible label as a whole word, outside any parentheses', () => {
    const words = (text: string) =>
      text
        .replace(/\([^)]*\)/g, ' ')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter(Boolean);
    for (const pm of INSTALL_PMS) {
      expect({ pm, spoken: words(pmSwitchLabel(pm)).includes(PM_LABEL[pm]) }).toEqual({ pm, spoken: true });
    }
  });
});
