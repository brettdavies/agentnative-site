// The test Worker's client-key secret, and the key it must derive. The HMAC
// here is node's, so a key assertion does not lean on the code under test.

import { createHmac } from 'node:crypto';

export const TEST_CLIENT_IP_HMAC_SECRET = 'test-client-ip-hmac-secret';

export function clientIpHmac(address: string): string {
  return createHmac('sha256', TEST_CLIENT_IP_HMAC_SECRET).update(address).digest('hex');
}
