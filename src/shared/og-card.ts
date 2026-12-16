// The site-wide social card. Scorecard pages override the image URL; every
// other page names the content-hashed path and carries this alt text. One
// module so the shell emitter and the Worker template substituter cannot drift.

export { SITE_OG_IMAGE_VERSIONED_PATH } from './og-image.gen';

/** The card's stable path: always the current card, on a short cache. */
export const SITE_OG_IMAGE_PATH = '/og-image.png';

/** The card under any content hash, this build's or a retired one. */
export const SITE_OG_IMAGE_VERSIONED_RE = /^\/og-image-[0-9a-f]+\.png$/;

export const SITE_OG_IMAGE_ALT =
  'anc.dev, the agent-native standard: MUST publish a machine-readable surface, SHOULD declare how agents connect, MAY decorate for a human reader. One bar for agent-readiness, on two surfaces.';
