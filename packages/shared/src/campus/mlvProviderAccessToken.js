/**
 * Supabase Auth access-token checks for the learning host.
 * The browser client in packages/shared/src/supabase.ts is the existing IdP.
 * This module does not add a second provider, OAuth client, or issuer.
 * With no configured project URL and no local verification key, verify() fails closed.
 * A decoded payload is never accepted without a signature check.
 * Tokens are not logged.
 */

import { createHmac, createPublicKey, timingSafeEqual, verify as cryptoVerify } from 'node:crypto';

export const IDENTITY_VERIFICATION_UNAVAILABLE = 'identity_verification_unavailable';
export const PROVIDER_SUBJECT_RE = /^[A-Za-z0-9._:-]{1,128}$/;

const PLACEHOLDER_HOSTS = new Set([
  'your-project.supabase.co',
  'your-project-id.supabase.co',
]);

function unavailable(missing) {
  return {
    available: false,
    mechanism: null,
    reason: IDENTITY_VERIFICATION_UNAVAILABLE,
    missing,
    verify() {
      return { ok: false, reason: IDENTITY_VERIFICATION_UNAVAILABLE };
    },
  };
}

function decodeJsonSegment(segment) {
  try {
    const json = JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
    if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
    return json;
  } catch {
    return null;
  }
}

function audienceMatches(aud, expected) {
  if (typeof aud === 'string') return aud === expected;
  if (Array.isArray(aud)) return aud.length > 0 && aud.every((item) => typeof item === 'string') && aud.includes(expected);
  return false;
}

function signatureMatches(alg, signingInput, signatureSegment, { secret, publicKey }) {
  let actual;
  try {
    actual = Buffer.from(signatureSegment, 'base64url');
  } catch {
    return false;
  }
  if (actual.length === 0) return false;
  try {
    if (alg === 'HS256') {
      if (!secret) return false;
      const expected = createHmac('sha256', secret).update(signingInput).digest();
      return expected.length === actual.length && timingSafeEqual(expected, actual);
    }
    if (!publicKey) return false;
    const key = typeof publicKey === 'string' ? createPublicKey(publicKey) : publicKey;
    if (alg === 'RS256') {
      return cryptoVerify('RSA-SHA256', Buffer.from(signingInput), key, actual);
    }
    if (alg === 'ES256') {
      return cryptoVerify('sha256', Buffer.from(signingInput), { key, dsaEncoding: 'ieee-p1363' }, actual);
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Checks algorithm, signature, issuer, audience, expiry, issued-at, and subject.
 * Claims such as role, email, and learner id are ignored by the caller.
 */
export function verifySignedAccessToken(token, {
  secret = null,
  publicKey = null,
  issuer,
  audience,
  nowMs,
  algorithms,
} = {}) {
  if (typeof token !== 'string' || token.trim() === '' || token.includes('\n') || token.includes('\r')) {
    return { ok: false, reason: 'missing_access_token' };
  }
  if (!issuer || !audience || !Array.isArray(algorithms) || algorithms.length === 0) {
    return { ok: false, reason: IDENTITY_VERIFICATION_UNAVAILABLE };
  }
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    return { ok: false, reason: 'bad_signature' };
  }
  const [headerSegment, payloadSegment, signatureSegment] = parts;
  const header = decodeJsonSegment(headerSegment);
  const payload = decodeJsonSegment(payloadSegment);
  if (!header || !payload) return { ok: false, reason: 'bad_signature' };
  if (header.alg === 'none' || !algorithms.includes(header.alg)) {
    return { ok: false, reason: 'bad_signature' };
  }
  const signed = signatureMatches(header.alg, `${headerSegment}.${payloadSegment}`, signatureSegment, {
    secret,
    publicKey,
  });
  if (!signed) return { ok: false, reason: 'bad_signature' };
  if (payload.iss !== issuer) return { ok: false, reason: 'wrong_issuer' };
  if (!audienceMatches(payload.aud, audience)) return { ok: false, reason: 'wrong_audience' };
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp * 1000 <= now) {
    return { ok: false, reason: 'token_expired' };
  }
  if (typeof payload.nbf === 'number' && payload.nbf * 1000 > now) {
    return { ok: false, reason: 'token_expired' };
  }
  if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat)) {
    return { ok: false, reason: 'missing_issued_at' };
  }
  if (typeof payload.sub !== 'string' || !PROVIDER_SUBJECT_RE.test(payload.sub)) {
    return { ok: false, reason: 'missing_subject' };
  }
  return {
    ok: true,
    reason: null,
    subject: payload.sub,
    issuedAt: new Date(payload.iat * 1000).toISOString(),
    issuedAtMs: payload.iat * 1000,
    expiresAt: new Date(payload.exp * 1000).toISOString(),
    expiresAtMs: payload.exp * 1000,
  };
}

function configuredProjectUrl(env) {
  const raw = String(env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || PLACEHOLDER_HOSTS.has(url.host) || url.host.includes('your-project')) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Production configuration. Missing URL or key material stays unavailable.
 * JWKS is not fetched and a payload is not decoded as a fallback.
 */
export function resolveConfiguredAccessTokenVerifier(env = process.env) {
  const origin = configuredProjectUrl(env);
  const secret = String(env.SUPABASE_JWT_SECRET || '').trim();
  const publicKey = String(env.SUPABASE_JWT_PUBLIC_KEY || '').trim();
  const missing = [];
  if (!origin) missing.push('VITE_SUPABASE_URL or SUPABASE_URL');
  if (!secret && !publicKey) {
    missing.push('SUPABASE_JWT_SECRET or SUPABASE_JWT_PUBLIC_KEY');
  }
  if (!env.SUPABASE_JWKS_URL && !secret && !publicKey) {
    missing.push('SUPABASE_JWKS_URL');
  }
  if (!origin || (!secret && !publicKey)) return unavailable(missing);
  const issuer = `${origin}/auth/v1`;
  const audience = 'authenticated';
  const algorithms = secret ? ['HS256'] : ['RS256', 'ES256'];
  return {
    available: true,
    mechanism: secret ? 'hmac-sha256' : 'asymmetric-public-key',
    issuer,
    audience,
    missing: [],
    verify(token, nowMs) {
      return verifySignedAccessToken(token, {
        secret: secret || null,
        publicKey: publicKey || null,
        issuer,
        audience,
        nowMs,
        algorithms,
      });
    },
  };
}

/** Caller-supplied key material for tests. Production startup does not call this. */
export function createHmacAccessTokenVerifier({ secret, issuer, audience } = {}) {
  if (!secret || !issuer || !audience) {
    return unavailable(['hmac verifier secret, issuer, and audience']);
  }
  return {
    available: true,
    mechanism: 'hmac-sha256',
    issuer,
    audience,
    missing: [],
    verify(token, nowMs) {
      return verifySignedAccessToken(token, {
        secret,
        publicKey: null,
        issuer,
        audience,
        nowMs,
        algorithms: ['HS256'],
      });
    },
  };
}
