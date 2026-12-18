// Length limits that MCP clients and registry checks apply to the strings a
// server sends: its instructions and each tool description at session start,
// and the text of a tool's result. tests/mcp-client-limits.test.ts reads the
// session-start strings against these records and tests/mcp-result-size.test.ts
// reads a result, so a limit is written down here once and enforced from here.

export type MetadataSurface =
  | 'server-instructions'
  | 'tool-description-upfront'
  | 'tool-description-tool-search'
  | 'tool-result'
  | 'tool-result-declared';

export type LimitUnit = 'characters' | 'utf8-bytes';

/**
 * - `cut`: past the value the model is not shown the text: a session-start
 *   string loses its tail, a tool result is replaced by a file reference.
 * - `warn`: a check reports text past the value and nothing is dropped.
 * - `lead`: the source asks for the most important details within the value.
 */
export type LimitEffect = 'cut' | 'warn' | 'lead';

export interface LimitSource {
  /** Null only when the source is described rather than named. */
  url: string | null;
  described?: string;
  /** The exact sentence the limit rests on. */
  quote: string;
  /** ISO date the source was read. */
  readOn: string;
}

export interface ClientLimit {
  id: string;
  client: string;
  appliesTo: readonly MetadataSurface[];
  value: number;
  unit: LimitUnit;
  effect: LimitEffect;
  /** First client version the limit applies to, inclusive. Null when it is not tied to a version. */
  fromVersion: string | null;
  /** First client version the limit no longer applies to, exclusive. Null while it is in force. */
  untilVersion: string | null;
  sources: readonly LimitSource[];
}

const CLAUDE_CODE_DOCS = 'https://code.claude.com/docs/en/mcp';
const CLAUDE_CODE_CHANGELOG = 'https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md';
const CLAUDE_CODE_SHORTER_LIMIT_QUOTE =
  'Before v2.1.296, the shorter limit was 2,048 characters, and before v2.1.295 it applied to every tool description, including one loaded through tool search.';
const READ_ON = '2026-11-11';

/**
 * Every known client limit, one record each.
 *
 * A record is refreshed, never rewritten or deleted. Refresh each one on every
 * `SPEC_REVISION` bump and on any report that a client cut this server's text:
 * fetch each `url`, find the quoted sentence, and update `quote` and `readOn`
 * when the wording changed and the value did not. When a client changes a
 * limit, give the old record an `untilVersion` and append a new record, as
 * `claude-code-upfront-2048` and `claude-code-upfront-4096` show. When a source
 * stops stating a limit, keep the record and add a source that notes the
 * removal.
 *
 * Characters are UTF-16 code units, which equals a client's count when it counts
 * code units and is never lower when it counts code points. UTF-8 bytes are at
 * least the code-unit count for every string, so a prefix within a byte limit is
 * also within the same number of characters.
 */
