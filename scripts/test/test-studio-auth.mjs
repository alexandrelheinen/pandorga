#!/usr/bin/env node
// PLT-AC-118, PLT-AC-119. Studio origin allowlist, JWKS cache, and JWT claims.

import { createSign, generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exitCode = 1;
}

function b64url(value) {
  return Buffer.from(value).toString('base64url');
}

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = publicKey.export({ format: 'jwk' });
jwk.kid = 'test-key';
jwk.alg = 'RS256';
jwk.use = 'sig';

function signJwt(payload) {
  const header = b64url(JSON.stringify({ alg: 'RS256', kid: 'test-key', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const sig = createSign('RSA-SHA256').update(data).sign(privateKey);
  return `${data}.${b64url(sig)}`;
}

function requestWith(token, origin) {
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (origin) headers.set('Origin', origin);
  return { headers };
}

const apiSrc = fs.readFileSync(
  path.join(root, 'functions/api/studio/[[path]].js'),
  'utf8'
);
const originStart = apiSrc.indexOf('function originAllowed');
const originEnd = apiSrc.indexOf('function corsHeaders');
if (originStart < 0 || originEnd < originStart) {
  console.error('FAIL: originAllowed missing from the Studio function');
  process.exit(1);
}
const originAllowed = new Function(
  `${apiSrc.slice(originStart, originEnd)}\nreturn originAllowed;`
)();

const allowed = new Set([
  'https://studio.example.com',
  'http://localhost:4000',
  'http://127.0.0.1:4000'
]);

const originCases = [
  ['', true],
  ['http://localhost:4000', true],
  ['http://localhost:5173', true],
  ['https://localhost:8443', true],
  ['http://127.0.0.1:8788', true],
  ['http://[::1]:4000', true],
  ['https://studio.example.com', true],
  ['https://localhost.evil.example', false],
  ['http://evil.localhost', false],
  ['http://127.0.0.1.evil.example', false],
  ['https://studio.example.com.evil.test', false],
  ['http://localhost.evil.example', false],
  ['not a url', false]
];

for (const [origin, expect] of originCases) {
  const got = originAllowed(origin, allowed);
  if (got !== expect) {
    fail(`origin ${JSON.stringify(origin)} allowed=${got}, expected ${expect}`);
  }
}

if (apiSrc.includes('origin.includes("localhost")') || apiSrc.includes("origin.includes('localhost')")) {
  fail('CORS still uses a substring match for localhost');
}
if (apiSrc.includes('origin.includes("127.0.0.1")') || apiSrc.includes("origin.includes('127.0.0.1')")) {
  fail('CORS still uses a substring match for 127.0.0.1');
}

const authSrc = fs.readFileSync(
  path.join(root, 'functions/api/studio/_lib/auth.js'),
  'utf8'
);
const auth = await import(
  `data:text/javascript;base64,${Buffer.from(authSrc).toString('base64')}`
);

const fetches = [];
globalThis.fetch = async (url) => {
  fetches.push(String(url));
  return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
};

const now = Math.floor(Date.now() / 1000);
const allow = 'editor@example.com';

function token(extra) {
  return signJwt({
    sub: 'user_1',
    email: allow,
    ...extra
  });
}

const bypass = await auth.verifyClerkRequest(requestWith(null), {
  STUDIO_DEV_BYPASS: '1',
  ENVIRONMENT: 'development'
});
if (!bypass.bypass || bypass.userId !== 'dev_bypass') {
  fail(`development bypass should still sign in, got ${JSON.stringify(bypass)}`);
}

const prodBypass = await auth.verifyClerkRequest(requestWith(null), {
  STUDIO_DEV_BYPASS: '1',
  ENVIRONMENT: 'production'
});
if (!prodBypass.error) {
  fail('production must not honor STUDIO_DEV_BYPASS');
}

const frontend = 'https://dev.clerk.example.test';
const devToken = token({ iss: 'https://other.issuer.example', exp: now + 600 });
const devOk = await auth.verifyClerkRequest(requestWith(devToken), {
  CLERK_FRONTEND_API: frontend,
  STUDIO_ALLOWLIST: allow
});
if (devOk.error) {
  fail(`unset CLERK_JWT_ISSUER should still accept a signed development token, got ${devOk.error}`);
}

const missingExp = await auth.verifyClerkRequest(
  requestWith(token({ iss: frontend })),
  { CLERK_FRONTEND_API: frontend, STUDIO_ALLOWLIST: allow }
);
if (missingExp.error !== 'missing_exp') {
  fail(`token without exp should be missing_exp, got ${JSON.stringify(missingExp)}`);
}

const expired = await auth.verifyClerkRequest(
  requestWith(token({ iss: frontend, exp: now - 10 })),
  { CLERK_FRONTEND_API: frontend, STUDIO_ALLOWLIST: allow }
);
if (expired.error !== 'expired') {
  fail(`expired token should be expired, got ${JSON.stringify(expired)}`);
}

const issuer = 'https://clerk.example.test';
const badIss = await auth.verifyClerkRequest(
  requestWith(token({ iss: 'https://evil.example', exp: now + 600 })),
  { CLERK_JWT_ISSUER: issuer, CLERK_FRONTEND_API: frontend, STUDIO_ALLOWLIST: allow }
);
if (badIss.error !== 'bad_issuer') {
  fail(`mismatched iss should be bad_issuer, got ${JSON.stringify(badIss)}`);
}

const goodIss = await auth.verifyClerkRequest(
  requestWith(token({ iss: `${issuer}/`, exp: now + 600 })),
  { CLERK_JWT_ISSUER: issuer, STUDIO_ALLOWLIST: allow }
);
if (goodIss.error || goodIss.email !== allow) {
  fail(`matching issuer should pass, got ${JSON.stringify(goodIss)}`);
}

const before = fetches.length;
await auth.verifyClerkRequest(
  requestWith(token({ iss: issuer, exp: now + 600 })),
  { CLERK_JWT_ISSUER: issuer, STUDIO_ALLOWLIST: allow }
);
if (fetches.length !== before) {
  fail(`JWKS was fetched again within 10 minutes (${fetches.length - before} extra)`);
}

if (process.exitCode) {
  console.error('FAIL test-studio-auth');
  process.exit(process.exitCode);
}
console.log('PASS test-studio-auth');
