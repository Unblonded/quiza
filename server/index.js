// Quiza server: serves the static site and an optional account API.
// Without an account the site works entirely from localStorage; with one,
// the same data is synced to this server so it follows you between devices.
import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { openDb } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const PROD = process.env.NODE_ENV === 'production';
const COOKIE = 'quiza_sid';
const SESSION_DAYS = 30;
const MAX_DATA_BYTES = '5mb';

// Share limits keep the shares table from growing without bound.
const SHARE = {
  maxQuestions: 300,
  maxOptions: 10,
  maxText: 2000,              // characters per question / option / explanation
  maxBytes: 256 * 1024,       // per shared quiz
  maxPerUser: 100,            // distinct shared quizzes per account
  expireDays: 180,            // links nobody opens for this long are deleted
};

const db = openDb(DATA_DIR);
const scrypt = promisify(crypto.scrypt);

/* ---------------------------- Passwords ---------------------------- */
async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw.normalize('NFKC'), salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}
async function verifyPassword(pw, stored) {
  const [alg, saltHex, keyHex] = String(stored).split('$');
  if (alg !== 'scrypt' || !saltHex || !keyHex) return false;
  const key = await scrypt(pw.normalize('NFKC'), Buffer.from(saltHex, 'hex'), 64);
  const expected = Buffer.from(keyHex, 'hex');
  return expected.length === key.length && crypto.timingSafeEqual(expected, key);
}
// Used when the email doesn't exist so a failed login takes the same time either way.
const DUMMY_HASH = await hashPassword(crypto.randomBytes(16).toString('hex'));

/* ---------------------------- Sessions ---------------------------- */
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = Date.now() + SESSION_DAYS * 864e5;
  db.createSession(sha256(token), userId, expires); // only the hash is stored
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: PROD, path: '/', expires: new Date(expires),
  });
}

function loadUser(req, _res, next) {
  const token = readCookie(req, COOKIE);
  req.user = token ? db.userForSession(sha256(token)) || null : null;
  req.sessionHash = token ? sha256(token) : null;
  next();
}

function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please sign in.' });
  next();
}

/* ---------------------------- Rate limit ---------------------------- */
// Small in-memory limiter for the auth endpoints (per IP, sliding window).
function rateLimit({ windowMs, max }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  }, windowMs).unref();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip;
    let h = hits.get(key);
    if (!h || h.reset < now) h = { count: 0, reset: now + windowMs };
    h.count++;
    hits.set(key, h);
    if (h.count > max) {
      res.set('Retry-After', Math.ceil((h.reset - now) / 1000));
      return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
    }
    next();
  };
}

/* ---------------------------- Validation ---------------------------- */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function readCredentials(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: 'Enter a valid email address.' };
  if (password.length < 8) return { error: 'Password must be at least 8 characters.' };
  if (password.length > 200) return { error: 'Password is too long.' };
  return { email, password };
}

function validData(d) {
  return d && typeof d === 'object' && !Array.isArray(d)
    && d.quizzes && typeof d.quizzes === 'object'
    && d.progress && typeof d.progress === 'object';
}

const SHARE_ID_RE = /^[A-Za-z0-9_-]{12}$/;
const contentId = json => crypto.createHash('sha256').update(json).digest('base64url').slice(0, 12);

// Rebuild the shared quiz from known fields only, rejecting anything over the limits.
function cleanSharePayload(p) {
  const str = (s, max = SHARE.maxText) => typeof s === 'string' && s.length <= max;
  if (!p || typeof p !== 'object' || p.v !== 1 || !Array.isArray(p.q)) return { error: 'Invalid quiz.' };
  if (!p.q.length) return { error: 'The quiz has no questions.' };
  if (p.q.length > SHARE.maxQuestions) return { error: `Shared quizzes can have at most ${SHARE.maxQuestions} questions.` };
  const q = [];
  for (const [i, row] of p.q.entries()) {
    if (!Array.isArray(row)) return { error: `Question ${i + 1} is invalid.` };
    const [text, options, answer, explanation] = row;
    if (!str(text) || !text.trim()) return { error: `Question ${i + 1} has no text or is too long.` };
    if (!Array.isArray(options) || options.length < 2 || options.length > SHARE.maxOptions || !options.every(o => str(o))) {
      return { error: `Question ${i + 1} needs 2 to ${SHARE.maxOptions} options of up to ${SHARE.maxText} characters.` };
    }
    if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) return { error: `Question ${i + 1} has an invalid answer.` };
    if (explanation !== undefined && explanation !== '' && !str(explanation)) return { error: `Question ${i + 1}'s explanation is too long.` };
    q.push(explanation ? [text, options, answer, explanation] : [text, options, answer]);
  }
  const title = str(p.t, 200) && p.t.trim() ? p.t.trim() : 'Shared quiz';
  return { quiz: { v: 1, t: title, q } };
}

