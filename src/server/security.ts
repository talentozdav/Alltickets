import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { UserRole } from '../types';

// Production sessions must use a deployment-managed secret. The fallback is local-only.
const SESSION_SECRET = process.env.SESSION_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'local-development-only-session-secret');
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE || '';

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
  if (!SESSION_SECRET) throw new Error('SESSION_SECRET is required in production.');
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
  if (!SESSION_SECRET) return null;
  try {
    const [encodedPayload, signature] = token.split('.');
    if (!encodedPayload || !signature) return null;

    const expectedSignature = crypto.createHmac('sha256', SESSION_SECRET).update(encodedPayload).digest('base64url');
    if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))) {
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
export function authenticateRequest(req: Request, res: Response, next: NextFunction) {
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
    // If process.env.ADMIN_PASSCODE is configured, it always takes precedence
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