export const CLIENT_LIMITS: readonly ClientLimit[] = [
  {
    id: 'claude-code-all-2048',
    client: 'Claude Code',
    appliesTo: ['server-instructions', 'tool-description-upfront', 'tool-description-tool-search'],
    value: 2048,
    unit: 'characters',
    effect: 'cut',
    fromVersion: '2.1.84',
    untilVersion: '2.1.295',
    sources: [
      {
        url: CLAUDE_CODE_CHANGELOG,
        quote:
          'MCP tool descriptions and server instructions are now capped at 2KB to prevent OpenAPI-generated servers from bloating context',
        readOn: READ_ON,
      },
      { url: CLAUDE_CODE_DOCS, quote: CLAUDE_CODE_SHORTER_LIMIT_QUOTE, readOn: READ_ON },
    ],
  },
  {
    id: 'claude-code-upfront-2048',
    client: 'Claude Code',
    appliesTo: ['server-instructions', 'tool-description-upfront'],
    value: 2048,
    unit: 'characters',
    effect: 'cut',
    fromVersion: '2.1.295',
    untilVersion: '2.1.296',
    sources: [{ url: CLAUDE_CODE_DOCS, quote: CLAUDE_CODE_SHORTER_LIMIT_QUOTE, readOn: READ_ON }],
  },
  {
    id: 'claude-code-tool-search-16384',
    client: 'Claude Code',
    appliesTo: ['tool-description-tool-search'],
    value: 16384,
    unit: 'characters',
    effect: 'cut',
    fromVersion: '2.1.295',
    untilVersion: null,
    sources: [
      {
        url: CLAUDE_CODE_CHANGELOG,
        quote:
          'Changed MCP tool descriptions the model loads through tool search to be cut at 16,384 characters instead of 2,048',
        readOn: READ_ON,
      },
      {
        url: CLAUDE_CODE_DOCS,
        quote: 'The description of a tool that Claude loads through tool search: 16,384 characters',
        readOn: READ_ON,
      },
    ],
  },
  {
    id: 'claude-code-upfront-4096',
    client: 'Claude Code',
    appliesTo: ['server-instructions', 'tool-description-upfront'],
    value: 4096,
    unit: 'characters',
    effect: 'cut',
    fromVersion: '2.1.296',
    untilVersion: null,
    sources: [
      {
        url: CLAUDE_CODE_CHANGELOG,
        quote:
          'Changed the default limit on MCP tool descriptions sent up front and on MCP server instructions from 2,048 to 4,096 characters',
        readOn: READ_ON,
      },
      {
        url: CLAUDE_CODE_DOCS,
        quote: 'Server instructions, and the description of a tool that loads upfront: 4,096 characters',
        readOn: READ_ON,
      },
    ],
  },
  {
    id: 'tool-registry-check-2048',
    client: 'a tool-registry check',
    appliesTo: ['server-instructions', 'tool-description-upfront', 'tool-description-tool-search'],
    value: 2048,
    unit: 'utf8-bytes',
    effect: 'warn',
    fromVersion: null,
    untilVersion: null,
    sources: [
      {
        url: null,
        described:
          'The check is described, not named: its fix line and 2,048-byte threshold as reported on 2026-11-11. The check itself was not read.',
        quote:
          'Keep each tool description and the server instructions field at or below 2 KB, and put critical guidance first',
        readOn: READ_ON,
      },
    ],
  },
  // The same page (read 2026-12-17) caps a result at 25,000 tokens ("the default maximum is 25,000 tokens"), which no
  // code here counts.
  // A proxy tokenizer (cl100k_base, not Claude's) puts this server's JSON answers at about 3.7 characters a token, so
  // 50,000 characters is about 13,500 tokens: the character limit binds first, and it is the one a test can measure.
  {
    id: 'claude-code-tool-result-50000',
    client: 'Claude Code',
    appliesTo: ['tool-result'],
    value: 50000,
    unit: 'characters',
    effect: 'cut',
    fromVersion: '2.1.51',
    untilVersion: null,
    sources: [
      {
        url: CLAUDE_CODE_CHANGELOG,
        quote: 'Tool results larger than 50K characters are now persisted to disk (previously 100K).',
        readOn: '2026-12-17',
      },
      {
        url: CLAUDE_CODE_DOCS,
        quote:
          "for a tool that doesn't declare anthropic/maxResultSizeChars, Claude Code saves a successful result with no image content to a file once it's longer than 50,000 characters, whatever its token count.",
        readOn: '2026-12-17',
      },
    ],
  },
  // A tool raises its own threshold with `_meta["anthropic/maxResultSizeChars"]`, and Claude Code clamps the value to
  // 500,000. From 2.1.91 the annotation raised the character threshold; until 2.1.98 a result past the 25,000-token
  // limit was still saved to a file, so a tool that declares one is under the 50,000-character record above on those
  // versions and on every client that ignores the annotation.
  {
    id: 'claude-code-tool-result-declared-500000',
    client: 'Claude Code',
    appliesTo: ['tool-result-declared'],
    value: 500000,
    unit: 'characters',
    effect: 'cut',
    fromVersion: '2.1.98',
    untilVersion: null,
    sources: [
      {
        url: CLAUDE_CODE_DOCS,
        quote:
          "Claude Code raises that tool's threshold to the annotated value, up to a hard ceiling of 500,000 characters.",
        readOn: '2026-12-17',
      },
      {
        url: CLAUDE_CODE_CHANGELOG,
        quote:
          'Added MCP tool result persistence override via `_meta["anthropic/maxResultSizeChars"]` annotation (up to 500K), allowing larger results like DB schemas to pass through without truncation',
        readOn: '2026-12-17',
      },
      {
        url: CLAUDE_CODE_CHANGELOG,
        quote:
          'Fixed MCP tools with `_meta["anthropic/maxResultSizeChars"]` not bypassing the token-based persist layer',
        readOn: '2026-12-17',
      },
    ],
  },
  {
    id: 'chatgpt-codex-lead-512',
    client: 'ChatGPT and Codex',
    appliesTo: ['server-instructions'],
    value: 512,
    unit: 'characters',
    effect: 'lead',
    fromVersion: null,
    untilVersion: null,
    sources: [
      {
        url: 'https://developers.openai.com/plugins/build/mcp-server',
        quote: 'Keep the most important details in the first 512 characters.',
        readOn: READ_ON,
      },
    ],
  },
];

