import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { emailField, HttpError, nameField, passwordField, validate } from './http.js';

const deriveKey = promisify(scrypt);
const sessionLifetime = 7 * 24 * 60 * 60 * 1000;
const resetLifetime = 15 * 60 * 1000;
const tokenHash = (token) => createHash('sha256').update(token).digest('hex');
const publicUser = ({ _id, name, email }) => ({ id: _id.toString(), name, email });
const profileSchema = z.strictObject({ name: nameField, email: emailField });
const registrationSchema = profileSchema.extend({ password: passwordField });
const loginSchema = z.strictObject({ email: emailField, password: z.string().min(1).max(128) });
const passwordSchema = z.strictObject({
  currentPassword: loginSchema.shape.password,
  newPassword: passwordField,
});
const resetSchema = z.strictObject({
  email: emailField,
  code: z.string().trim().toLowerCase().regex(/^[a-f0-9]{32}$/, 'Enter the 32-character reset code.'),
  newPassword: passwordField,
});

export async function issuePasswordReset(database, email) {
  const code = randomBytes(16).toString('hex');
  const { matchedCount } = await database.collection('users').updateOne(
    { email: emailField.parse(email) },
    { $set: { passwordReset: { hash: tokenHash(code), expiresAt: new Date(Date.now() + resetLifetime) } } },
  );
  return matchedCount ? code : null;
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await deriveKey(password, salt, 64);
  return `${salt}:${key.toString('hex')}`;
}

async function matchesPassword(password, stored) {
  // Do comparable work even when the email has no account.
  const [salt, key] = stored ? stored.split(':') : ['0'.repeat(32), '0'.repeat(128)];
  const derived = await deriveKey(password, salt, 64);
  return timingSafeEqual(derived, Buffer.from(key, 'hex')) && Boolean(stored);
}

export function accounts(database, secureCookies) {
  const router = Router();
  const users = database.collection('users');
  const sessions = database.collection('sessions');
  const cookie = { httpOnly: true, sameSite: 'strict', secure: secureCookies, path: '/' };
  const cookieName = secureCookies ? '__Host-daymark' : 'daymark';
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: 'Too many attempts. Try again later.' }),
  });

  async function signIn(res, user) {
    const token = randomBytes(32).toString('hex');
    await sessions.insertOne({
      _id: tokenHash(token),
      userId: user._id,
      credentialVersion: user.credentialVersion,
      expiresAt: new Date(Date.now() + sessionLifetime),
    });
    res.cookie(cookieName, token, { ...cookie, maxAge: sessionLifetime });
  }

  async function findSessionAccount(req) {
    const token = req.cookies[cookieName];
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
      return null;
    }
    const session = await sessions.findOne({
      _id: tokenHash(token),
      expiresAt: { $gt: new Date() },
    });
    const user = session && await users.findOne({
      _id: session.userId,
      credentialVersion: session.credentialVersion,
    });
    return user ? { user, session } : null;
  }

  async function authenticate(req, _res, next) {
    const account = await findSessionAccount(req);
    if (!account) throw new HttpError(401, 'Please sign in to continue.');
    req.user = account.user;
    req.session = account.session;
    next();
  }

  router.get('/auth/session', async (req, res) => {
    const account = await findSessionAccount(req);
    res.json({ user: account ? publicUser(account.user) : null });
  });

  router.post('/auth/register', limit, async (req, res) => {
    const { name, email, password } = validate(registrationSchema, req.body);
    const user = { name, email, passwordHash: await hashPassword(password), credentialVersion: 0 };
    const result = await users.insertOne(user);
    user._id = result.insertedId;
    await signIn(res, user);
    res.status(201).json({ user: publicUser(user) });
  });

  router.post('/auth/login', limit, async (req, res) => {
    const { email, password } = validate(loginSchema, req.body);
    const user = await users.findOne({ email });
    if (!(await matchesPassword(password, user?.passwordHash))) {
      throw new HttpError(401, 'Email or password is incorrect.');
    }
    await signIn(res, user);
    res.json({ user: publicUser(user) });
  });

  router.post('/auth/reset-password', limit, async (req, res) => {
    const { email, code, newPassword } = validate(resetSchema, req.body);
    const filter = { email, 'passwordReset.hash': tokenHash(code) };
    const invalidCode = () => new HttpError(400, 'The reset code is invalid or expired.');
    const account = await users.findOne({ ...filter, 'passwordReset.expiresAt': { $gt: new Date() } }, { projection: { _id: 1 } });
    if (!account) throw invalidCode();

    const passwordHash = await hashPassword(newPassword);
    const { matchedCount } = await users.updateOne(
      { ...filter, _id: account._id, 'passwordReset.expiresAt': { $gt: new Date() } },
      { $set: { passwordHash }, $inc: { credentialVersion: 1 }, $unset: { passwordReset: '' } },
    );
    if (!matchedCount) throw invalidCode();
    res.sendStatus(204);
  });

  router.post('/auth/logout', authenticate, async (req, res) => {
    await sessions.deleteOne({ _id: req.session._id });
    res.clearCookie(cookieName, cookie).sendStatus(204);
  });

  router.get('/profile', authenticate, (req, res) => res.json({ user: publicUser(req.user) }));

  router.patch('/profile', authenticate, async (req, res) => {
    const changes = validate(profileSchema, req.body);
    const user = await users.findOneAndUpdate(
      { _id: req.user._id },
      { $set: changes, $unset: { passwordReset: '' } },
      { returnDocument: 'after' },
    );
    res.json({ user: publicUser(user) });
  });

  router.put('/profile/password', authenticate, limit, async (req, res) => {
    const { currentPassword, newPassword } = validate(passwordSchema, req.body);
    if (!(await matchesPassword(currentPassword, req.user.passwordHash))) {
      throw new HttpError(400, 'Current password is incorrect.');
    }
    const user = await users.findOneAndUpdate(
      { _id: req.user._id, credentialVersion: req.user.credentialVersion },
      { $set: { passwordHash: await hashPassword(newPassword) }, $inc: { credentialVersion: 1 }, $unset: { passwordReset: '' } },
      { returnDocument: 'after' },
    );
    if (!user) throw new HttpError(409, 'The password changed in another session. Sign in again.');
    await signIn(res, user);
    res.sendStatus(204);
  });

  return { router, authenticate };
}
