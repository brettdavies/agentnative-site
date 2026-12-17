// The footer's ask-an-AI block, read back as the heading and the prompt each
// link hands its assistant.

import { AI_PROVIDERS } from '../../src/build/shell.mjs';

export const CLI_ASK_AI_PROMPT =
  'Summarize the agent-native CLI standard from https://anc.dev/llms-full.txt — what are the eight principles and why do they matter for AI agents using CLI tools?';

export const WEB_ASK_AI_PROMPT =
  'Summarize the agent-readiness website audit from https://anc.dev/llms-full.txt: what does it check and why does it matter for AI agents using websites?';

export const CLI_ASK_AI_HEADING = 'Ask an AI about this standard';
export const WEB_ASK_AI_HEADING = 'Ask an AI about this audit';
export const SCORECARD_ASK_AI_HEADING = 'Ask an AI about this scorecard';
export const PRINCIPLE_ASK_AI_HEADING = 'Ask an AI about this principle';
export const LEADERBOARD_ASK_AI_HEADING = 'Ask an AI about this leaderboard';

const LEADERBOARD_ASK_AI_PROMPTS = {
  cli: 'Read https://anc.dev/scorecards.md: which CLI tools lead on the CLI leaderboard, and why?',
  web: 'Read https://anc.dev/scorecards.md: which websites lead on the web leaderboard, and why?',
};

/** `set` is the lane marker on the block holding the link, null on a page with one block. */
export type AskAiLink = { set: string | null; prompt: string | null };
export type AskAiHeading = { set: string | null; text: string };
export type AskAiFooter = { links: AskAiLink[]; headings: AskAiHeading[] };

export async function askAiFooter(html: string): Promise<AskAiFooter> {
  const links: AskAiLink[] = [];
  const headings: AskAiHeading[] = [];
  let set: string | null = null;
  await new HTMLRewriter()
    .on('[data-ask-lane]', {
      element(el) {
        set = el.getAttribute('data-ask-lane');
        el.onEndTag(() => {
          set = null;
        });
      },
    })
    .on('.ai-summary__heading', {
      element() {
        headings.push({ set, text: '' });
      },
      text(chunk) {
        const heading = headings.at(-1);
        if (heading) heading.text += chunk.text;
      },
    })
    .on('a.ai-summary__link', {
      element(el) {
        // HTMLRewriter returns the attribute as written, character references included.
        const href = (el.getAttribute('href') ?? '').replaceAll('&#39;', "'").replaceAll('&amp;', '&');
        const params = new URL(href).searchParams;
        links.push({ set, prompt: params.get('q') ?? params.get('text') });
      },
    })
    .transform(new Response(html))
    .text();
  return { links, headings };
}

const LANES = ['cli', 'web'] as const;
const GENERIC = {
  cli: { heading: CLI_ASK_AI_HEADING, prompt: CLI_ASK_AI_PROMPT },
  web: { heading: WEB_ASK_AI_HEADING, prompt: WEB_ASK_AI_PROMPT },
};

function footerOf(blocks: { set: string | null; heading: string; prompt: string }[]): AskAiFooter {
  return {
    links: blocks.flatMap(({ set, prompt }) => AI_PROVIDERS.map(() => ({ set, prompt }))),
    headings: blocks.map(({ set, heading }) => ({ set, text: heading })),
  };
}

/** The footer of a page that asks about one lane: one heading, one link per provider. */
export function laneFooter(lane: 'cli' | 'web'): AskAiFooter {
  return footerOf([{ set: null, ...GENERIC[lane] }]);
}

/** A scorecard's footer. `segment` is the target as its twin's path encodes it. */
export function scorecardFooter(target: string, segment = target): AskAiFooter {
  const prompt = `Read https://anc.dev/score/${segment}/md: how agent-ready is ${target}, and what should it fix first?`;
  return footerOf([{ set: null, heading: SCORECARD_ASK_AI_HEADING, prompt }]);
}

export function principleFooter(n: number): AskAiFooter {
  const prompt = `Explain principle ${n} from https://anc.dev/p${n}.md: what does it require and why?`;
  return footerOf([{ set: null, heading: PRINCIPLE_ASK_AI_HEADING, prompt }]);
}

/** The footer of a page that follows the CLI | Website segment: both blocks, each marked with its lane. */
export function bothLanesFooter(): AskAiFooter {
  return footerOf(LANES.map((lane) => ({ set: lane, ...GENERIC[lane] })));
}

/** The leaderboard's two blocks, each asking about its own board. */
export function leaderboardFooter(): AskAiFooter {
  return footerOf(
    LANES.map((lane) => ({ set: lane, heading: LEADERBOARD_ASK_AI_HEADING, prompt: LEADERBOARD_ASK_AI_PROMPTS[lane] })),
  );
}
