// Sign in with Google or Apple (OAuth 2.0 authorization code flow + OpenID Connect).
//
// - Each sign-in gets a one-time random state, valid for 10 minutes, tied to this browser by an
//   HttpOnly cookie so a callback can't be replayed in someone else's browser.
// - Google uses PKCE. Both providers get a nonce that must come back inside the ID token.
// - The ID token comes straight from the provider's token endpoint over TLS, so we check its claims
//   (issuer, audience, expiry, nonce) rather than its signature (OpenID Connect Core 3.1.3.7).
// - The session token never appears in a URL: the callback redirects with a one-time code that the
//   app swaps for a session within 2 minutes.
// - Accounts are matched by the provider's user id, never by email, so an email address alone can't
//   take over an account. Existing users connect Google or Apple from Settings while signed in.
import { createHash, createPrivateKey, randomBytes, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { db } from './db.js';
import { createSession, INVITE_CODE, NO_PASSWORD, publicUser, REGISTRATION, userFromRequest } from './auth.js';

const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const STATE_TTL_MS = 10 * 60_000;
const CODE_TTL_MS = 2 * 60_000;
const COOKIE = 'gt_oauth';

const appleKey = process.env.APPLE_PRIVATE_KEY_FILE
  ? readFileSync(process.env.APPLE_PRIVATE_KEY_FILE, 'utf8')
  : (process.env.APPLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');

const PROVIDERS = {
  google: {
    enabled: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    clientId: process.env.GOOGLE_CLIENT_ID,
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    issuers: ['https://accounts.google.com', 'accounts.google.com'],
    scope: 'openid email profile',
    pkce: true,
    clientSecret: () => process.env.GOOGLE_CLIENT_SECRET,
  },
  apple: {
    enabled: Boolean(process.env.APPLE_CLIENT_ID && process.env.APPLE_TEAM_ID && process.env.APPLE_KEY_ID && appleKey),
    clientId: process.env.APPLE_CLIENT_ID,
    authorizeUrl: 'https://appleid.apple.com/auth/authorize',
    tokenUrl: 'https://appleid.apple.com/auth/token',
    issuers: ['https://appleid.apple.com'],
    scope: 'name email',
    // Apple posts the callback as a form when name/email are requested.
    extraParams: { response_mode: 'form_post' },
    pkce: false,
    clientSecret: appleClientSecret,
  },
};

export function enabledProviders() {
  return PUBLIC_URL ? Object.keys(PROVIDERS).filter((p) => PROVIDERS[p].enabled) : [];
}

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const sha256 = (s) => createHash('sha256').update(s).digest();

// Apple's client secret is a short-lived JWT signed with the team's private key (ES256).
function appleClientSecret() {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'ES256', kid: process.env.APPLE_KEY_ID }));
  const payload = b64url(JSON.stringify({
    iss: process.env.APPLE_TEAM_ID, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: process.env.APPLE_CLIENT_ID,
  }));
  const signature = sign('sha256', Buffer.from(`${header}.${payload}`), { key: createPrivateKey(appleKey), dsaEncoding: 'ieee-p1363' });
  return `${header}.${payload}.${b64url(signature)}`;
}

// In-memory, single process: a restart only cancels sign-ins that are mid-way.
const states = new Map();
const loginCodes = new Map();
function prune(map) {
  const now = Date.now();
  for (const [k, v] of map) if (v.expires < now) map.delete(k);
}

function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return '';
}

function cookieHeader(value, maxAge, provider) {
  // Apple's form_post callback is a cross-site POST, which only carries SameSite=None cookies.
  const sameSite = provider === 'apple' ? 'None' : 'Lax';
  return `${COOKIE}=${value}; Path=/api/auth/oauth; HttpOnly; Secure; SameSite=${sameSite}; Max-Age=${maxAge}`;
}

const redirectUri = (provider) => `${PUBLIC_URL}/api/auth/oauth/${provider}/callback`;

function decodeIdToken(idToken) {
  const [, payload] = String(idToken).split('.');
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
}

async function exchangeCode(provider, code, verifier) {
  const p = PROVIDERS[provider];
  const body = new URLSearchParams({
    grant_type: 'authorization_code', code, redirect_uri: redirectUri(provider), client_id: p.clientId, client_secret: p.clientSecret(),
    ...(verifier ? { code_verifier: verifier } : {}),
  });
  const res = await fetch(p.tokenUrl, {
    method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id_token) throw new Error(`${provider} sign-in failed`);
  return decodeIdToken(data.id_token);
}

function checkClaims(provider, claims, nonce) {
  const p = PROVIDERS[provider];
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!p.issuers.includes(claims.iss) || !audience.includes(p.clientId)) throw new Error('Sign-in was for a different app');
  if (!(claims.exp * 1000 > Date.now())) throw new Error('Sign-in expired, please try again');
  if (claims.nonce !== nonce) throw new Error('Sign-in could not be verified, please try again');
  if (!claims.sub) throw new Error('Sign-in did not include an account id');
}

const cleanText = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max);

function uniqueUsername(email, name) {
  let base = (email?.split('@')[0] || name || 'user').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 24);
  if (base.length < 3) base = `user${base}`;
  let candidate = base;
  for (let i = 2; db.prepare('SELECT 1 FROM users WHERE username = ?').get(candidate); i++) candidate = `${base}${i}`;
  return candidate;
}

