// surface.ts on the homepage's two lane URLs. `/cli` ships the CLI radio
// checked, and a stored preference must not move it: an empty or invalid store
// reads as Website, so restoring it would flip every first-time visitor of
// `/cli` to the other pane the moment the script ran. A visit never writes.

import { describe, expect, test } from 'bun:test';

type Radio = { id: string; checked: boolean; addEventListener: (type: string, listener: () => void) => void };

type Visit = { pathname: string; search?: string; stored: string | null; shipsChecked: 'cli' | 'web' };

async function visit(opts: Visit): Promise<{ cli: boolean; web: boolean; writes: string[] }> {
  // One radio group: checking a radio unchecks its sibling, as a browser does.
  let checkedId = opts.shipsChecked === 'cli' ? 's-cli' : 's-web';
  const radio = (id: string): Radio => ({
    id,
    get checked() {
      return checkedId === id;
    },
    set checked(value: boolean) {
      if (value) checkedId = id;
    },
    addEventListener() {},
  });
  const cli = radio('s-cli');
  const web = radio('s-web');
  const writes: string[] = [];
  const doc = {
    readyState: 'complete',
    documentElement: { dataset: {} as Record<string, string | undefined> },
    getElementById: (id: string) => ({ 's-cli': cli, 's-web': web })[id] ?? null,
    querySelector: () => null,
    addEventListener() {},
  };

  // Capture descriptors, not values: these globals are absent in this runtime,
  // and later suites in the same process expect them missing.
  const keys = ['document', 'location', 'localStorage'] as const;
  const saved = keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  const install = (key: string, value: unknown): void => {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  };
  install('document', doc);
  install('location', { pathname: opts.pathname, search: opts.search ?? '', hash: '' });
  install('localStorage', {
    getItem: (key: string) => (key === 'anc-surface' ? opts.stored : null),
    setItem: (key: string, value: string) => writes.push(`${key}=${value}`),
  });
  try {
    await import(`../src/client/surface.ts?case=${encodeURIComponent(JSON.stringify(opts))}`);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as Record<string, unknown>)[key];
    }
  }
  return { cli: cli.checked, web: web.checked, writes };
}

describe('/cli keeps the lane its markup ships', () => {
  test.each([
    ['web stored', 'web'],
    ['nothing stored', null],
    ['an invalid value stored', 'nonsense'],
    ['cli stored', 'cli'],
  ] as const)('with %s the CLI radio stays checked and nothing is written', async (_label, stored) => {
    const result = await visit({ pathname: '/cli', stored, shipsChecked: 'cli' });
    expect(result).toEqual({ cli: true, web: false, writes: [] });
  });
});

describe('the homepage and an explicit lane keep their rules', () => {
  test('on / a stored website lane is restored', async () => {
    const result = await visit({ pathname: '/', stored: 'web', shipsChecked: 'web' });
    expect(result).toEqual({ cli: false, web: true, writes: [] });
  });

  test('on / a stored CLI lane is restored', async () => {
    const result = await visit({ pathname: '/', stored: 'cli', shipsChecked: 'web' });
    expect(result).toEqual({ cli: true, web: false, writes: [] });
  });

  test('on / a first visit reads as Website', async () => {
    const result = await visit({ pathname: '/', stored: null, shipsChecked: 'web' });
    expect(result).toEqual({ cli: false, web: true, writes: [] });
  });

  test('a ?lane= in the address still beats the stored lane', async () => {
    const result = await visit({ pathname: '/', search: '?lane=cli', stored: 'web', shipsChecked: 'cli' });
    expect(result).toEqual({ cli: true, web: false, writes: [] });
  });
});
