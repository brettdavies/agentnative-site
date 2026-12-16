// The only form in which a client address reaches a rate-limit key or an
// hourly window: HMAC-SHA-256 under the Worker's own secret. A plain hash
// would not do, because the IPv4 space is small enough to reverse by hashing
// every address. Rotating the secret starts every bucket and window over.

import { emitLog } from './telemetry/log';

export type ClientKeyEnv = { CLIENT_IP_HMAC_SECRET?: string };

export class ClientKeyConfigError extends Error {
  constructor() {
    super('CLIENT_IP_HMAC_SECRET not configured');
    this.name = 'ClientKeyConfigError';
  }
}

/**
 * The HMAC of `address`, or null when there is no address. Throws
 * ClientKeyConfigError when the secret is unset, with or without an address,
 * so an unconfigured Worker keys no bucket at all.
 */
export function hmacClientIp(env: ClientKeyEnv, address: string): Promise<string>;
export function hmacClientIp(env: ClientKeyEnv, address: string | null): Promise<string | null>;
export async function hmacClientIp(env: ClientKeyEnv, address: string | null): Promise<string | null> {
  if (!env.CLIENT_IP_HMAC_SECRET) {
    emitLog({ scope: 'client-key' }, { error: 'CLIENT_IP_HMAC_SECRET missing' }, { level: 'error' });
    throw new ClientKeyConfigError();
  }
  if (address === null) return null;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(env.CLIENT_IP_HMAC_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(address));
  return Array.from(new Uint8Array(mac), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
