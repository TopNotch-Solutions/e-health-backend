'use strict';

const fs = require('fs');
const path = require('path');
const {
  TEMPLATE_SIZE,
  FP_SUCCESS,
  FP_CONNECTION_ERR,
  FP_INIT_ERR,
  FP_ERROR_MESSAGES,
  SECURITY_LEVEL,
  DEVICE_MODEL,
} = require('./constants');

const IMAGE_WIDTH = 256;
const IMAGE_HEIGHT = 288;

let native = null;
let loadError = null;

function candidateDllPaths() {
  const arch = process.arch === 'ia32' ? 'x86' : 'x64';
  const envDir = process.env.HIKVISION_FP_SDK_DIR;
  const backendRoot = path.resolve(__dirname, '../..');
  const ehealthRoot = path.resolve(backendRoot, '..');
  return [
    envDir && path.join(envDir, 'FPModule_SDK.dll'),
    envDir && path.join(envDir, arch, 'FPModule_SDK.dll'),
    path.join(backendRoot, 'lib', 'hikvision', 'FPModule_SDK.dll'),
    path.join(backendRoot, 'lib', 'hikvision', arch, 'FPModule_SDK.dll'),
    path.join(ehealthRoot, 'EN-HCNetSDKV6.1.9.4_build20220412_win64', 'lib', 'FPModule_SDK.dll'),
    path.join(ehealthRoot, 'FPModule_SDK', arch, 'FPModule_SDK.dll'),
    path.join(ehealthRoot, 'FPModule_SDK', 'FPModule_SDK.dll'),
  ].filter(Boolean);
}

