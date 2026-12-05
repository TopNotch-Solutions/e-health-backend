const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { User, Role, RefreshToken, AuditLog, Facility } = require('../models');
const { success, error } = require('../utils/response');
const fingerprintService = require('../services/fingerprintService');

function publicUser(user) {
  return {
    id: user.id,
    first_name: user.first_name,
    last_name: user.last_name,
    email: user.email,
    role: user.role.name,
    role_display: user.role.display_name,
    facility_id: user.facility_id,
    facility_name: user.facility?.name || null,
    facility_type: user.facility?.type || null,
    fingerprint_enrolled: Boolean(user.fingerprint_enrolled_at),
  };
}

const generateTokens = (user) => {
  const accessToken = jwt.sign(
    { userId: user.id, role: user.role.name, facilityId: user.facility_id },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '15m' }
  );

  const refreshToken = jwt.sign(
    { userId: user.id },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' }
  );

  return { accessToken, refreshToken };
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return error(res, 'Email and password are required', 400);
    }

    const user = await User.findOne({
      where: { email },
      include: [
        { model: Role, as: 'role' },
        { model: Facility, as: 'facility', attributes: ['id', 'name', 'type'] },
      ],
    });

    if (!user) {
      return error(res, 'Invalid credentials', 401);
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return error(res, 'Invalid credentials', 401);
    }

    if (!user.is_active) {
      return error(
        res,
        'Your account has been deactivated. Contact your system administrator.',
        403
      );
    }

    return issueLogin(req, res, user, 'login');
  } catch (err) {
    console.error('Login error:', err);
    return error(res, 'Server error', 500);
  }
};

async function issueLogin(req, res, user, action) {
  const tokens = generateTokens(user);

  await RefreshToken.create({
    id: uuidv4(),
    user_id: user.id,
    token: tokens.refreshToken,
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });

  await user.update({ last_login: new Date() });

  await AuditLog.create({
    user_id: user.id,
    action,
    resource: 'auth',
    ip_address: req.ip,
  });

  return success(res, {
    user: publicUser(user),
    ...tokens,
  }, 'Login successful');
}

exports.fingerprintCandidates = async (req, res) => {
  try {
    const candidates = await fingerprintService.listLoginCandidates();
    return success(res, {
      count: candidates.length,
      candidates,
    }, 'Fingerprint login candidates');
  } catch (err) {
    console.error('Fingerprint candidates error:', err);
    return error(res, 'Failed to load fingerprint candidates', 500);
  }
};

exports.loginFingerprint = async (req, res) => {
  try {
    const template = req.body?.template;
    if (!template) {
      return error(res, 'Fingerprint template is required', 400);
    }

    let matched = null;

    // Preferred path: local Windows agent matched with FPModule_MatchTemplate
    // and signed a short-lived proof (works with production Linux API).
    if (req.body.user_id && req.body.match_token && req.body.timestamp) {
      matched = await fingerprintService.findUserByAgentMatch({
        template,
        userId: req.body.user_id,
        matchToken: req.body.match_token,
        timestamp: req.body.timestamp,
      });
    } else {
      matched = await fingerprintService.findMatchingUser(template);
    }

    if (!matched?.user) {
      return error(res, 'Fingerprint was not recognised', 401);
    }

    const user = matched.user;
    if (!user.is_active) {
      return error(
        res,
        'Your account has been deactivated. Contact your system administrator.',
        403
      );
    }
    if (!user.role) {
      return error(res, 'Fingerprint was not recognised', 401);
    }

    return issueLogin(req, res, user, 'login_fingerprint');
  } catch (err) {
    if (err.statusCode) return error(res, err.message, err.statusCode);
    console.error('Fingerprint login error:', err);
    return error(res, 'Server error', 500);
  }
};

exports.refresh = async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return error(res, 'Refresh token required', 400);
    }

    const storedToken = await RefreshToken.findOne({
      where: { token: refreshToken, revoked: false },
    });

    if (!storedToken || new Date() > storedToken.expires_at) {
      return error(res, 'Invalid or expired refresh token', 401);
    }

    const decoded = jwt.verify(refreshToken, process.env.JWT_SECRET);
    const user = await User.findByPk(decoded.userId, {
      include: [{ model: Role, as: 'role' }],
    });

    if (!user) {
      return error(res, 'Invalid or expired refresh token', 401);
    }

    if (!user.is_active) {
      await storedToken.update({ revoked: true });
      return error(
        res,
        'Your account has been deactivated. Contact your system administrator.',
        403
      );
    }

    // Revoke old token and issue new ones
    await storedToken.update({ revoked: true });
    const tokens = generateTokens(user);

    await RefreshToken.create({
      id: uuidv4(),
      user_id: user.id,
      token: tokens.refreshToken,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    return success(res, tokens, 'Token refreshed');
  } catch (err) {
    return error(res, 'Invalid token', 401);
  }
};

exports.logout = async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (refreshToken) {
      await RefreshToken.update({ revoked: true }, { where: { token: refreshToken } });
    }

    await AuditLog.create({
      user_id: req.user.id,
      action: 'logout',
      resource: 'auth',
      ip_address: req.ip,
    });

    return success(res, null, 'Logged out successfully');
  } catch (err) {
    return error(res, 'Server error', 500);
  }
};

exports.me = async (req, res) => {
  const user = req.user;
  return success(res, {
    id: user.id,
    first_name: user.first_name,
    last_name: user.last_name,
    email: user.email,
    role: user.role.name,
    role_display: user.role.display_name,
    facility_id: user.facility_id,
    fingerprint_enrolled: Boolean(user.fingerprint_enrolled_at),
  });
};
