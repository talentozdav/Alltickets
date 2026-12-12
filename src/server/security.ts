import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { UserRole } from '../types';

const EXPLICIT_SESSION_SECRET = process.env.SESSION_SECRET || '';

// Never allow an empty-string HMAC key in any environment.
function resolveSessionSecret(): string {
  if (EXPLICIT_SESSION_SECRET) return EXPLICIT_SESSION_SECRET;
  if (process.env.NODE_ENV === 'production') {
    const seed = process.env.ADMIN_PASSCODE || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.TICKET_SIGNING_SECRET;
    if (seed) {
      return crypto.createHash('sha256').update(`alltickets-session:${seed}`).digest('hex');
    }
    return crypto.randomBytes(32).toString('hex');
  }
  return 'local-development-only-session-secret';
}

const SESSION_SECRET = resolveSessionSecret();
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE || '';

export function isSessionSecretConfigured(): boolean {
  return Boolean(EXPLICIT_SESSION_SECRET);
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
}

export interface SessionPayload {
  userId: string;
  email: string;
  role: UserRole;
  fullName: string;
  exp: number; // Expiration timestamp
}

// 1. Password Hashing via native crypto.scrypt
export async function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export async function verifyPassword(password: string, combinedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const [salt, key] = combinedHash.split(':');
    if (!salt || !key) return resolve(false);

    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return resolve(false);
      try {
        const keyBuffer = Buffer.from(key, 'hex');
        const match = crypto.timingSafeEqual(keyBuffer, derivedKey);
        resolve(match);
      } catch {
        resolve(false);
      }
    });
  });
}

// 2. Cryptographic Session Token Generation & Verification
export function createSessionToken(user: AuthenticatedUser): string {
  const payload: SessionPayload = {
    userId: user.id,
    email: user.email,
    role: user.role,
    fullName: user.fullName,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days validity
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(encodedPayload).digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const [encodedPayload, signature] = token.split('.');
    if (!encodedPayload || !signature) return null;

    const expectedSignature = crypto.createHmac('sha256', SESSION_SECRET).update(encodedPayload).digest('base64url');
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSignature);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const payload: SessionPayload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf-8'));
    if (Date.now() > payload.exp) {
      return null; // Expired
    }
    return payload;
  } catch {
    return null;
  }
}

// 2A. Signed Password Reset Tokens (30-min validity, single-use nonce)
export function createPasswordResetToken(email: string): { token: string; jti: string; expiresAt: string } {
  const jti = crypto.randomBytes(12).toString('hex');
  const exp = Date.now() + 30 * 60 * 1000;
  const encoded = Buffer.from(JSON.stringify({
    purpose: 'password_reset',
    email: email.toLowerCase().trim(),
    jti,
    exp,
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return { token: `${encoded}.${sig}`, jti, expiresAt: new Date(exp).toISOString() };
}

export function verifyPasswordResetToken(token: string): { email: string; jti: string; exp: number } | null {
  try {
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8'));
    if (payload.purpose !== 'password_reset' || Date.now() > payload.exp || !payload.email || !payload.jti) return null;
    return { email: payload.email, jti: payload.jti, exp: payload.exp };
  } catch {
    return null;
  }
}

// 3. Rate Limiter Middleware (Sliding Window in memory)
interface RateLimitBucket {
  count: number;
  resetAt: number;
}
const rateLimitStore = new Map<string, RateLimitBucket>();

export function rateLimiter(limit: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown-client';
    const key = `${req.baseUrl}${req.path}:${ip}`;
    const now = Date.now();

    const bucket = rateLimitStore.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    bucket.count += 1;
    if (bucket.count > limit) {
      return res.status(429).json({
        error: 'Too many requests. Please slow down and try again later.',
        retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000),
      });
    }

    next();
  };
}

// Periodic cleanup of expired rate limit buckets (unref'd to allow clean process termination)
const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateLimitStore.entries()) {
    if (now > bucket.resetAt) {
      rateLimitStore.delete(key);
    }
  }
}, 60000);
cleanupInterval.unref();

// 4. Server-Side Authentication & Role Authorization Middleware
export function authenticateRequest(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    (req as any).user = null;
    return next();
  }

  const token = authHeader.split(' ')[1];
  const session = verifySessionToken(token);
  (req as any).user = session;
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = (req as any).user as SessionPayload | null;
  if (!user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  next();
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).user as SessionPayload | null;
    if (!user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({ error: `Forbidden. Requires one of [${allowedRoles.join(', ')}] permissions.` });
    }
    next();
  };
}

// 5. Admin Passcode & First-Run Claim Helper
let claimedAdminHash: string | null = null;

export function isMasterAdminConfigured(): boolean {
  return Boolean(ADMIN_PASSCODE) || Boolean(claimedAdminHash);
}

export function getAdminPasscodeConfigured(): boolean {
  return Boolean(ADMIN_PASSCODE);
}

export async function claimFirstRunAdmin(password: string): Promise<boolean> {
  if (ADMIN_PASSCODE || claimedAdminHash) {
    return false; // Already claimed or configured in process.env
  }
  claimedAdminHash = await hashPassword(password);
  return true;
}

export async function verifyAdminPasscode(input: string): Promise<boolean> {
  if (ADMIN_PASSCODE) {
    const inputBuf = Buffer.from(input);
    const adminBuf = Buffer.from(ADMIN_PASSCODE);
    if (inputBuf.length !== adminBuf.length) return false;
    return crypto.timingSafeEqual(inputBuf, adminBuf);
  }
  if (claimedAdminHash) {
    return await verifyPassword(input, claimedAdminHash);
  }
  return false;
}
