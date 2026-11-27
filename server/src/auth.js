import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { db } from './db.js';

const scryptAsync = promisify(scrypt);
const SESSION_DAYS = 90;
const INVITE_CODE = process.env.INVITE_CODE || '';
const REGISTRATION = (process.env.REGISTRATION || 'open').toLowerCase(); // open | invite | closed

async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

async function verifyPassword(password, stored) {
  const [, saltB64, hashB64] = stored.split('$');
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scryptAsync(password, Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(expected, actual);
}

const sha256 = (s) => createHash('sha256').update(s).digest('hex');

function createSession(userId) {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sha256(token), userId, expires);
  return token;
}

export function publicUser(u) {
  return { id: u.id, username: u.username, display_name: u.display_name, unit: u.unit };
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

export async function authenticate(req, reply) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return reply.code(401).send({ error: 'Not signed in' });
  const row = db.prepare(`
    SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?`).get(sha256(token));
  if (!row || row.expires_at < new Date().toISOString()) {
    return reply.code(401).send({ error: 'Session expired, please sign in again' });
  }
  req.user = row;
  req.tokenHash = sha256(token);
}

export default async function authRoutes(app) {
  app.get('/api/auth/config', async () => ({ registration: REGISTRATION }));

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
    const { display_name, unit, current_password, new_password } = req.body ?? {};
    if (unit !== undefined && !['kg', 'lb'].includes(unit)) return reply.code(400).send({ error: 'Unit must be kg or lb' });
    if (new_password !== undefined) {
      if (typeof new_password !== 'string' || new_password.length < 8) {
        return reply.code(400).send({ error: 'New password must be at least 8 characters' });
      }
      if (!(await verifyPassword(String(current_password ?? ''), req.user.password_hash))) {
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
