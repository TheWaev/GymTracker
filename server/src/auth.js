import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { db } from './db.js';
import { enabledProviders } from './oauth.js';
import { sendValidationErrorsAsBadRequest } from './errors.js';
import {
  cleanDisplayName, parseNewPassword, parseNewUsername, passwordForCheck, usernameForLookup,
} from './validation.js';

const scryptAsync = promisify(scrypt);
const SESSION_DAYS = 90;
export const INVITE_CODE = process.env.INVITE_CODE || '';
export const REGISTRATION = (process.env.REGISTRATION || 'open').toLowerCase(); // open | invite | closed
// Accounts created through Google or Apple have no password until the user sets one.
export const NO_PASSWORD = 'none';

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

async function verifyPassword(password, stored) {
  if (password === null || !stored.startsWith('scrypt$')) return false;
  const [, saltB64, hashB64] = stored.split('$');
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scryptAsync(password, Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(expected, actual);
}

const sha256 = (s) => createHash('sha256').update(s).digest('hex');

// Constant-time, so response times don't give the invite code away a character at a time. Comparing fixed-length
// digests also hides its length.
export function matchesInviteCode(value) {
  if (!INVITE_CODE || typeof value !== 'string') return false;
  const digest = (s) => createHash('sha256').update(s).digest();
  return timingSafeEqual(digest(value), digest(INVITE_CODE));
}

export function createSession(userId) {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sha256(token), userId, expires);
  return token;
}

export function publicUser(u) {
  const identities = db.prepare('SELECT provider FROM identities WHERE user_id = ?').all(u.id).map((r) => r.provider);
  const avatar = db.prepare('SELECT updated_at FROM avatars WHERE user_id = ?').get(u.id);
  const asked = db.prepare('SELECT 1 FROM demographics WHERE user_id = ?').get(u.id);
  return {
    id: u.id, username: u.username, display_name: u.display_name, unit: u.unit, height_cm: u.height_cm, default_reps: u.default_reps,
    has_password: u.password_hash !== NO_PASSWORD, identities,
    avatar_updated_at: avatar?.updated_at ?? null, demographics_asked: Boolean(asked), is_admin: u.is_admin === 1,
  };
}

// Small in-memory brake on password guessing: 10 failures per 15 minutes per IP.
// IPv6 addresses count per /64, since one connection usually gets a whole /64 and could rotate through it.
// At most MAX_TRACKED addresses are remembered, so rotating addresses can't grow memory without limit.
const failures = new Map();
const MAX_TRACKED = 10_000;

function rateLimitKey(ip) {
  const addr = String(ip ?? '').split('%')[0];
  if (!addr.includes(':') || addr.toLowerCase().startsWith('::ffff:')) return addr;
  const [head, tail] = addr.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(':')}::/64`;
}

function tooManyFailures(ip) {
  const entry = failures.get(rateLimitKey(ip));
  if (!entry || entry.resetAt < Date.now()) return false;
  return entry.count >= 10;
}
function recordFailure(ip) {
  const key = rateLimitKey(ip);
  const now = Date.now();
  const entry = failures.get(key);
  if (entry && entry.resetAt >= now) { entry.count++; return; }
  failures.delete(key);
  if (failures.size >= MAX_TRACKED) {
    for (const [k, v] of failures) if (v.resetAt < now) failures.delete(k);
    // Still full: forget the oldest entries (a Map keeps insertion order).
    for (const k of failures.keys()) { if (failures.size < MAX_TRACKED) break; failures.delete(k); }
  }
  failures.set(key, { count: 1, resetAt: now + 15 * 60e3 });
}

// The signed-in user for a request's bearer token, or null.
export function userFromRequest(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?`).get(sha256(token));
  if (!row || row.expires_at < new Date().toISOString()) return null;
  return { ...row, tokenHash: sha256(token) };
}

export async function authenticate(req, reply) {
  const user = userFromRequest(req);
  if (!user) {
    const hasToken = (req.headers.authorization || '').startsWith('Bearer ');
    return reply.code(401).send({ error: hasToken ? 'Session expired, please sign in again' : 'Not signed in' });
  }
  req.user = user;
  req.tokenHash = user.tokenHash;
}

// Who runs this server and how to reach them, for the privacy policy and account deletion pages.
const OPERATOR_NAME = process.env.OPERATOR_NAME || '';
const PRIVACY_CONTACT_EMAIL = process.env.PRIVACY_CONTACT_EMAIL || '';

// Deleting a user removes, through ON DELETE CASCADE, their sessions, workouts, sets, weigh-ins,
// machine notes and Google/Apple links. Machines they added stay for everyone (created_by becomes null).
function deleteUser(id) {
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
}

// Password-less accounts (made with Google or Apple) confirm by typing their username instead.
async function confirmsOwnership(user, { password, confirm }) {
  if (user.password_hash === NO_PASSWORD) return typeof confirm === 'string' && confirm.trim().toLowerCase() === user.username.toLowerCase();
  return verifyPassword(passwordForCheck(password), user.password_hash);
}

// Checked instead of a real hash when there is no account (or it has no password), so a wrong guess takes as long
// either way and the response time doesn't reveal which usernames exist.
const DUMMY_HASH = await hashPassword(randomBytes(32).toString('base64'));