/* ---------------------------- App ---------------------------- */
const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY);

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
  });
  next();
});

const api = express.Router();
api.use(express.json({ limit: MAX_DATA_BYTES }));
// JSON-only API: a cross-site form can't send application/json, which (with
// SameSite=Lax cookies) protects the state-changing endpoints from CSRF.
api.use((req, res, next) => {
  if (req.method !== 'GET' && !req.is('application/json')) {
    return res.status(415).json({ error: 'Expected application/json.' });
  }
  next();
});
api.use(loadUser);

const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });

api.get('/health', (_req, res) => res.json({ ok: true, accounts: true }));

api.get('/me', (req, res) => {
  res.json({ user: req.user ? { id: req.user.id, email: req.user.email } : null });
});

api.post('/auth/register', authLimit, async (req, res) => {
  const c = readCredentials(req.body);
  if (c.error) return res.status(400).json({ error: c.error });
  if (db.findUserByEmail(c.email)) return res.status(409).json({ error: 'An account with that email already exists. Sign in instead.' });
  let id;
  try {
    id = db.createUser(c.email, await hashPassword(c.password));
  } catch (e) {
    if (/UNIQUE/i.test(e.message)) return res.status(409).json({ error: 'An account with that email already exists. Sign in instead.' });
    throw e;
  }
  startSession(res, id);
  res.status(201).json({ user: { id, email: c.email } });
});

api.post('/auth/login', authLimit, async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const user = email ? db.findUserByEmail(email) : null;
  const ok = await verifyPassword(password, user ? user.pw_hash : DUMMY_HASH);
  if (!user || !ok) return res.status(401).json({ error: 'Wrong email or password.' });
  startSession(res, user.id);
  res.json({ user: { id: user.id, email: user.email } });
});

api.post('/auth/logout', (req, res) => {
  if (req.sessionHash) db.deleteSession(req.sessionHash);
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

api.get('/data', requireUser, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(db.getData(req.user.id));
});

api.put('/data', requireUser, (req, res) => {
  const { data, baseVersion } = req.body || {};
  if (!validData(data)) return res.status(400).json({ error: 'Invalid data.' });
  if (!Number.isInteger(baseVersion) || baseVersion < 0) return res.status(400).json({ error: 'Invalid baseVersion.' });
  const result = db.putData(req.user.id, data, baseVersion);
  if (!result.ok) return res.status(409).json({ error: 'Out of date.', data: result.data, version: result.version });
  res.json({ version: result.version });
});

/* ---------------------------- Shares ---------------------------- */
const shareLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 60 });

api.post('/shares', requireUser, shareLimit, (req, res) => {
  const { quiz, error } = cleanSharePayload(req.body?.quiz);
  if (error) return res.status(400).json({ error });
  const json = JSON.stringify(quiz);
  if (Buffer.byteLength(json) > SHARE.maxBytes) {
    return res.status(413).json({ error: `This quiz is too large to share as a short link (max ${SHARE.maxBytes / 1024} KB).` });
  }
  // Same content from the same owner gives the same id: re-sharing an identical quiz stores nothing new.
  // Owners can edit a share in place, so a row with this hash that belongs to someone else, or
  // whose content has since been edited, isn't reused; the new share gets a random id instead.
  let id = contentId(json);
  const row = db.shareRow(id);
  if (row && row.owner_id === req.user.id && row.data === json) return res.status(201).json({ id });
  if (row) id = crypto.randomBytes(9).toString('base64url');
  if (db.countShares(req.user.id) >= SHARE.maxPerUser) {
    return res.status(429).json({ error: `You've reached the limit of ${SHARE.maxPerUser} shared quizzes.` });
  }
  db.createShare(id, req.user.id, quiz);
  res.status(201).json({ id });
});

