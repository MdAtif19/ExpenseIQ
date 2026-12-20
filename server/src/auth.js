import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';

const scryptAsync = promisify(scrypt);

// scrypt cost parameters. N must be a power of two; 16384/8/1 is the
// commonly recommended interactive-login baseline (RFC 7914).
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

/**
 * Hash a password with scrypt and a fresh random salt.
 * Stored format: scrypt$N$r$p$saltHex$hashHex — the parameters travel with
 * the hash so they can be raised later without invalidating old passwords.
 */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
  });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('hex'), derived.toString('hex')].join('$');
}

/** Verify a password against a stored scrypt hash in constant time. */
export async function verifyPassword(password, stored) {
  try {
    const [scheme, n, r, p, saltHex, hashHex] = String(stored).split('$');
    if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
    const expected = Buffer.from(hashHex, 'hex');
    const derived = await scryptAsync(password, Buffer.from(saltHex, 'hex'), expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
    });
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function signToken(user, secret, expiresIn = process.env.JWT_EXPIRES_IN || '7d') {
  return jwt.sign({ sub: user.id, email: user.email, name: user.name }, secret, { expiresIn });
}

export function verifyToken(token, secret) {
  return jwt.verify(token, secret);
}

/** Express middleware: requires `Authorization: Bearer <jwt>`. */
export function requireAuth(secret) {
  return (req, res, next) => {
    const header = req.get('authorization') || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      return res.status(401).json({ error: 'Authentication required. Send a Bearer token.' });
    }
    try {
      const payload = verifyToken(token, secret);
      req.user = { id: payload.sub, email: payload.email, name: payload.name };
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token.' });
    }
  };
}