export const RESULT_SIZE_META_KEY = 'anthropic/maxResultSizeChars';

/**
 * The threshold the tools that answer with a scorecard declare, in characters of
 * the compact JSON text, per lane. Each is the largest answer measured with
 * `summary_html` carried, which only a call that asks for it returns, times
 * about 1.8, and under the 500,000 of `claude-code-tool-result-declared-500000`:
 *
 * - website: 196,973, an unsaved run of a stub site that serves a page, a
 *   robots.txt, an llms.txt, an openapi.json and a server card whose /mcp answers
 *   every request with an empty object, which fails the most rows of any site the
 *   test builds. The stub of one bare page gives 131,435, and anc.dev is 102,369.
 * - cli: 55,960, `cf-v1.1.0`, the largest of the 96 committed scorecards, as a
 *   result with no page of its own.
 *
 * Without `summary_html` the largest CLI answer is 43,140 and the largest anc.dev
 * answer is 27,651, but a website scorecard with that many failing rows is 78,289
 * on its own, so a client that ignores the declaration saves it to a file.
 * `tests/mcp-result-size.test.ts` measures each of these and holds it to the
 * declared value, and the bare page and the committed CLI scorecards to 50,000.
 */
export const DECLARED_RESULT_CHARS = { website: 350_000, cli: 100_000 } as const;

/** The `_meta` a scorecard tool declares in `tools/list`. */
export function resultSizeMeta(lane: keyof typeof DECLARED_RESULT_CHARS): Record<string, number> {
  return { [RESULT_SIZE_META_KEY]: DECLARED_RESULT_CHARS[lane] };
}

function inForce(limit: ClientLimit): boolean {
  return limit.untilVersion === null;
}

/** Every `cut` record still in force: the whole string fits each. */
export function budgetLimits(surface: MetadataSurface): ClientLimit[] {
  return CLIENT_LIMITS.filter((l) => l.appliesTo.includes(surface) && l.effect === 'cut' && inForce(l));
}

/** Every `cut` record that has ended and every `warn` record: the critical items end inside each. */
export function criticalLimits(surface: MetadataSurface): ClientLimit[] {
  return CLIENT_LIMITS.filter(
    (l) => l.appliesTo.includes(surface) && ((l.effect === 'cut' && !inForce(l)) || l.effect === 'warn'),
  );
}

/** Every `lead` record: the purpose and the guide pointer end inside each. */
export function leadLimits(surface: MetadataSurface): ClientLimit[] {
  return CLIENT_LIMITS.filter((l) => l.appliesTo.includes(surface) && l.effect === 'lead');
}

const utf8 = new TextEncoder();

export function measure(text: string, unit: LimitUnit): number {
  return unit === 'characters' ? text.length : utf8.encode(text).length;
}
