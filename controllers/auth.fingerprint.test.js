'use strict';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

jest.mock('../models', () => ({
  User: {},
  Role: {},
  RefreshToken: { create: jest.fn().mockResolvedValue({}) },
  AuditLog: { create: jest.fn().mockResolvedValue({}) },
  Facility: {},
}));

jest.mock('../services/fingerprintService', () => ({
  findMatchingUser: jest.fn(),
  findUserByAgentMatch: jest.fn(),
  listLoginCandidates: jest.fn(),
}));

const { RefreshToken, AuditLog } = require('../models');
const fingerprintService = require('../services/fingerprintService');
const authController = require('./auth.controller');

function mockRes() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

const staff = {
  id: 'user-1',
  first_name: 'Aina',
  last_name: 'Nangolo',
  email: 'aina@hospital.gov',
  is_active: true,
  facility_id: 'fac-1',
  fingerprint_enrolled_at: new Date(),
  role: { name: 'nurse', display_name: 'Nurse' },
  facility: { id: 'fac-1', name: 'Windhoek Central', type: 'hospital' },
  update: jest.fn().mockResolvedValue(),
};

describe('fingerprint login', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    staff.update.mockResolvedValue();
  });

  test('issues tokens when the captured template matches enrolled staff', async () => {
    fingerprintService.findMatchingUser.mockResolvedValue({ user: staff, score: 96 });
    const req = { body: { template: 'dGVzdA==' }, ip: '127.0.0.1' };
    const res = mockRes();

    await authController.loginFingerprint(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe('aina@hospital.gov');
    expect(res.body.data.user.fingerprint_enrolled).toBe(true);
    expect(res.body.data.accessToken).toBeTruthy();
    expect(res.body.data.refreshToken).toBeTruthy();
    expect(RefreshToken.create).toHaveBeenCalled();
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      action: 'login_fingerprint',
    }));
  });

  test('rejects an unknown fingerprint', async () => {
    fingerprintService.findMatchingUser.mockResolvedValue(null);
    const req = { body: { template: 'dGVzdA==' }, ip: '127.0.0.1' };
    const res = mockRes();

    await authController.loginFingerprint(req, res);

    expect(res.statusCode).toBe(401);
    expect(res.body.success).toBe(false);
    expect(RefreshToken.create).not.toHaveBeenCalled();
  });

  test('requires a template', async () => {
    const req = { body: {}, ip: '127.0.0.1' };
    const res = mockRes();
    await authController.loginFingerprint(req, res);
    expect(res.statusCode).toBe(400);
  });

  test('accepts a local-agent match proof', async () => {
    fingerprintService.findUserByAgentMatch.mockResolvedValue({ user: staff, method: 'agent_sdk' });
    const req = {
      body: {
        template: 'dGVzdA==',
        user_id: 'user-1',
        match_token: 'abc',
        timestamp: Date.now(),
      },
      ip: '127.0.0.1',
    };
    const res = mockRes();

    await authController.loginFingerprint(req, res);

    expect(fingerprintService.findUserByAgentMatch).toHaveBeenCalledWith({
      template: 'dGVzdA==',
      userId: 'user-1',
      matchToken: 'abc',
      timestamp: expect.any(Number),
    });
    expect(fingerprintService.findMatchingUser).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    expect(res.body.data.accessToken).toBeTruthy();
  });

  test('lists encrypted fingerprint candidates for the agent', async () => {
    fingerprintService.listLoginCandidates.mockResolvedValue([
      { id: 'user-1', template: 'AAA=' },
    ]);
    const req = {};
    const res = mockRes();

    await authController.fingerprintCandidates(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.count).toBe(1);
    expect(res.body.data.candidates[0].id).toBe('user-1');
  });
});