function signInUser(provider, claims, state, appleUser) {
  const identity = db.prepare('SELECT user_id FROM identities WHERE provider = ? AND subject = ?').get(provider, String(claims.sub));
  const email = claims.email && claims.email_verified !== false && claims.email_verified !== 'false' ? cleanText(claims.email, 200) : null;

  if (state.linkUserId) {
    if (identity && identity.user_id !== state.linkUserId) throw new Error(`That ${providerName(provider)} account is already used by another user`);
    if (!identity) db.prepare('INSERT INTO identities (provider, subject, user_id, email) VALUES (?, ?, ?, ?)').run(provider, String(claims.sub), state.linkUserId, email);
    return state.linkUserId;
  }
  if (identity) return identity.user_id;

  if (REGISTRATION === 'closed') throw new Error('New accounts are closed. Sign in with your username, then connect it in Settings.');
  if (REGISTRATION === 'invite' && (!INVITE_CODE || state.invite !== INVITE_CODE)) throw new Error('Enter a valid invite code first');

  const appleName = appleUser?.name ? `${appleUser.name.firstName ?? ''} ${appleUser.name.lastName ?? ''}` : '';
  const displayName = cleanText(claims.name || appleName, 60) || cleanText(email?.split('@')[0], 60) || 'Gym user';
  const { lastInsertRowid } = db.prepare('INSERT INTO users (username, display_name, password_hash) VALUES (?, ?, ?)')
    .run(uniqueUsername(email, displayName), displayName, NO_PASSWORD);
  db.prepare('INSERT INTO identities (provider, subject, user_id, email) VALUES (?, ?, ?, ?)').run(provider, String(claims.sub), lastInsertRowid, email);
  return Number(lastInsertRowid);
}

const providerName = (p) => (p === 'google' ? 'Google' : 'Apple');

export default async function oauthRoutes(app) {
  // Apple's callback is an HTML form post.
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 16 * 1024 },
    (req, body, done) => done(null, Object.fromEntries(new URLSearchParams(body))));

  app.post('/api/auth/oauth/:provider/start', async (req, reply) => {
    const provider = req.params.provider;
    if (!enabledProviders().includes(provider)) return reply.code(404).send({ error: 'That sign-in option is not set up' });
    const user = userFromRequest(req);
    if (req.body?.link && !user) return reply.code(401).send({ error: 'Sign in first to connect an account' });

    prune(states);
    if (states.size > 5000) return reply.code(503).send({ error: 'Too many sign-ins in progress, try again shortly' });
    const state = b64url(randomBytes(24));
    const binding = b64url(randomBytes(24));
    const nonce = b64url(randomBytes(16));
    const verifier = PROVIDERS[provider].pkce ? b64url(randomBytes(32)) : null;
    states.set(state, {
      provider, nonce, verifier, binding: sha256(binding).toString('hex'), expires: Date.now() + STATE_TTL_MS,
      linkUserId: req.body?.link ? user.id : null, invite: cleanText(req.body?.invite_code, 100),
    });

    const p = PROVIDERS[provider];
    const url = new URL(p.authorizeUrl);
    url.search = new URLSearchParams({
      response_type: 'code', client_id: p.clientId, redirect_uri: redirectUri(provider), scope: p.scope, state, nonce,
      ...(verifier ? { code_challenge: b64url(sha256(verifier)), code_challenge_method: 'S256' } : {}),
      ...(provider === 'google' ? { prompt: 'select_account' } : {}),
      ...p.extraParams,
    }).toString();
    reply.header('Set-Cookie', cookieHeader(binding, STATE_TTL_MS / 1000, provider));
    return { url: url.toString() };
  });

  async function callback(req, reply, params) {
    const provider = req.params.provider;
    const state = states.get(String(params.state ?? ''));
    states.delete(String(params.state ?? ''));
    reply.header('Set-Cookie', cookieHeader('', 0, provider));
    const back = (query) => reply.redirect(`${PUBLIC_URL}/${state?.linkUserId ? 'settings' : ''}?${new URLSearchParams(query)}`);

    try {
      if (!state || state.provider !== provider || state.expires < Date.now()) throw new Error('Sign-in timed out, please try again');
      if (sha256(readCookie(req, COOKIE)).toString('hex') !== state.binding) throw new Error('Sign-in must finish in the browser that started it');
      if (params.error) throw new Error(params.error === 'access_denied' || params.error === 'user_cancelled_authorize' ? 'Sign-in was cancelled' : `${providerName(provider)} sign-in failed`);
      const claims = await exchangeCode(provider, String(params.code ?? ''), state.verifier);
      checkClaims(provider, claims, state.nonce);
      let appleUser = null;
      try { appleUser = params.user ? JSON.parse(params.user) : null; } catch { /* name is optional */ }
      const userId = signInUser(provider, claims, state, appleUser);
      if (state.linkUserId) return back({ linked: provider });

      prune(loginCodes);
      const code = b64url(randomBytes(24));
      loginCodes.set(sha256(code).toString('hex'), { userId, expires: Date.now() + CODE_TTL_MS });
      return back({ login_code: code });
    } catch (err) {
      req.log.warn({ provider, err: err.message }, 'oauth callback failed');
      return back({ auth_error: err.message });
    }
  }

  app.get('/api/auth/oauth/:provider/callback', (req, reply) => callback(req, reply, req.query));
  app.post('/api/auth/oauth/:provider/callback', (req, reply) => callback(req, reply, req.body ?? {}));

  app.post('/api/auth/oauth/redeem', async (req, reply) => {
    const key = sha256(String(req.body?.code ?? '')).toString('hex');
    const entry = loginCodes.get(key);
    loginCodes.delete(key);
    if (!entry || entry.expires < Date.now()) return reply.code(400).send({ error: 'Sign-in link expired, please try again' });
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(entry.userId);
    return { token: createSession(user.id), user: publicUser(user) };
  });
}
