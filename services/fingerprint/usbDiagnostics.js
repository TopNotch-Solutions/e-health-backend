'use strict';

const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const HIKVISION_HINTS = [
  /VID_0CBA/i,
  /VID_2BDF/i,
  /VID_3151/i, // DS-K1F820-F composite HID (common on Win10/11)
  /Hikvision/i,
  /DS-K1F820/i,
];

function isLikelyHikvision(instanceId = '', friendlyName = '') {
  const hay = `${instanceId} ${friendlyName}`;
  return HIKVISION_HINTS.some((re) => re.test(hay));
}

async function listUsbDevices() {
  if (process.platform !== 'win32') {
    return { supported: false, devices: [], message: 'USB diagnostics are Windows-only' };
  }

  const script = `
$ErrorActionPreference = 'SilentlyContinue'
Get-PnpDevice | Where-Object {
  $_.InstanceId -match 'USB\\\\|HID\\\\'
} | ForEach-Object {
  [PSCustomObject]@{
    Status = $_.Status
    Class = $_.Class
    FriendlyName = $_.FriendlyName
    InstanceId = $_.InstanceId
  }
} | ConvertTo-Json -Compress
`.trim();

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-Command', script],
      { windowsHide: true, maxBuffer: 4 * 1024 * 1024 }
    );
    const parsed = JSON.parse(stdout || '[]');
    const devices = Array.isArray(parsed) ? parsed : [parsed];
    return { supported: true, devices };
  } catch (err) {
    return {
      supported: false,
      devices: [],
      message: err.message || 'Could not query Windows USB devices',
    };
  }
}

async function diagnoseUsb() {
  const listed = await listUsbDevices();
  if (!listed.supported) {
    return {
      windowsUsbOk: null,
      hikvisionEnumerated: false,
      unknownUsbDevices: [],
      hints: [listed.message || 'USB diagnostics unavailable'],
    };
  }

  const unknownUsbDevices = listed.devices.filter((d) => (
    d.Status && d.Status !== 'OK'
    && /Unknown USB Device|Device Descriptor Request Failed/i.test(d.FriendlyName || '')
  ));

  const hikvisionMatches = listed.devices.filter((d) => (
    d.Status === 'OK' && isLikelyHikvision(d.InstanceId, d.FriendlyName)
  ));

  const hidOk = listed.devices.filter((d) => (
    d.Status === 'OK'
    && /HID-compliant device|USB Input Device/i.test(d.FriendlyName || '')
    && /VID_/i.test(d.InstanceId || '')
  ));

  const hints = [];
  if (hikvisionMatches.length === 0) {
    hints.push(
      'Windows has not enumerated a Hikvision DS-K1F820-F HID device. The red light can be on while USB data still fails.'
    );
  }
  if (unknownUsbDevices.length > 0) {
    hints.push(
      'Device Manager shows “Unknown USB Device (Device Descriptor Request Failed)”. Unplug the scanner, use a direct USB-A port (not a hub/dock), then replug.'
    );
  }
  hints.push(
    'In Device Manager, confirm a new “HID-compliant device” / “USB Input Device” appears when you plug the scanner in.'
  );
  hints.push(
    'Try another cable/port, disable USB selective suspend, and close iVMS-4200 or other fingerprint demos that may lock the device.'
  );

  return {
    windowsUsbOk: unknownUsbDevices.length === 0,
    hikvisionEnumerated: hikvisionMatches.length > 0,
    hikvisionDevices: hikvisionMatches.slice(0, 5),
    unknownUsbDevices: unknownUsbDevices.slice(0, 5),
    hidCandidates: hidOk.slice(0, 8),
    hints,
  };
}

module.exports = {
  diagnoseUsb,
  listUsbDevices,
  isLikelyHikvision,
};
