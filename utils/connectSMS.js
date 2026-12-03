'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const tls = require('tls');

const smsIntermediateCa = fs.readFileSync(
  path.join(__dirname, '../certs/connectsms-intermediate.pem')
);

// ConnectSMS may not send the full certificate chain; include the intermediate
// so Node can verify the leaf certificate.
const smsCa = [...tls.rootCertificates, smsIntermediateCa];

function formatSmsDestination(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('264') && digits.length >= 11) return `0${digits.slice(3)}`;
  if (digits.startsWith('0')) return digits;
  return `0${digits}`;
}

function requestText(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        ca: smsCa,
        servername: url.hostname,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 0,
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', reject);
  });
}

async function sendConnectSms(destination, message) {
  const url = new URL(process.env.SMS_API_URL);
  url.searchParams.append('from_number', process.env.SMS_API_SENDERID || 'E-Health');
  url.searchParams.append('username', process.env.SMS_API_USERNAME);
  url.searchParams.append('password', process.env.SMS_API_PASSWORD || '');
  url.searchParams.append('destination', formatSmsDestination(destination));
  url.searchParams.append('message', message);

  const { statusCode, text } = await requestText(url);
  console.log('Self-registration SMS API response:', text);
  if (statusCode < 200 || statusCode >= 300) {
    const err = new Error(`SMS gateway rejected the message (HTTP ${statusCode}).`);
    err.statusCode = 502;
    err.gatewayBody = text;
    throw err;
  }
  return text;
}

module.exports = {
  sendConnectSms,
  formatSmsDestination,
};
