// The footer's ask-an-AI headings and questions, shared by the build's shell and
// the Worker's so a built page and a Worker page never word one differently.
//
// Each prompt is handed to a third-party assistant, which can only fetch a
// publicly reachable URL, and staging sits behind Cloudflare Access, so every
// URL names the canonical host on every build.

import { type Lane, SCORECARDS_PATH, scoreMarkdownPath } from './audit-routes';
import { CANONICAL_SITE_URL } from './site-url';

export const AI_SUMMARY_PROMPTS = {
  cli: `Summarize the agent-native CLI standard from ${CANONICAL_SITE_URL}/llms-full.txt — what are the eight principles and why do they matter for AI agents using CLI tools?`,
  web: `Summarize the agent-readiness website audit from ${CANONICAL_SITE_URL}/llms-full.txt: what does it check and why does it matter for AI agents using websites?`,
};

export const AI_SUMMARY_HEADINGS = {
  cli: 'Ask an AI about this standard',
  web: 'Ask an AI about this audit',
  scorecard: 'Ask an AI about this scorecard',
  principle: 'Ask an AI about this principle',
  leaderboard: 'Ask an AI about this leaderboard',
};

export type AskAi = { heading: string; prompt: string };

export const scorecardAskAi = (target: string): AskAi => ({
  heading: AI_SUMMARY_HEADINGS.scorecard,
  prompt: `Read ${CANONICAL_SITE_URL}${scoreMarkdownPath(target)}: how agent-ready is ${target}, and what should it fix first?`,
});

export const principleAskAi = (n: number): AskAi => ({
  heading: AI_SUMMARY_HEADINGS.principle,
  prompt: `Explain principle ${n} from ${CANONICAL_SITE_URL}/p${n}.md: what does it require and why?`,
});

// The leaderboard's twin carries both boards, so each segment's question names its own.
export const leaderboardAskAi = (): Record<Lane, AskAi> => {
  const twin = `${CANONICAL_SITE_URL}${SCORECARDS_PATH}.md`;
  const about = (question: string): AskAi => ({
    heading: AI_SUMMARY_HEADINGS.leaderboard,
    prompt: `Read ${twin}: ${question}`,
  });
  return {
    cli: about('which CLI tools lead on the CLI leaderboard, and why?'),
    web: about('which websites lead on the web leaderboard, and why?'),
  };
};