// Find the short link the user already made for this exact content (links made before
// edits were possible weren't recorded on the quiz). 404 if there isn't one of theirs.
api.post('/shares/lookup', requireUser, (req, res) => {
  const { quiz, error } = cleanSharePayload(req.body?.quiz);
  if (error) return res.status(400).json({ error });
  const id = contentId(JSON.stringify(quiz));
  const row = db.shareRow(id);
  if (!row || row.owner_id !== req.user.id) return res.status(404).json({ error: 'Not found.' });
  res.json({ id, public: row.published_at != null });
});

// Replace a short link's quiz with an edited version. The link itself stays the same.
api.put('/shares/:id', requireUser, shareLimit, (req, res) => {
  if (!SHARE_ID_RE.test(req.params.id)) return res.status(404).json({ error: 'This share link has expired or does not exist.' });
  const { quiz, error } = cleanSharePayload(req.body?.quiz);
  if (error) return res.status(400).json({ error });
  if (Buffer.byteLength(JSON.stringify(quiz)) > SHARE.maxBytes) {
    return res.status(413).json({ error: `This quiz is too large to share as a short link (max ${SHARE.maxBytes / 1024} KB).` });
  }
  const row = db.shareRow(req.params.id);
  if (!row) return res.status(404).json({ error: 'This share link has expired or does not exist.' });
  if (row.owner_id !== req.user.id) return res.status(403).json({ error: 'You can only update links you created.' });
  db.updateShare(req.params.id, req.user.id, quiz);
  res.json({ id: req.params.id, public: row.published_at != null });
});

// List or unlist a short link in public search. Owner only.
api.put('/shares/:id/public', requireUser, shareLimit, (req, res) => {
  if (!SHARE_ID_RE.test(req.params.id)) return res.status(404).json({ error: 'This share link has expired or does not exist.' });
  const on = req.body?.public === true;
  const row = db.shareRow(req.params.id);
  if (!row) return res.status(404).json({ error: 'This share link has expired or does not exist.' });
  if (row.owner_id !== req.user.id) return res.status(403).json({ error: 'You can only publish quizzes you shared.' });
  db.setPublished(req.params.id, req.user.id, on, JSON.parse(row.data).t);
  res.json({ id: req.params.id, public: on });
});

// Public quiz search. Anyone can browse; results link to the normal share preview.
const searchLimit = rateLimit({ windowMs: 60 * 1000, max: 60 });
api.get('/public', searchLimit, (req, res) => {
  const text = String(req.query.q || '').trim().slice(0, 100);
  const sort = req.query.sort === 'popular' ? 'popular' : 'recent';
  const page = Math.max(0, Math.min(50, parseInt(req.query.page, 10) || 0));
  const PER = 24;
  const rows = db.searchPublic({ text, sort, limit: PER + 1, offset: page * PER });
  res.set('Cache-Control', 'public, max-age=30');
  res.json({ results: rows.slice(0, PER), more: rows.length > PER });
});

api.get('/shares/:id', (req, res) => {
  if (!SHARE_ID_RE.test(req.params.id)) return res.status(404).json({ error: 'Not found.' });
  const quiz = db.getShare(req.params.id);
  if (!quiz) return res.status(404).json({ error: 'This share link has expired or does not exist.' });
  if (req.query.from === 'discover') db.countOpen(req.params.id); // popularity for public search
  res.set('Cache-Control', 'public, max-age=30'); // short, so edits show up quickly
  res.json({ quiz });
});

api.use((req, res) => res.status(404).json({ error: 'Not found.' }));
api.use((err, _req, res, _next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Your library is too large to sync.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong.' });
});

app.use('/api', api);
app.use(express.static(path.join(ROOT, 'public'), { extensions: ['html'] }));
app.use('/samples', express.static(path.join(ROOT, 'samples')));

function housekeeping() {
  db.purgeExpiredSessions();
  db.purgeStaleShares(SHARE.expireDays * 864e5);
}
housekeeping();
setInterval(housekeeping, 60 * 60 * 1000).unref();

const server = app.listen(PORT, () => {
  console.log(`Quiza running at http://localhost:${PORT}`);
});

// Close the database cleanly on Ctrl+C or when the host stops the process.
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => { db.close(); process.exit(0); });
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
