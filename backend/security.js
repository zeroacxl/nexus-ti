'use strict';

const fs = require('fs');
const crypto = require('crypto');
const config = require('./config');

const clients = new Map();
const violations = new Map();
const suspiciousPath =
  /(?:^|\/)(?:\.git|\.env|wp-admin|wp-login|phpmyadmin|vendor\/phpunit|cgi-bin|\.ssh)(?:\/|$)|\.(?:php|asp|aspx|jsp)(?:$|\?)/i;

function securityHeaders(contentType = 'application/json; charset=utf-8') {
  return {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Permitted-Cross-Domain-Policies': 'none',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebaseinstallations.googleapis.com https://firestore.googleapis.com https://nexus-ti-830a2.firebaseapp.com; frame-src 'self' https://nexus-ti-830a2.firebaseapp.com; frame-ancestors 'self'",
    'Cache-Control': 'no-store',
  };
}

function sendJson(res, status, data, requestId, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status, {
    ...securityHeaders(),
    ...extraHeaders,
    'X-Request-Id': requestId,
    'Content-Length': body.length,
  });
  res.end(body);
}

function requestId(req) {
  const provided = req.headers['x-request-id'];
  return /^[a-zA-Z0-9._-]{8,100}$/.test(provided || '') ? provided : crypto.randomUUID();
}

function decodeIdentityHeader(value) {
  const input = String(value || '').slice(0, 500);
  const decoded = input.replace(/=\?utf-8\?q\?([^?]+)\?=/gi, (_, encoded) => {
    try {
      const binary = encoded
        .replace(/_/g, ' ')
        .replace(/=([0-9a-f]{2})/gi, (_match, hex) =>
          String.fromCharCode(Number.parseInt(hex, 16)),
        );
      return Buffer.from(binary, 'binary').toString('utf8');
    } catch {
      return encoded;
    }
  });
  if (/[ÃÂ]/.test(decoded)) {
    try {
      return Buffer.from(decoded, 'latin1').toString('utf8');
    } catch {}
  }
  return decoded;
}

function requestIdentity(req) {
  const ip = clientAddress(req);
  const trustedLocalProxy = ip === '127.0.0.1' || ip === '::1';
  const login = trustedLocalProxy ? String(req.headers['tailscale-user-login'] || '').trim() : '';
  if (login) {
    const displayName = decodeIdentityHeader(req.headers['tailscale-user-name']) || login;
    return {
      mode: 'external',
      authenticated: true,
      displayName,
      login: login.slice(0, 320),
      ip,
      provider: 'Tailscale Serve',
    };
  }
  return {
    mode: 'local',
    authenticated: false,
    displayName: 'Equipe na rede local',
    login: '',
    ip,
    provider: 'Rede local',
  };
}

function audit(action, req, requestIdentifier, details = {}) {
  const identity = requestIdentity(req);
  const line = `${JSON.stringify({
    at: new Date().toISOString(),
    requestId: requestIdentifier,
    action,
    ip: req.socket.remoteAddress,
    accessMode: identity.mode,
    userName: identity.displayName,
    userLogin: identity.login,
    method: req.method,
    path: req.url,
    userAgent: req.headers['user-agent'] || '',
    ...details,
  })}\n`;

  fs.appendFile(config.AUDIT_FILE, line, () => {});
}

function clientAddress(req) {
  return String(req.socket.remoteAddress || 'unknown').replace(/^::ffff:/, '');
}

function registerViolation(req, reason) {
  const ip = clientAddress(req);
  const now = Date.now();
  const current = violations.get(ip) || { attempts: [], blockedUntil: 0 };
  current.attempts = current.attempts.filter(timestamp => now - timestamp < 10 * 60 * 1000);
  current.attempts.push(now);
  if (current.attempts.length >= 8) current.blockedUntil = now + 30 * 60 * 1000;
  violations.set(ip, current);
  audit('SECURITY_VIOLATION', req, requestId(req), {
    reason,
    attempts: current.attempts.length,
    blockedUntil: current.blockedUntil || null,
  });
  return current;
}

function isBlocked(req) {
  const current = violations.get(clientAddress(req));
  if (!current) return false;
  if (current.blockedUntil > Date.now()) return true;
  if (current.blockedUntil) violations.delete(clientAddress(req));
  return false;
}

function isSuspiciousRequest(req) {
  const rawUrl = String(req.url || '');
  if (rawUrl.length > 2048 || suspiciousPath.test(rawUrl)) return true;
  return !['GET', 'POST', 'PUT', 'OPTIONS', 'HEAD'].includes(req.method);
}

function consumeRateLimit(req) {
  const ip = clientAddress(req);
  const now = Date.now();
  const client = clients.get(ip) || { startedAt: now, requests: 0 };

  if (now - client.startedAt >= 60_000) {
    client.startedAt = now;
    client.requests = 0;
  }

  client.requests += 1;
  clients.set(ip, client);
  return client.requests <= config.RATE_LIMIT_PER_MINUTE;
}

function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;

  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

function requireJson(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw Object.assign(new Error('Content-Type deve ser application/json.'), { status: 415 });
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];

    req.on('data', chunk => {
      size += chunk.length;
      if (size > config.MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Requisição excede o limite de 5 MB.'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
        resolve(body);
      } catch {
        reject(Object.assign(new Error('JSON inválido.'), { status: 400 }));
      }
    });

    req.on('error', reject);
  });
}

module.exports = {
  audit,
  consumeRateLimit,
  isBlocked,
  isSameOrigin,
  isSuspiciousRequest,
  registerViolation,
  readJsonBody,
  requestIdentity,
  requestId,
  requireJson,
  securityHeaders,
  sendJson,
};
