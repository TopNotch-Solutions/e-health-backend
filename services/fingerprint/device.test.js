'use strict';

const { toBase64 } = require('./templateCrypto');
const { mockTemplateFromKey, capture, getStatus, matchProbe } = require('./device');

describe('fingerprint device mock driver', () => {
  test('produces a stable 512-byte template for the same finger key', () => {
    const a = mockTemplateFromKey('nurse-right-index');
    const b = mockTemplateFromKey('nurse-right-index');
    expect(a.length).toBe(512);
    expect(a.equals(b)).toBe(true);
    expect(a.equals(mockTemplateFromKey('other-finger'))).toBe(false);
  });

  test('capture in test mode does not require the USB scanner', async () => {
    const result = await capture({ mockKey: 'desk-scanner-test' });
    expect(result.driver).toBe('mock');
    expect(result.template_base64).toBeTruthy();
    expect(result.quality).toBeGreaterThan(40);
  });

  test('status reports the mock driver while tests run', () => {
    const status = getStatus();
    expect(status.available).toBe(true);
    expect(status.mock).toBe(true);
  });

  test('matchProbe returns a signed proof for the matching candidate', async () => {
    const probe = toBase64(mockTemplateFromKey('nurse-right-index'));
    const result = await matchProbe({
      probeBase64: probe,
      candidates: [
        { id: 'u-miss', template: toBase64(mockTemplateFromKey('other-finger')) },
        { id: 'u-hit', template: probe },
      ],
    });
    expect(result.user_id).toBe('u-hit');
    expect(result.match_token).toMatch(/^[a-f0-9]{64}$/);
    expect(result.timestamp).toBeGreaterThan(0);
  });
});