// The account a username and password belong to, or null. Usernames that break the rules can't exist, so skip the lookup.
async function userForCredentials(username, password) {
  const name = usernameForLookup(username);
  const user = name ? db.prepare('SELECT * FROM users WHERE username = ?').get(name) : undefined;
  const hasPassword = Boolean(user) && user.password_hash !== NO_PASSWORD;
  const matches = await verifyPassword(passwordForCheck(password), hasPassword ? user.password_hash : DUMMY_HASH);
  return hasPassword && matches ? user : null;
}

export default async function authRoutes(app) {
  sendValidationErrorsAsBadRequest(app);

  app.get('/api/auth/config', async () => ({
    registration: REGISTRATION, providers: enabledProviders(), operator: OPERATOR_NAME, privacy_contact: PRIVACY_CONTACT_EMAIL,
  }));

  // Delete my account, from inside the app.
  app.delete('/api/me', { preHandler: authenticate }, async (req, reply) => {
    if (tooManyFailures(req.ip)) return reply.code(429).send({ error: 'Too many attempts, try again in a few minutes' });
    if (!(await confirmsOwnership(req.user, req.body ?? {}))) {
      recordFailure(req.ip);
      return reply.code(400).send({ error: req.user.password_hash === NO_PASSWORD ? 'Type your username exactly to confirm' : 'Wrong password' });
    }
    deleteUser(req.user.id);
    req.log.info({ userId: req.user.id }, 'account deleted');
    return { ok: true };
  });

  // Delete my account, from the public web page: works without the app, by username and password.
  app.post('/api/auth/delete-account', async (req, reply) => {
    if (tooManyFailures(req.ip)) return reply.code(429).send({ error: 'Too many attempts, try again in a few minutes' });
    const { username, password } = req.body ?? {};
    const user = await userForCredentials(username, password);
    if (!user) {
      recordFailure(req.ip);
      return reply.code(401).send({ error: 'Wrong username or password' });
    }
    deleteUser(user.id);
    req.log.info({ userId: user.id }, 'account deleted from the web page');
    return { ok: true };
  });

  app.post('/api/auth/register', async (req, reply) => {
    const { username, password, display_name, invite_code } = req.body ?? {};
    if (REGISTRATION === 'closed') return reply.code(403).send({ error: 'Registration is closed' });
    if (REGISTRATION === 'invite' && !matchesInviteCode(invite_code)) {
      return reply.code(403).send({ error: 'Invalid invite code' });
    }
    const name = parseNewUsername(username);
    const newPassword = parseNewPassword(password);
    const display = cleanDisplayName(display_name) || name;
    if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(name)) {
      return reply.code(409).send({ error: 'That username is taken' });
    }
    const { lastInsertRowid } = db.prepare('INSERT INTO users (username, display_name, password_hash) VALUES (?, ?, ?)')
      .run(name, display, await hashPassword(newPassword));
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(lastInsertRowid);
    return { token: createSession(user.id), user: publicUser(user) };
  });

  app.post('/api/auth/login', async (req, reply) => {
    const { username, password } = req.body ?? {};
    if (tooManyFailures(req.ip)) return reply.code(429).send({ error: 'Too many attempts, try again in a few minutes' });
    const user = await userForCredentials(username, password);
    if (!user) {
      recordFailure(req.ip);
      return reply.code(401).send({ error: 'Wrong username or password' });
    }
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
    return { token: createSession(user.id), user: publicUser(user) };
  });

  app.post('/api/auth/logout', { preHandler: authenticate }, async (req) => {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash);
    return { ok: true };
  });

  app.get('/api/me', { preHandler: authenticate }, async (req) => publicUser(req.user));

  app.patch('/api/me', { preHandler: authenticate }, async (req, reply) => {
    const { display_name, unit, current_password, new_password, height_cm, default_reps } = req.body ?? {};
    if (unit !== undefined && !['kg', 'lb'].includes(unit)) return reply.code(400).send({ error: 'Unit must be kg or lb' });
    // Check everything before changing anything.
    const display = display_name === undefined ? null : cleanDisplayName(display_name) || null;
    const newPassword = new_password === undefined ? undefined : parseNewPassword(new_password, 'New password');
    if (default_reps !== undefined && !(Number.isInteger(default_reps) && default_reps >= 1 && default_reps <= 100)) {
      return reply.code(400).send({ error: 'Default reps must be a whole number from 1 to 100' });
    }
    const height = height_cm === undefined || height_cm === null || height_cm === '' ? null : Number(height_cm);
    if (height !== null && !(height >= 50 && height <= 272)) return reply.code(400).send({ error: 'Enter a height between 50 and 272 cm' });
    if (newPassword !== undefined) {
      const settingFirstPassword = req.user.password_hash === NO_PASSWORD;
      if (!settingFirstPassword) {
        if (tooManyFailures(req.ip)) return reply.code(429).send({ error: 'Too many attempts, try again in a few minutes' });
        if (!(await verifyPassword(passwordForCheck(current_password), req.user.password_hash))) {
          recordFailure(req.ip);
          return reply.code(400).send({ error: 'Current password is wrong' });
        }
      }
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(newPassword), req.user.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(req.user.id, req.tokenHash);
    }
    if (default_reps !== undefined) db.prepare('UPDATE users SET default_reps = ? WHERE id = ?').run(default_reps, req.user.id);
    if (height_cm !== undefined) {
      db.prepare('UPDATE users SET height_cm = ? WHERE id = ?').run(height === null ? null : Math.round(height * 10) / 10, req.user.id);
    }
    db.prepare(`UPDATE users SET display_name = COALESCE(?, display_name), unit = COALESCE(?, unit) WHERE id = ?`)
      .run(display, unit ?? null, req.user.id);
    return publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id));
  });
}
