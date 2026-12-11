// The footer's ask-an-AI links, read back as the prompt each one hands its
// assistant.

import { AI_PROVIDERS } from '../../src/build/shell.mjs';

export const CLI_ASK_AI_PROMPT =
  'Summarize the agent-native CLI standard from https://anc.dev/llms-full.txt — what are the eight principles and why do they matter for AI agents using CLI tools?';

export const WEB_ASK_AI_PROMPT =
  'Summarize the agent-readiness website audit from https://anc.dev/llms-full.txt: what does it check and why does it matter for AI agents using websites?';

/** `set` is the lane marker on the link's row, null on a page with one row. */
export type AskAiLink = { set: string | null; prompt: string | null };

export async function askAiLinks(html: string): Promise<AskAiLink[]> {
  const links: AskAiLink[] = [];
  let set: string | null = null;
  await new HTMLRewriter()
    .on('.ai-summary__icons', {
      element(el) {
        set = el.getAttribute('data-ask-lane');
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
  return links;
}

/** The links of a page that belongs to one lane: one per provider. */
export function oneSet(prompt: string): AskAiLink[] {
  return AI_PROVIDERS.map(() => ({ set: null, prompt }));
}

/** The links of a page that follows the CLI | Website segment. */
export function bothSets(): AskAiLink[] {
  return [
    ...AI_PROVIDERS.map(() => ({ set: 'cli', prompt: CLI_ASK_AI_PROMPT })),
    ...AI_PROVIDERS.map(() => ({ set: 'web', prompt: WEB_ASK_AI_PROMPT })),
  ];
}
