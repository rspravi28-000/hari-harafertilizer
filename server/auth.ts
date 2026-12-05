import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db';

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  role: 'owner' | 'staff';
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

const COOKIE_NAME = 'agricore_sid';
const SESSION_DAYS = 7;

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      out[key] = decodeURIComponent(val);
    }
  }
  return out;
}

export function createSession(userId: number, res: Response): void {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(`DELETE FROM sessions WHERE expires_at < datetime('now')`).run();
  db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)`).run(
    tokenHash,
    userId,
    expiresAt
  );

  res.cookie(COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  });
}

export function destroySession(req: Request, res: Response): void {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[COOKIE_NAME];
  if (rawToken) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(hashToken(rawToken));
  }
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

export function getDefaultOwner(): AuthUser {
  const row = db
    .prepare(`SELECT id, username, full_name, role FROM users WHERE role = 'owner' AND active = 1 ORDER BY id ASC LIMIT 1`)
    .get() as AuthUser | undefined;
  return (
    row ?? {
      id: 1,
      username: 'owner',
      full_name: 'Shop Owner',
      role: 'owner',
    }
  );
}

export function getUserFromRequest(_req: Request): AuthUser | null {
  return getDefaultOwner();
}

export function requireAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  req.user = getDefaultOwner();
  next();
}

export function requireOwner(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  if (!req.user) {
    req.user = getDefaultOwner();
  }
  next();
}

