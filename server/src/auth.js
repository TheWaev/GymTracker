import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { db } from './db.js';
import { enabledProviders } from './oauth.js';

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
  if (!stored.startsWith('scrypt$')) return false;
  const [, saltB64, hashB64] = stored.split('$');
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scryptAsync(password, Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(expected, actual);
}

const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export function createSession(userId) {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sha256(token), userId, expires);
  return token;
}

export function publicUser(u) {
  const identities = db.prepare('SELECT provider FROM identities WHERE user_id = ?').all(u.id).map((r) => r.provider);
  return { id: u.id, username: u.username, display_name: u.display_name, unit: u.unit, height_cm: u.height_cm, has_password: u.password_hash !== NO_PASSWORD, identities };
}

// Small in-memory brake on password guessing: 10 failures per 15 minutes per IP.
const failures = new Map();
function tooManyFailures(ip) {
  const entry = failures.get(ip);
  if (!entry || entry.resetAt < Date.now()) return false;
  return entry.count >= 10;
}
function recordFailure(ip) {
  const entry = failures.get(ip);
  if (!entry || entry.resetAt < Date.now()) failures.set(ip, { count: 1, resetAt: Date.now() + 15 * 60e3 });
  else entry.count++;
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
  if (user.password_hash === NO_PASSWORD) return String(confirm ?? '').trim().toLowerCase() === user.username.toLowerCase();
  return verifyPassword(String(password ?? ''), user.password_hash);
}

export default async function authRoutes(app) {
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
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username ?? '').trim());
    if (!user || user.password_hash === NO_PASSWORD || !(await verifyPassword(String(password ?? ''), user.password_hash))) {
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
    if (REGISTRATION === 'invite' && (!INVITE_CODE || invite_code !== INVITE_CODE)) {
      return reply.code(403).send({ error: 'Invalid invite code' });
    }
    const name = String(username ?? '').trim();
    if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(name)) {
      return reply.code(400).send({ error: 'Username must be 3-32 letters, numbers, dots, dashes or underscores' });
    }
    if (typeof password !== 'string' || password.length < 8) {
      return reply.code(400).send({ error: 'Password must be at least 8 characters' });
    }
    if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(name)) {
      return reply.code(409).send({ error: 'That username is taken' });
    }
    const display = String(display_name ?? '').trim() || name;
    const { lastInsertRowid } = db.prepare('INSERT INTO users (username, display_name, password_hash) VALUES (?, ?, ?)')
      .run(name, display, await hashPassword(password));
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(lastInsertRowid);
    return { token: createSession(user.id), user: publicUser(user) };
  });

  app.post('/api/auth/login', async (req, reply) => {
    const { username, password } = req.body ?? {};
    if (tooManyFailures(req.ip)) return reply.code(429).send({ error: 'Too many attempts, try again in a few minutes' });
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username ?? '').trim());
    if (!user || typeof password !== 'string' || !(await verifyPassword(password, user.password_hash))) {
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
    const { display_name, unit, current_password, new_password, height_cm } = req.body ?? {};
    if (unit !== undefined && !['kg', 'lb'].includes(unit)) return reply.code(400).send({ error: 'Unit must be kg or lb' });
    if (height_cm !== undefined) {
      const h = height_cm === null || height_cm === '' ? null : Number(height_cm);
      if (h !== null && !(h >= 50 && h <= 272)) return reply.code(400).send({ error: 'Enter a height between 50 and 272 cm' });
      db.prepare('UPDATE users SET height_cm = ? WHERE id = ?').run(h === null ? null : Math.round(h * 10) / 10, req.user.id);
    }
    if (new_password !== undefined) {
      if (typeof new_password !== 'string' || new_password.length < 8) {
        return reply.code(400).send({ error: 'New password must be at least 8 characters' });
      }
      const settingFirstPassword = req.user.password_hash === NO_PASSWORD;
      if (!settingFirstPassword && !(await verifyPassword(String(current_password ?? ''), req.user.password_hash))) {
        return reply.code(400).send({ error: 'Current password is wrong' });
      }
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(new_password), req.user.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(req.user.id, req.tokenHash);
    }
    db.prepare(`UPDATE users SET display_name = COALESCE(?, display_name), unit = COALESCE(?, unit) WHERE id = ?`)
      .run(display_name?.trim() || null, unit ?? null, req.user.id);
    return publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id));
  });
}
