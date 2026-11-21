#!/usr/bin/env node
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DEFAULT_PORT = Number(process.env.CLOUD_SYNC_PORT) || 8090;
const DEFAULT_HOST = process.env.CLOUD_SYNC_HOST || '0.0.0.0';
const DEFAULT_DB_PATH =
  process.env.CLOUD_SYNC_DB_PATH ||
  path.join(__dirname, '..', 'data', 'electronova-cloud.db');
const SCHEMA_VERSION = 1;
const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

const FORBIDDEN_SECRET_FIELDS = new Set([
  'password',
  'passwordOrToken',
  'apiKey',
  'accessToken',
  'refreshToken',
  'idToken',
  'clientSecret',
  'secret',
]);

function containsForbiddenSecretField(value, depth = 0) {
  if (depth > 8 || value === null || typeof value !== 'object') {
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = containsForbiddenSecretField(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const [k, v] of Object.entries(value)) {
    if (FORBIDDEN_SECRET_FIELDS.has(k) && v !== undefined && v !== null && v !== '') {
      return k;
    }
    const nested = containsForbiddenSecretField(v, depth + 1);
    if (nested) return nested;
  }
  return null;
}

function base64UrlToBuffer(str) {
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  return Buffer.from(
    pad === 0 ? normalized : normalized + '='.repeat(4 - pad),
    'base64'
  );
}

let cachedJwks = { keys: [], expiresAt: 0 };

async function fetchGoogleJwks() {
  if (cachedJwks.keys.length > 0 && Date.now() < cachedJwks.expiresAt) {
    return cachedJwks.keys;
  }
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!res.ok) {
    throw new Error(`Failed to fetch Google JWKS (${res.status})`);
  }
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 300_000;
  const body = await res.json();
  if (!Array.isArray(body?.keys)) {
    throw new Error('Malformed Google JWKS response');
  }
  cachedJwks = {
    keys: body.keys,
    expiresAt: Date.now() + Math.max(60_000, ttlMs),
  };
  return cachedJwks.keys;
}

/**
 * Cryptographically verifies a Google OpenID Connect ID Token against Google's
 * official public JWKS keys (RS256) or falls back to Google's tokeninfo endpoint
 * for OAuth2 access tokens. Never trusts unverified claims.
 */
async function verifyGoogleTokenDefault(token, allowedClientIds = []) {
  if (!token || typeof token !== 'string') {
    throw new Error('Missing bearer token');
  }

  const segments = token.split('.');
  if (segments.length === 3) {
    const [headerB64, payloadB64, sigB64] = segments;
    let header;
    let claims;
    try {
      header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf8'));
      claims = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8'));
    } catch {
      throw new Error('Malformed JWT token');
    }

    if (header.alg !== 'RS256' || !header.kid) {
      throw new Error('Unsupported Google ID token algorithm');
    }

    const keys = await fetchGoogleJwks();
    const jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) {
      throw new Error('Unknown Google signing key identifier');
    }

    const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    const verified = crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${headerB64}.${payloadB64}`, 'utf8'),
      publicKey,
      base64UrlToBuffer(sigB64)
    );
    if (!verified) {
      throw new Error('Invalid Google ID token signature');
    }

    const issuer = claims.iss;
    if (
      issuer !== 'https://accounts.google.com' &&
      issuer !== 'accounts.google.com'
    ) {
      throw new Error('Invalid token issuer');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof claims.exp !== 'number' || claims.exp <= nowSec) {
      throw new Error('Google ID token expired');
    }

    if (
      allowedClientIds.length > 0 &&
      !allowedClientIds.includes(claims.aud)
    ) {
      throw new Error('Google token audience mismatch');
    }

    if (typeof claims.sub !== 'string' || !claims.sub.trim()) {
      throw new Error('Missing Google account subject');
    }

    return {
      sub: claims.sub.trim(),
      email: typeof claims.email === 'string' ? claims.email.trim() : '',
    };
  }

  // Fallback for Google OAuth2 access tokens via official tokeninfo endpoint
  const url = `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error('Invalid or expired Google access token');
  }
  const info = await res.json();
  if (!info || typeof info.sub !== 'string' || !info.sub.trim()) {
    throw new Error('Tokeninfo response missing Google subject');
  }
  if (
    allowedClientIds.length > 0 &&
    info.aud &&
    !allowedClientIds.includes(info.aud)
  ) {
    throw new Error('Access token audience mismatch');
  }
  return {
    sub: info.sub.trim(),
    email: typeof info.email === 'string' ? info.email.trim() : '',
  };
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, If-Match',
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Payload too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload'), { statusCode: 400 }));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function deriveUserVaultKey(masterSecret, userId) {
  return crypto
    .createHmac('sha256', masterSecret)
    .update(`electronova-vault:${userId}`)
    .digest();
}

