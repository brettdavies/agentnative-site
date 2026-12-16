// hmacClientIp is the one derivation every client-IP key goes through.

import { describe, expect, test } from 'bun:test';
import { ClientKeyConfigError, hmacClientIp } from '../src/worker/client-key';
import { clientIpHmac, TEST_CLIENT_IP_HMAC_SECRET } from './helpers/client-key';
import { withLogCapture } from './helpers/log-capture';

const env = { CLIENT_IP_HMAC_SECRET: TEST_CLIENT_IP_HMAC_SECRET };

describe('hmacClientIp', () => {
  test('is the HMAC-SHA-256 of the exact string under the secret, not a plain hash of the address', async () => {
    for (const address of ['203.0.113.9', '2001:db8:1::/48']) {
      const key = await hmacClientIp(env, address);
      expect(key).toBe(clientIpHmac(address));
      expect(key).not.toContain(address);
    }
    expect(await hmacClientIp({ CLIENT_IP_HMAC_SECRET: 'another' }, '203.0.113.9')).not.toBe(
      clientIpHmac('203.0.113.9'),
    );
  });

  test('answers null for no address', async () => {
    expect(await hmacClientIp(env, null)).toBeNull();
  });

  test('throws with the secret unset or empty, address or not, and logs its name', async () => {
    for (const secret of [undefined, '']) {
      for (const address of ['203.0.113.9', null]) {
        const { result, records } = await withLogCapture(() =>
          hmacClientIp({ CLIENT_IP_HMAC_SECRET: secret }, address).then(
            () => null,
            (err: unknown) => err,
          ),
        );
        expect(result).toBeInstanceOf(ClientKeyConfigError);
        expect(records.map((r) => [r.level, r.record.scope, r.record.error])).toEqual([
          ['error', 'client-key', 'CLIENT_IP_HMAC_SECRET missing'],
        ]);
      }
    }
  });
});
