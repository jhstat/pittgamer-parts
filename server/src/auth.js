// Password hashing and sign-in sessions.
// Passwords are never stored: only a salted scrypt hash goes into Accounts.password.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export function hashPassword(password) {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 32);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [scheme, saltHex, keyHex] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

// Sessions live in memory: a random token maps to a userID. Restarting the server signs everyone out.
const sessions = new Map();

export function createSession(userID) {
  const token = randomBytes(24).toString('hex');
  sessions.set(token, userID);
  return token;
}

export function destroySession(token) {
  sessions.delete(token);
}

export function sessionUserID(token) {
  return sessions.get(token) ?? null;
}
