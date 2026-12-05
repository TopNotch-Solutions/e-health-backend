'use strict';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-match-proof';

jest.mock('../models', () => ({
  User: {
    unscoped: jest.fn(),
    findByPk: jest.fn(),
  },
  Role: {},
  Facility: {},
}));

const { User } = require('../models');
const { encryptTemplate, toBase64 } = require('./fingerprint/templateCrypto');
const { mockTemplateFromKey } = require('./fingerprint/device');
const { signMatch } = require('./fingerprint/matchProof');
const fingerprintService = require('./fingerprintService');

function fakeUser(id, key, extras = {}) {
  const template = mockTemplateFromKey(key);
  const user = {
    id,
    is_active: true,
    fingerprint_template: encryptTemplate(template),
    role: { name: 'nurse', display_name: 'Nurse' },
    facility: { id: 'fac-1', name: 'Demo Hospital', type: 'hospital' },
    ...extras,
  };
  user.update = jest.fn(async (fields) => Object.assign(user, fields));
  return user;
}

describe('fingerprintService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('findMatchingUser returns the enrolled staff member', async () => {
    const wilhelm = fakeUser('u-1', 'wilhelm-right-index');
    const other = fakeUser('u-2', 'other-staff');
    User.unscoped.mockReturnValue({
      findAll: jest.fn().mockResolvedValue([wilhelm, other]),
    });

    const matched = await fingerprintService.findMatchingUser(
      toBase64(mockTemplateFromKey('wilhelm-right-index'))
    );
    expect(matched.user.id).toBe('u-1');
    expect(matched.score).toBe(100);
  });

  test('findMatchingUser returns null for an unknown finger', async () => {
    User.unscoped.mockReturnValue({
      findAll: jest.fn().mockResolvedValue([fakeUser('u-1', 'wilhelm-right-index')]),
    });
    const matched = await fingerprintService.findMatchingUser(
      toBase64(mockTemplateFromKey('unknown-finger'))
    );
    expect(matched).toBeNull();
  });

  test('enrollUser rejects a fingerprint already used by another staff member', async () => {
    const existing = fakeUser('u-1', 'shared-finger');
    User.unscoped.mockReturnValue({
      findAll: jest.fn().mockResolvedValue([existing]),
    });
    const newbie = {
      id: 'u-2',
      update: jest.fn(),
    };

    await expect(
      fingerprintService.enrollUser(newbie, toBase64(mockTemplateFromKey('shared-finger')))
    ).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringMatching(/already registered/i),
    });
    expect(newbie.update).not.toHaveBeenCalled();
  });

  test('enrollUser stores an encrypted template', async () => {
    User.unscoped.mockReturnValue({
      findAll: jest.fn().mockResolvedValue([]),
    });
    const user = { id: 'u-9', update: jest.fn().mockResolvedValue() };
    const result = await fingerprintService.enrollUser(
      user,
      toBase64(mockTemplateFromKey('new-staff')),
      { quality: 85 }
    );
    expect(result.fingerprint_enrolled).toBe(true);
    expect(user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        fingerprint_template: expect.stringMatching(/^v1:/),
        fingerprint_quality: 85,
      }),
      expect.anything()
    );
  });

  test('listLoginCandidates returns decrypted templates for the agent', async () => {
    const wilhelm = fakeUser('u-1', 'wilhelm-right-index');
    User.unscoped.mockReturnValue({
      findAll: jest.fn().mockResolvedValue([wilhelm]),
    });
    const candidates = await fingerprintService.listLoginCandidates();
    expect(candidates).toHaveLength(1);
    expect(candidates[0].id).toBe('u-1');
    expect(candidates[0].template).toBe(toBase64(mockTemplateFromKey('wilhelm-right-index')));
  });

  test('findUserByAgentMatch accepts a valid HMAC proof', async () => {
    const template = toBase64(mockTemplateFromKey('wilhelm-right-index'));
    const user = fakeUser('u-1', 'wilhelm-right-index');
    User.findByPk.mockResolvedValue(user);
    const proof = signMatch({ userId: 'u-1', templateBase64: template, timestamp: Date.now() });

    const matched = await fingerprintService.findUserByAgentMatch({
      template,
      userId: 'u-1',
      matchToken: proof.match_token,
      timestamp: proof.timestamp,
    });

    expect(matched.user.id).toBe('u-1');
    expect(matched.method).toBe('agent_sdk');
  });
});