function validateProfilePayload(profile, expectedUserId) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    return 'Profile body must be a JSON object.';
  }
  if (profile.userId && profile.userId !== expectedUserId) {
    return { statusCode: 403, message: 'Cross-account profile access denied.' };
  }
  if (typeof profile.schemaVersion !== 'number' || profile.schemaVersion < 1) {
    return 'Missing or invalid schemaVersion.';
  }
  const secretHit = containsForbiddenSecretField(profile);
  if (secretHit) {
    return `Profile snapshot cannot contain secret field "${secretHit}".`;
  }
  if (!profile.deviceSettings || !Array.isArray(profile.deviceSettings.outlets)) {
    return 'deviceSettings.outlets must be an array.';
  }
  if (!Array.isArray(profile.routines)) {
    return 'routines must be an array.';
  }
  if (!profile.connectionPreferences || typeof profile.connectionPreferences !== 'object') {
    return 'connectionPreferences must be an object.';
  }
  if (!profile.smartNestSettings || typeof profile.smartNestSettings !== 'object') {
    return 'smartNestSettings must be an object.';
  }
  if (!profile.appPreferences || typeof profile.appPreferences !== 'object') {
    return 'appPreferences must be an object.';
  }
  return null;
}

function createCloudSyncApp(options = {}) {
  const dbPath = options.dbPath ?? DEFAULT_DB_PATH;
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS account_profiles (
      user_id TEXT PRIMARY KEY,
      email TEXT NOT NULL DEFAULT '',
      schema_version INTEGER NOT NULL,
      revision INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      profile_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS account_vault_secrets (
      user_id TEXT PRIMARY KEY,
      encrypted_blob TEXT NOT NULL,
      iv TEXT NOT NULL,
      auth_tag TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const allowedClientIds =
    options.allowedClientIds ??
    (process.env.GOOGLE_ALLOWED_CLIENT_IDS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const vaultMasterSecret =
    options.vaultMasterSecret ??
    process.env.CLOUD_SYNC_VAULT_KEY ??
    crypto.randomBytes(32).toString('hex');

  const verifyToken =
    options.verifyToken ||
    ((token) => verifyGoogleTokenDefault(token, allowedClientIds));

  const stmtGetVersion = db.prepare(
    'SELECT user_id, schema_version, revision, updated_at FROM account_profiles WHERE user_id = ?'
  );
  const stmtGetProfile = db.prepare(
    'SELECT user_id, schema_version, revision, updated_at, profile_json FROM account_profiles WHERE user_id = ?'
  );
  const stmtUpsertProfile = db.prepare(`
    INSERT INTO account_profiles (user_id, email, schema_version, revision, updated_at, profile_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      email = excluded.email,
      schema_version = excluded.schema_version,
      revision = excluded.revision,
      updated_at = excluded.updated_at,
      profile_json = excluded.profile_json
  `);

  const stmtGetSecret = db.prepare(
    'SELECT encrypted_blob, iv, auth_tag, updated_at FROM account_vault_secrets WHERE user_id = ?'
  );
  const stmtUpsertSecret = db.prepare(`
    INSERT INTO account_vault_secrets (user_id, encrypted_blob, iv, auth_tag, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      encrypted_blob = excluded.encrypted_blob,
      iv = excluded.iv,
      auth_tag = excluded.auth_tag,
      updated_at = excluded.updated_at
  `);

  async function authenticateRequest(req, res) {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      sendJson(res, 401, {
        error: 'UNAUTHORIZED',
        message: 'Authorization Bearer Google token required.',
      });
      return null;
    }
    try {
      return await verifyToken(match[1].trim());
    } catch (err) {
      sendJson(res, 401, {
        error: 'INVALID_TOKEN',
        message: err instanceof Error ? err.message : 'Google token verification failed.',
      });
      return null;
    }
  }

  const handler = async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, If-Match',
        'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
      });
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://localhost');

    if (req.method === 'GET' && url.pathname === '/api/health') {
      sendJson(res, 200, { status: 'ok', schemaVersion: SCHEMA_VERSION });
      return;
    }

    if (url.pathname === '/api/profile/version' && req.method === 'GET') {
      const authUser = await authenticateRequest(req, res);
      if (!authUser) return;
      const requestedUserId = url.searchParams.get('userId');
      if (requestedUserId && requestedUserId !== authUser.sub) {
        sendJson(res, 403, { error: 'FORBIDDEN', message: 'Cross-account access denied.' });
        return;
      }
      const row = stmtGetVersion.get(authUser.sub);
      if (!row) {
        sendJson(res, 404, { error: 'PROFILE_NOT_FOUND' });
        return;
      }
      sendJson(res, 200, {
        userId: row.user_id,
        schemaVersion: row.schema_version,
        revision: row.revision,
        updatedAt: row.updated_at,
      });
      return;
    }

    if (url.pathname === '/api/profile' && req.method === 'GET') {
      const authUser = await authenticateRequest(req, res);
      if (!authUser) return;
      const requestedUserId = url.searchParams.get('userId');
      if (requestedUserId && requestedUserId !== authUser.sub) {
        sendJson(res, 403, { error: 'FORBIDDEN', message: 'Cross-account access denied.' });
        return;
      }
      const row = stmtGetProfile.get(authUser.sub);
      if (!row) {
        sendJson(res, 404, { error: 'PROFILE_NOT_FOUND' });
        return;
      }
      sendJson(res, 200, {
        profile: JSON.parse(row.profile_json),
      });
      return;
    }

    if (url.pathname === '/api/profile' && req.method === 'PUT') {
      const authUser = await authenticateRequest(req, res);
      if (!authUser) return;

      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.statusCode || 400, {
          error: 'BAD_REQUEST',
          message: err.message,
        });
        return;
      }

      const incomingProfile = body.profile ?? body;
      const validationErr = validateProfilePayload(incomingProfile, authUser.sub);
      if (validationErr) {
        if (typeof validationErr === 'object') {
          sendJson(res, validationErr.statusCode, {
            error: 'FORBIDDEN',
            message: validationErr.message,
          });
        } else {
          sendJson(res, 400, { error: 'VALIDATION_ERROR', message: validationErr });
        }
        return;
      }

      const existingRow = stmtGetProfile.get(authUser.sub);
      const existingRevision = existingRow ? Number(existingRow.revision) : 0;
      const headerIfMatch = req.headers['if-match'];
      const baseRevision =
        typeof body.baseRevision === 'number'
          ? body.baseRevision
          : headerIfMatch !== undefined
            ? Number(String(headerIfMatch).replace(/"/g, ''))
            : incomingProfile.revision ?? 0;

      if (existingRow && baseRevision !== existingRevision) {
        sendJson(res, 409, {
          error: 'REVISION_CONFLICT',
          message: 'Newer cloud profile revision exists.',
          serverProfile: JSON.parse(existingRow.profile_json),
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const nextRevision = existingRevision + 1;
      const storedProfile = {
        ...incomingProfile,
        userId: authUser.sub,
        schemaVersion: SCHEMA_VERSION,
        revision: nextRevision,
        updatedAt: nowIso,
      };

      stmtUpsertProfile.run(
        authUser.sub,
        authUser.email || '',
        SCHEMA_VERSION,
        nextRevision,
        nowIso,
        JSON.stringify(storedProfile),
        nowIso
      );

      sendJson(res, 200, { profile: storedProfile });
      return;
    }

    if (url.pathname === '/api/secrets' && req.method === 'GET') {
      const authUser = await authenticateRequest(req, res);
      if (!authUser) return;
      const row = stmtGetSecret.get(authUser.sub);
      if (!row) {
        sendJson(res, 404, { error: 'SECRETS_NOT_FOUND' });
        return;
      }
      const key = deriveUserVaultKey(vaultMasterSecret, authUser.sub);
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(row.iv, 'base64')
      );
      decipher.setAuthTag(Buffer.from(row.auth_tag, 'base64'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(row.encrypted_blob, 'base64')),
        decipher.final(),
      ]).toString('utf8');
      sendJson(res, 200, {
        secrets: JSON.parse(decrypted),
        updatedAt: row.updated_at,
      });
      return;
    }

    if (url.pathname === '/api/secrets' && req.method === 'PUT') {
      const authUser = await authenticateRequest(req, res);
      if (!authUser) return;
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.statusCode || 400, {
          error: 'BAD_REQUEST',
          message: err.message,
        });
        return;
      }
      const secretsPayload = body.secrets ?? body;
      if (!secretsPayload || typeof secretsPayload !== 'object' || Array.isArray(secretsPayload)) {
        sendJson(res, 400, { error: 'VALIDATION_ERROR', message: 'Invalid secrets payload.' });
        return;
      }
      const iv = crypto.randomBytes(12);
      const key = deriveUserVaultKey(vaultMasterSecret, authUser.sub);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const encrypted = Buffer.concat([
        cipher.update(JSON.stringify(secretsPayload), 'utf8'),
        cipher.final(),
      ]);
      const authTag = cipher.getAuthTag();
      const nowIso = new Date().toISOString();
      stmtUpsertSecret.run(
        authUser.sub,
        encrypted.toString('base64'),
        iv.toString('base64'),
        authTag.toString('base64'),
        nowIso
      );
      sendJson(res, 200, { ok: true, updatedAt: nowIso });
      return;
    }

    sendJson(res, 404, { error: 'NOT_FOUND' });
  };

  const tlsKeyPath = options.tlsKeyPath || process.env.CLOUD_SYNC_TLS_KEY;
  const tlsCertPath = options.tlsCertPath || process.env.CLOUD_SYNC_TLS_CERT;
  const server =
    tlsKeyPath && tlsCertPath
      ? https.createServer(
          {
            key: fs.readFileSync(tlsKeyPath),
            cert: fs.readFileSync(tlsCertPath),
          },
          handler
        )
      : http.createServer(handler);

  return {
    server,
    db,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          try {
            db.close();
          } catch {
            // ignore
          }
          resolve();
        });
      }),
  };
}

if (require.main === module) {
  const { server } = createCloudSyncApp();
  server.listen(DEFAULT_PORT, DEFAULT_HOST, () => {
    const protocol =
      process.env.CLOUD_SYNC_TLS_KEY && process.env.CLOUD_SYNC_TLS_CERT
        ? 'https'
        : 'http';
    console.log(
      `[Electronova Cloud Sync] Listening on ${protocol}://${DEFAULT_HOST}:${DEFAULT_PORT}`
    );
  });
}

module.exports = {
  createCloudSyncApp,
  verifyGoogleTokenDefault,
};
