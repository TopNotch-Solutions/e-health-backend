'use strict';

const { decodeTemplate, encryptTemplate, decryptTemplate, toBase64 } = require('./templateCrypto');

const sample = Buffer.alloc(512, 9);

describe('fingerprint template crypto', () => {
  test('encrypts and decrypts a 512-byte Hikvision template', () => {
    const stored = encryptTemplate(sample);
    expect(stored.startsWith('v1:')).toBe(true);
    expect(decryptTemplate(stored).equals(sample)).toBe(true);
  });

  test('rejects templates that are too short', () => {
    expect(() => decodeTemplate(Buffer.alloc(32))).toThrow(/256/);
  });

  test('accepts base64 templates', () => {
    const decoded = decodeTemplate(toBase64(sample));
    expect(decoded.equals(sample)).toBe(true);
  });

  test('ciphertext differs across encryptions of the same template', () => {
    expect(encryptTemplate(sample)).not.toBe(encryptTemplate(sample));
  });
});
