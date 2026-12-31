// surface.ts on the homepage's two lane URLs. `/cli` ships the CLI radio
// checked, and a stored preference must not move it: an empty or invalid store
// reads as Website, so restoring it would flip every first-time visitor of
// `/cli` to the other pane the moment the script ran. A visit never writes.
//
// A choice made on a page whose address names a lane also rewrites the address:
// the named lane beats the stored one on load, so a reload would undo it.

import { describe, expect, test } from 'bun:test';

type Radio = { id: string; checked: boolean; addEventListener: (type: string, listener: () => void) => void };

type Lane = 'cli' | 'web';

type Visit = {
  pathname: string;
  search?: string;
  hash?: string;
  stored: string | null;
  shipsChecked: Lane;
  choose?: Lane;
};

let imports = 0;

async function visit(opts: Visit): Promise<{ cli: boolean; web: boolean; writes: string[]; replaced: string[] }> {
  // One radio group: checking a radio unchecks its sibling, as a browser does.
  let checkedId = opts.shipsChecked === 'cli' ? 's-cli' : 's-web';
  const listeners = new Map<string, Array<() => void>>();
  const radio = (id: string): Radio => ({
    id,
    get checked() {
      return checkedId === id;
    },
    set checked(value: boolean) {
      if (value) checkedId = id;
    },
    addEventListener(_type, listener) {
      listeners.set(id, [...(listeners.get(id) ?? []), listener]);
    },
  });
  const cli = radio('s-cli');
  const web = radio('s-web');
  const writes: string[] = [];
  const replaced: string[] = [];
  const doc = {
    readyState: 'complete',
    documentElement: { dataset: {} as Record<string, string | undefined> },
    getElementById: (id: string) => ({ 's-cli': cli, 's-web': web })[id] ?? null,
    querySelector: () => null,
    addEventListener() {},
  };

  // Capture descriptors, not values: these globals are absent in this runtime,
  // and later suites in the same process expect them missing.
  const keys = ['document', 'location', 'localStorage', 'history'] as const;
  const saved = keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  const install = (key: string, value: unknown): void => {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  };
  install('document', doc);
  install('location', { pathname: opts.pathname, search: opts.search ?? '', hash: opts.hash ?? '' });
  install('history', {
    state: null,
    replaceState: (_state: unknown, _title: string, url: string) => replaced.push(url),
  });
  install('localStorage', {
    getItem: (key: string) => (key === 'anc-surface' ? opts.stored : null),
    setItem: (key: string, value: string) => writes.push(`${key}=${value}`),
  });
  try {
    await import(`../src/client/surface.ts?case=${++imports}`);
    if (opts.choose) {
      // A click: the radio checks, then its change listeners run.
      const chosen = opts.choose === 'cli' ? cli : web;
      chosen.checked = true;
      for (const listener of listeners.get(chosen.id) ?? []) listener();
    }
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as Record<string, unknown>)[key];
    }
  }
  return { cli: cli.checked, web: web.checked, writes, replaced };
}

// A reload loads whatever address the page was left on. It serves the lane that
// address names, else the CLI lane on `/cli` and the website lane elsewhere.
async function chooseThenReload(from: Visit & { choose: Lane }) {
  const first = await visit(from);
  const left = first.replaced.at(-1) ?? `${from.pathname}${from.search ?? ''}${from.hash ?? ''}`;
  const { pathname, search, hash, searchParams } = new URL(left, 'https://anc.dev');
  const named = searchParams.get('lane');
  const shipsChecked = named === 'cli' || (named === null && pathname === '/cli') ? 'cli' : 'web';
  const reloaded = await visit({ pathname, search, hash, stored: from.choose, shipsChecked });
  return { first, reloaded };
}

describe('/cli keeps the lane its markup ships', () => {
  test.each([
    ['web stored', 'web'],
    ['nothing stored', null],
    ['an invalid value stored', 'nonsense'],
    ['cli stored', 'cli'],
  ] as const)('with %s the CLI radio stays checked and nothing is written', async (_label, stored) => {
    const result = await visit({ pathname: '/cli', stored, shipsChecked: 'cli' });
    expect(result).toEqual({ cli: true, web: false, writes: [], replaced: [] });
  });
});

describe('the homepage and an explicit lane keep their rules', () => {
  test('on / a stored website lane is restored', async () => {
    const result = await visit({ pathname: '/', stored: 'web', shipsChecked: 'web' });
    expect(result).toEqual({ cli: false, web: true, writes: [], replaced: [] });
  });

  test('on / a stored CLI lane is restored', async () => {
    const result = await visit({ pathname: '/', stored: 'cli', shipsChecked: 'web' });
    expect(result).toEqual({ cli: true, web: false, writes: [], replaced: [] });
  });

  test('on / a first visit reads as Website', async () => {
    const result = await visit({ pathname: '/', stored: null, shipsChecked: 'web' });
    expect(result).toEqual({ cli: false, web: true, writes: [], replaced: [] });
  });

  test('a ?lane= in the address still beats the stored lane', async () => {
    const result = await visit({ pathname: '/', search: '?lane=cli', stored: 'web', shipsChecked: 'cli' });
    expect(result).toEqual({ cli: true, web: false, writes: [], replaced: [] });
  });
});

describe('a lane choice survives a reload', () => {
  test.each([
    ['/cli', { pathname: '/cli' }, '/'],
    [
      '/cli with a query and a hash',
      { pathname: '/cli', search: '?utm_source=hn', hash: '#board' },
      '/?utm_source=hn#board',
    ],
    ['/?lane=cli', { pathname: '/', search: '?lane=cli' }, '/'],
    ['/scorecards?lane=cli', { pathname: '/scorecards', search: '?lane=cli' }, '/scorecards'],
  ])('Website chosen on %s is what a reload shows', async (_label, address, rewritten) => {
    const { first, reloaded } = await chooseThenReload({
      ...address,
      stored: null,
      shipsChecked: 'cli',
      choose: 'web',
    });
    expect({ cli: reloaded.cli, web: reloaded.web }).toEqual({ cli: false, web: true });
    expect(first.replaced).toEqual([rewritten]);
  });

  test('CLI chosen on a ?lane=web address drops the lane and keeps the rest of the query', async () => {
    const { first, reloaded } = await chooseThenReload({
      pathname: '/scorecards',
      search: '?lane=web&view=all',
      stored: null,
      shipsChecked: 'web',
      choose: 'cli',
    });
    expect({ cli: reloaded.cli, web: reloaded.web }).toEqual({ cli: true, web: false });
    expect(first.replaced).toEqual(['/scorecards?view=all']);
  });

  test.each([
    ['CLI on /cli', { pathname: '/cli', shipsChecked: 'cli' }],
    ['CLI on /, which names no lane', { pathname: '/', shipsChecked: 'web' }],
    [
      'CLI on /scorecards?view=all, which names no lane',
      { pathname: '/scorecards', search: '?view=all', shipsChecked: 'web' },
    ],
    [
      'CLI on /audit, whose ?lane= carries the listing flow',
      { pathname: '/audit', search: '?lane=web&target=example.com', shipsChecked: 'web' },
    ],
  ] as const)('%s leaves the address alone', async (_label, address) => {
    const result = await visit({ ...address, stored: null, choose: 'cli' });
    expect(result.writes).toEqual(['anc-surface=cli']);
    expect(result.replaced).toEqual([]);
  });
});
