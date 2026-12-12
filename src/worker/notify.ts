// Operator email over Cloudflare Email Service (Email Sending, public beta),
// from and to the addresses in src/shared/operator-contact.ts. An
// environment without the `send_email` binding makes every call a no-op that
// returns 'unprovisioned'; provisioning steps in
// docs/runbooks/web-audit-operations.md § Failure notifications.
//
// Failure alerts are deduplicated per alert key through SCORE_KV (one email
// per key per hour) so a hot failure loop cannot flood the inbox or burn
// through the Email Sending quota.

import { ALERT_SENDER_EMAIL, OPERATOR_CONTACT_EMAIL } from '../shared/operator-contact';
import { emitLog } from './telemetry/log';

// Structural type for the one Email Sending call made here, narrower than the
// generated `SendEmail`, so callers and tests can pass a stub `send`.
interface EmailSender {
  send(message: { from: string; to: string; subject: string; text: string }): Promise<unknown>;
}

export interface NotifyEnv {
  EMAIL?: EmailSender;
  SCORE_KV?: KVNamespace;
}

const DEDUPE_TTL_SECONDS = 3600;

/**
 * Send one email to the operator. Never throws; `key` names the sender in
 * the `notify.send_failed` record.
 */
export async function sendOperatorEmail(
  env: NotifyEnv,
  email: { key: string; subject: string; text: string },
): Promise<'sent' | 'unprovisioned' | 'send_failed'> {
  if (!env.EMAIL) return 'unprovisioned';
  try {
    await env.EMAIL.send({
      from: ALERT_SENDER_EMAIL,
      to: OPERATOR_CONTACT_EMAIL,
      subject: email.subject,
      text: email.text,
    });
  } catch (err) {
    emitLog(
      { scope: 'notify.send_failed' },
      { key: email.key, error: err instanceof Error ? err.message : String(err) },
      { level: 'error' },
    );
    return 'send_failed';
  }
  return 'sent';
}

/**
 * Email the operator about a failure, at most once per key per hour.
 * Never throws: alerting must not add a second failure to the path that
 * is already failing. Returns 'sent' | 'deduped' | 'unprovisioned' |
 * 'send_failed' so callers and tests can observe the outcome.
 */
export async function notifyFailure(
  env: NotifyEnv,
  alert: { key: string; subject: string; text: string },
): Promise<'sent' | 'deduped' | 'unprovisioned' | 'send_failed'> {
  if (!env.EMAIL) return 'unprovisioned';
  const dedupeKey = `alert:${alert.key}`;
  try {
    if (env.SCORE_KV && (await env.SCORE_KV.get(dedupeKey)) !== null) return 'deduped';
  } catch {
    // A KV failure falls through to sending: a duplicate email beats a
    // silently dropped alert.
  }
  const result = await sendOperatorEmail(env, alert);
  if (result !== 'sent') return result;
  // Marked only after the send lands, so a failed send leaves the next
  // alert for this key free to go out.
  try {
    await env.SCORE_KV?.put(dedupeKey, '1', { expirationTtl: DEDUPE_TTL_SECONDS });
  } catch {
    // The email went out; a lost mark costs at most a duplicate.
  }
  return 'sent';
}
