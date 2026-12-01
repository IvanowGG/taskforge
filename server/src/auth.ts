import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { AppError } from './errors.ts';

// OWASP minimum for Argon2id (m = 19 MiB, t = 2, p = 1), stored as a PHC string so parameters can be raised later.
const ARGON = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };
export const SESSION_MS = 7 * 24 * 3600 * 1000;
const b64 = (b: Buffer) => b.toString('base64').replace(/=+$/, '');
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const tag = crypto.argon2Sync('argon2id', { message: password, nonce: salt, ...ARGON });
  return `$argon2id$v=19$m=${ARGON.memory},t=${ARGON.passes},p=${ARGON.parallelism}$${b64(salt)}$${b64(tag)}`;
}

export function verifyPassword(password: string, phc: string): boolean {
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(phc);
  if (!m) return false;
  const expected = Buffer.from(m[5], 'base64');
  const tag = crypto.argon2Sync('argon2id', {
    message: password, nonce: Buffer.from(m[4], 'base64'),
    memory: Number(m[1]), passes: Number(m[2]), parallelism: Number(m[3]), tagLength: expected.length,
  });
  return crypto.timingSafeEqual(tag, expected);
}

// Unknown usernames are verified against this, so "no such user" takes as long as "wrong password".
const DUMMY = hashPassword(crypto.randomBytes(16).toString('hex'));

export interface User { id: number; username: string; is_admin: number }
export interface Session { user: User; csrf: string; tokenHash: string }

export function checkCredentials(username: unknown, password: unknown) {
  if (typeof username !== 'string' || !/^[A-Za-z0-9_.-]{3,32}$/.test(username))
    throw new AppError(400, 'invalid_username', 'Username: 3-32 letters, digits, _ . -');
  if (typeof password !== 'string' || password.length < 8 || password.length > 1024)
    throw new AppError(400, 'invalid_password', 'Password: 8-1024 characters');
  return { username, password };
}

export function createAuth(db: DatabaseSync, now = Date.now) {
  const failures = new Map<string, number[]>();
  const WINDOW = 15 * 60_000;
  const MAX_FAIL = 5;
  const recent = (k: string) => (failures.get(k) ?? []).filter((t) => now() - t < WINDOW);

  const startSession = (user: User) => {
    const token = crypto.randomBytes(32).toString('base64url');
    const csrf = crypto.randomBytes(18).toString('base64url');
    db.prepare('INSERT INTO sessions (token_hash, user_id, csrf, expires_at) VALUES (?, ?, ?, ?)')
      .run(sha256(token), user.id, csrf, now() + SESSION_MS);
    return { token, csrf, user };
  };

  return {
    startSession,
    needsSetup: () => (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n === 0,

    createUser(username: unknown, password: unknown, isAdmin = false): User {
      const c = checkCredentials(username, password);
      try {
        return db.prepare('INSERT INTO users (username, password_hash, is_admin) VALUES (?, ?, ?) RETURNING id, username, is_admin')
          .get(c.username, hashPassword(c.password), isAdmin ? 1 : 0) as unknown as User;
      } catch {
        throw new AppError(409, 'username_taken', 'That username is taken');
      }
    },

    login(username: unknown, password: unknown, ip: string) {
      const keys = [`u:${String(username).toLowerCase()}`, `ip:${ip}`];
      for (const k of keys) {
        const r = recent(k);
        if (r.length >= MAX_FAIL) {
          throw new AppError(429, 'too_many_attempts', 'Too many failed sign-ins, try again later',
            { retryAfter: Math.ceil((r[0] + WINDOW - now()) / 1000) });
        }
      }
      const row = typeof username === 'string'
        ? db.prepare('SELECT id, username, is_admin, password_hash FROM users WHERE username = ?').get(username) as
          (User & { password_hash: string }) | undefined
        : undefined;
      const ok = verifyPassword(typeof password === 'string' ? password : '', row?.password_hash ?? DUMMY);
      if (!row || !ok) {
        for (const k of keys) failures.set(k, [...recent(k), now()]);
        throw new AppError(401, 'invalid_credentials', 'Wrong username or password');
      }
      for (const k of keys) failures.delete(k);
      return startSession({ id: row.id, username: row.username, is_admin: row.is_admin });
    },

    session(token: string | undefined): Session | null {
      if (!token) return null;
      const h = sha256(token);
      const row = db.prepare(`SELECT s.csrf, s.expires_at, u.id, u.username, u.is_admin FROM sessions s
        JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`).get(h) as
        { csrf: string; expires_at: number; id: number; username: string; is_admin: number } | undefined;
      if (!row) return null;
      if (row.expires_at <= now()) { db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(h); return null; }
      return { user: { id: row.id, username: row.username, is_admin: row.is_admin }, csrf: row.csrf, tokenHash: h };
    },

    logout(tokenHash: string) { db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash); },

    getSettings(userId: number): Record<string, unknown> {
      const r = db.prepare('SELECT settings FROM users WHERE id = ?').get(userId) as { settings: string };
      return JSON.parse(r.settings) as Record<string, unknown>;
    },
    saveSettings(userId: number, settings: unknown) {
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
        throw new AppError(400, 'invalid_settings', 'Settings must be an object');
      }
      db.prepare('UPDATE users SET settings = ? WHERE id = ?').run(JSON.stringify(settings), userId);
    },
    listUsers: () => db.prepare('SELECT id, username, is_admin FROM users ORDER BY username').all() as unknown as User[],
  };
}
export type Auth = ReturnType<typeof createAuth>;
