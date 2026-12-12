// The footer's ask-an-AI block, read back as the heading and the prompt each
// link hands its assistant.

import { AI_PROVIDERS } from '../../src/build/shell.mjs';

export const CLI_ASK_AI_PROMPT =
  'Summarize the agent-native CLI standard from https://anc.dev/llms-full.txt — what are the eight principles and why do they matter for AI agents using CLI tools?';

export const WEB_ASK_AI_PROMPT =
  'Summarize the agent-readiness website audit from https://anc.dev/llms-full.txt: what does it check and why does it matter for AI agents using websites?';

export const CLI_ASK_AI_HEADING = 'Ask an AI about this standard';
export const WEB_ASK_AI_HEADING = 'Ask an AI about this audit';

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
        const params = new URL(el.getAttribute('href') ?? '').searchParams;
        links.push({ set, prompt: params.get('q') ?? params.get('text') });
      },
    })
    .transform(new Response(html))
    .text();
  return { links, headings };
}

const PROMPTS = { cli: CLI_ASK_AI_PROMPT, web: WEB_ASK_AI_PROMPT };
const HEADINGS = { cli: CLI_ASK_AI_HEADING, web: WEB_ASK_AI_HEADING };

/** The footer of a page that belongs to one lane: one heading, one link per provider. */
export function laneFooter(lane: 'cli' | 'web'): AskAiFooter {
  return {
    links: AI_PROVIDERS.map(() => ({ set: null, prompt: PROMPTS[lane] })),
    headings: [{ set: null, text: HEADINGS[lane] }],
  };
}

/** The footer of a page that follows the CLI | Website segment: both blocks, each marked with its lane. */
export function bothLanesFooter(): AskAiFooter {
  return {
    links: (['cli', 'web'] as const).flatMap((lane) => AI_PROVIDERS.map(() => ({ set: lane, prompt: PROMPTS[lane] }))),
    headings: (['cli', 'web'] as const).map((lane) => ({ set: lane, text: HEADINGS[lane] })),
  };
}