function resolveDll() {
  for (const candidate of candidateDllPaths()) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function fpError(code, fallback) {
  const err = new Error(FP_ERROR_MESSAGES[code] || fallback || `Fingerprint SDK error ${code}`);
  err.statusCode = code === FP_SUCCESS ? 200 : 400;
  err.sdkCode = code;
  return err;
}

function loadNative() {
  if (native || loadError) return native;
  if (process.env.NODE_ENV === 'test' && process.env.FINGERPRINT_FORCE_DEVICE !== '1') {
    loadError = new Error('Fingerprint SDK is disabled during tests');
    return null;
  }
  if (process.platform !== 'win32') {
    loadError = new Error('Hikvision USB fingerprint SDK is only available on Windows');
    return null;
  }
  const dllPath = resolveDll();
  if (!dllPath) {
    loadError = new Error(
      'FPModule_SDK.dll not found. Copy the Hikvision fingerprint module SDK (x64) into backend/lib/hikvision or set HIKVISION_FP_SDK_DIR.'
    );
    return null;
  }
  let koffi;
  try {
    koffi = require('koffi');
  } catch (err) {
    loadError = new Error(`koffi is not installed: ${err.message}`);
    return null;
  }
  try {
    const lib = koffi.load(dllPath);
    native = {
      dllPath,
      OpenDevice: lib.func('__stdcall', 'FPModule_OpenDevice', 'int', []),
      CloseDevice: lib.func('__stdcall', 'FPModule_CloseDevice', 'int', []),
      DetectFinger: lib.func('__stdcall', 'FPModule_DetectFinger', 'int', ['int *']),
      CaptureImage: lib.func('__stdcall', 'FPModule_CaptureImage', 'int', ['uint8 *', 'int *', 'int *']),
      SetTimeout: lib.func('__stdcall', 'FPModule_SetTimeout', 'int', ['int']),
      SetCollectTimes: lib.func('__stdcall', 'FPModule_SetCollectTimes', 'int', ['int']),
      FpEnroll: lib.func('__stdcall', 'FPModule_FpEnroll', 'int', ['uint8 *']),
      MatchTemplate: lib.func('__stdcall', 'FPModule_MatchTemplate', 'int', ['uint8 *', 'uint8 *', 'int']),
      GetQuality: lib.func('__stdcall', 'FPModule_GetQuality', 'int', ['uint8 *']),
      GetDeviceInfo: lib.func('__stdcall', 'FPModule_GetDeviceInfo', 'int', ['uint8 *']),
      GetSDKVersion: lib.func('__stdcall', 'FPModule_GetSDKVersion', 'int', ['uint8 *']),
    };
    return native;
  } catch (err) {
    loadError = new Error(`Failed to load FPModule_SDK.dll: ${err.message}`);
    native = null;
    return null;
  }
}

function readCString(buf) {
  const end = buf.indexOf(0);
  return buf.slice(0, end === -1 ? buf.length : end).toString('ascii').trim();
}

function withDevice(fn) {
  const sdk = loadNative();
  if (!sdk) {
    throw loadError || fpError(FP_INIT_ERR);
  }
  const opened = openWithRetry(sdk);
  if (opened !== FP_SUCCESS) {
    throw fpError(opened, 'Could not open the Hikvision DS-K1F820-F scanner');
  }
  try {
    return fn(sdk);
  } finally {
    try {
      sdk.CloseDevice();
    } catch {
      // ignore close errors
    }
  }
}

function deviceInfo(sdk) {
  const info = Buffer.alloc(64);
  const version = Buffer.alloc(64);
  sdk.GetDeviceInfo(info);
  sdk.GetSDKVersion(version);
  return {
    model: DEVICE_MODEL,
    device: readCString(info) || DEVICE_MODEL,
    sdk: readCString(version) || null,
    dll: sdk.dllPath,
  };
}

function enrollTemplate({ collectTimes = 3, timeoutSec = 20 } = {}) {
  return withDevice((sdk) => {
    sdk.SetTimeout(timeoutSec);
    sdk.SetCollectTimes(collectTimes);
    const template = Buffer.alloc(TEMPLATE_SIZE);
    const code = sdk.FpEnroll(template);
    if (code !== FP_SUCCESS) {
      throw fpError(code);
    }
    const quality = sdk.GetQuality(template);
    return {
      template,
      quality,
      collectTimes,
      ...deviceInfo(sdk),
    };
  });
}

function captureTemplate({ timeoutSec = 15 } = {}) {
  return enrollTemplate({ collectTimes: 1, timeoutSec });
}

function matchTemplates(left, right, securityLevel = SECURITY_LEVEL) {
  const sdk = loadNative();
  if (!sdk) return null;
  const a = Buffer.alloc(TEMPLATE_SIZE);
  const b = Buffer.alloc(TEMPLATE_SIZE);
  Buffer.from(left).copy(a);
  Buffer.from(right).copy(b);

  // Try the configured level first, then relax down to 1 if needed.
  // Hikvision security levels are 1 (loose) – 5 (strict).
  const levels = [...new Set([
    securityLevel,
    SECURITY_LEVEL,
    3,
    2,
    1,
  ].filter((n) => Number.isInteger(n) && n >= 1 && n <= 5))];

  for (const level of levels) {
    const code = sdk.MatchTemplate(a, b, level);
    if (code === FP_SUCCESS) return true;
  }
  return false;
}

function openWithRetry(sdk, attempts = 3) {
  let lastCode = FP_CONNECTION_ERR;
  for (let i = 0; i < attempts; i += 1) {
    lastCode = sdk.OpenDevice();
    if (lastCode === FP_SUCCESS) return lastCode;
    // Brief pause helps when the HID device has just been plugged in.
    const start = Date.now();
    while (Date.now() - start < 250) {
      // busy wait — avoid async complexity in sync SDK path
    }
  }
  return lastCode;
}

function getStatus() {
  const sdk = loadNative();
  if (!sdk) {
    return {
      available: false,
      driver: 'usb',
      model: DEVICE_MODEL,
      error: loadError ? loadError.message : 'SDK not loaded',
    };
  }
  try {
    const opened = openWithRetry(sdk);
    if (opened !== FP_SUCCESS) {
      return {
        available: false,
        driver: 'usb',
        model: DEVICE_MODEL,
        dll: sdk.dllPath,
        error: FP_ERROR_MESSAGES[opened] || `OpenDevice failed (${opened})`,
        sdkCode: opened,
      };
    }
    const info = deviceInfo(sdk);
    sdk.CloseDevice();
    return {
      available: true,
      driver: 'usb',
      ...info,
    };
  } catch (err) {
    return {
      available: false,
      driver: 'usb',
      model: DEVICE_MODEL,
      dll: sdk.dllPath,
      error: err.message,
    };
  }
}

function isLoaded() {
  return Boolean(loadNative());
}

module.exports = {
  candidateDllPaths,
  resolveDll,
  loadNative,
  enrollTemplate,
  captureTemplate,
  matchTemplates,
  getStatus,
  isLoaded,
  IMAGE_WIDTH,
  IMAGE_HEIGHT,
};
