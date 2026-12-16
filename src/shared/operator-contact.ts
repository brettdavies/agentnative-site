/**
 * The site's contact addresses. Both forward through Cloudflare Email Routing
 * on anc.dev, and the inbox they reach is set only in the zone's routing rules.
 */

/** The address the support, terms and privacy pages, `ai.txt`, `/auth.md` and the Organization node name; operator failure alerts go to it. */
export const SUPPORT_CONTACT_EMAIL = 'support@anc.dev';

/** The RFC 9116 contact `security.txt` names. */
export const SECURITY_CONTACT_EMAIL = 'security@anc.dev';

/** Sender of operator failure alerts; Email Sending accepts it because anc.dev is onboarded. */
export const ALERT_SENDER_EMAIL = 'alerts@anc.dev';
