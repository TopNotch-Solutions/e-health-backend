'use strict';

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const device = require('./device');
const { AGENT_PORT, DEVICE_MODEL } = require('./constants');

const PORT = AGENT_PORT;
const app = express();

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  next();
});

app.use(cors({
  origin: true,
  credentials: false,
}));

app.options('*', (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.sendStatus(204);
});

app.use(express.json({ limit: '2mb' }));

function sendError(res, err) {
  const status = err.statusCode || 400;
  return res.status(status).json({
    success: false,
    message: err.message || 'Fingerprint agent error',
  });
}

app.get('/status', async (req, res) => {
  try {
    const status = await device.getStatusDetailed();
    res.json({
      success: true,
      data: {
        agent: true,
        model: DEVICE_MODEL,
        ...status,
      },
    });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/capture', async (req, res) => {
  try {
    const result = await device.capture({ mockKey: req.body?.mock_key });
    res.json({
      success: true,
      message: 'Fingerprint captured',
      data: {
        template: result.template_base64,
        quality: result.quality,
        model: result.model,
        device: result.device,
        driver: result.driver,
      },
    });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/enroll', async (req, res) => {
  try {
    const result = await device.enroll({ mockKey: req.body?.mock_key });
    res.json({
      success: true,
      message: 'Fingerprint enrolled from scanner',
      data: {
        template: result.template_base64,
        quality: result.quality,
        model: result.model,
        device: result.device,
        driver: result.driver,
        collectTimes: result.collectTimes,
      },
    });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/match', async (req, res) => {
  try {
    const probe = req.body?.probe || req.body?.template;
    const candidates = req.body?.candidates || [];
    console.log(`[match] probe bytes≈${String(probe || '').length} candidates=${candidates.length}`);
    const result = await device.matchProbe({
      probeBase64: probe,
      candidates,
    });
    console.log(`[match] ok user=${result.user_id} method=${result.method}`);
    res.json({
      success: true,
      message: 'Fingerprint matched',
      data: result,
    });
  } catch (err) {
    console.log(`[match] failed: ${err.message}`);
    sendError(res, err);
  }
});

if (require.main === module) {
  app.listen(PORT, '127.0.0.1', async () => {
    const { matchSecret } = require('./matchProof');
    const secretSource = process.env.FINGERPRINT_MATCH_SECRET
      ? 'FINGERPRINT_MATCH_SECRET'
      : (process.env.JWT_SECRET ? 'JWT_SECRET' : 'built-in-dev-default');
    console.log(`Fingerprint agent listening on http://127.0.0.1:${PORT}`);
    console.log(`Device: ${DEVICE_MODEL}`);
    console.log(`Match proof secret: ${secretSource} (${matchSecret().length} chars)`);
    const status = await device.getStatusDetailed();
    console.log(JSON.stringify(status, null, 2));
    if (!status.available) {
      console.log('\nTroubleshooting:');
      (status.usb?.hints || [status.error]).forEach((hint) => console.log(`- ${hint}`));
    }
  });
}

module.exports = app;
