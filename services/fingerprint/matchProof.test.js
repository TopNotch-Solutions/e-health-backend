'use strict';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-match-proof';

const { signMatch, verifyMatchProof, resetMatchSecretCache } = require('./matchProof');

beforeEach(() => {
  resetMatchSecretCache();
});

describe('matchProof', () => {
  const template = Buffer.alloc(512, 7).toString('base64');
  const userId = 'user-42';

  test('signs and verifies a fresh match proof', () => {
    const timestamp = Date.now();
    const proof = signMatch({ userId, templateBase64: template, timestamp });
    expect(proof.match_token).toMatch(/^[a-f0-9]{64}$/);
    expect(
      verifyMatchProof({
        userId,
        templateBase64: template,
        matchToken: proof.match_token,
        timestamp: proof.timestamp,
      })
    ).toBe(true);
  });

  test('rejects a tampered token', () => {
    const timestamp = Date.now();
    const proof = signMatch({ userId, templateBase64: template, timestamp });
    const tampered = `${'0'.repeat(63)}${proof.match_token.endsWith('0') ? '1' : '0'}`;
    try {
      verifyMatchProof({
        userId,
        templateBase64: template,
        matchToken: tampered,
        timestamp,
      });
      throw new Error('expected verifyMatchProof to throw');
    } catch (err) {
      expect(err.statusCode).toBe(401);
      expect(err.message).toMatch(/rejected|JWT_SECRET/i);
    }
  });

  test('rejects an expired proof', () => {
    const timestamp = Date.now() - 11 * 60 * 1000;
    const proof = signMatch({ userId, templateBase64: template, timestamp });
    try {
      verifyMatchProof({
        userId,
        templateBase64: template,
        matchToken: proof.match_token,
        timestamp,
      });
      throw new Error('expected verifyMatchProof to throw');
    } catch (err) {
      expect(err.statusCode).toBe(401);
      expect(err.message).toMatch(/expired/i);
    }
  });
});
