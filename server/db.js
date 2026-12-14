// SQLite storage using Node's built-in driver (no native dependencies).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

// Strong references to open connections. In some Node releases a prepared
// statement doesn't keep its DatabaseSync alive, so if nothing else references
// the connection, garbage collection closes it and every query then fails with
// "statement has been finalized". Holding it here keeps it open for the process.
const openConnections = new Set();

export function openDb(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'quiza.db'));
  openConnections.add(db);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      email      TEXT NOT NULL UNIQUE COLLATE NOCASE,
      pw_hash    TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

    -- One JSON document per user: { quizzes, progress, deleted }.
    -- version increments on every write so clients can detect conflicts.
    CREATE TABLE IF NOT EXISTS user_data (
      user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      data       TEXT NOT NULL,
      version    INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    -- Shared quizzes for short links. id is derived from a hash of the content,
    -- so sharing the same quiz again reuses the row instead of adding one.
    CREATE TABLE IF NOT EXISTS shares (
      id          TEXT PRIMARY KEY,
      owner_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
      data        TEXT NOT NULL,
      created_at  INTEGER NOT NULL,
      last_opened INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS shares_owner ON shares(owner_id);
    CREATE INDEX IF NOT EXISTS shares_last_opened ON shares(last_opened);
  `);

  const q = {
    insertUser: db.prepare('INSERT INTO users (email, pw_hash, created_at) VALUES (?, ?, ?)'),
    userByEmail: db.prepare('SELECT id, email, pw_hash FROM users WHERE email = ?'),
    insertSession: db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)'),
    sessionUser: db.prepare(`
      SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ?`),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    purgeSessions: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
    getData: db.prepare('SELECT data, version FROM user_data WHERE user_id = ?'),
    insertData: db.prepare('INSERT INTO user_data (user_id, data, version, updated_at) VALUES (?, ?, 1, ?)'),
    updateData: db.prepare(`
      UPDATE user_data SET data = ?, version = version + 1, updated_at = ?
      WHERE user_id = ? AND version = ?`),
    getShare: db.prepare('SELECT data, last_opened FROM shares WHERE id = ?'),
    insertShare: db.prepare('INSERT OR IGNORE INTO shares (id, owner_id, data, created_at, last_opened) VALUES (?, ?, ?, ?, ?)'),
    touchShare: db.prepare('UPDATE shares SET last_opened = ? WHERE id = ?'),
    countShares: db.prepare('SELECT COUNT(*) AS n FROM shares WHERE owner_id = ?'),
    purgeShares: db.prepare('DELETE FROM shares WHERE last_opened <= ?'),
  };

  return {
    connection: db, // also referenced here, for as long as this object lives
    close() {
      if (!openConnections.has(db)) return;
      openConnections.delete(db);
      db.close();
    },

    createUser(email, pwHash) {
      return Number(q.insertUser.run(email, pwHash, Date.now()).lastInsertRowid);
    },
    findUserByEmail: email => q.userByEmail.get(email),
    createSession: (tokenHash, userId, expiresAt) => q.insertSession.run(tokenHash, userId, expiresAt),
    userForSession: tokenHash => q.sessionUser.get(tokenHash, Date.now()),
    deleteSession: tokenHash => q.deleteSession.run(tokenHash),
    purgeExpiredSessions: () => q.purgeSessions.run(Date.now()),

    getShare(id) {
      const row = q.getShare.get(id);
      if (!row) return null;
      // Only write when the date has moved on by a day, so popular links don't cause a write per view.
      if (Date.now() - row.last_opened > 864e5) q.touchShare.run(Date.now(), id);
      return JSON.parse(row.data);
    },
    shareExists: id => !!q.getShare.get(id),
    countShares: ownerId => q.countShares.get(ownerId).n,
    createShare(id, ownerId, data) {
      const now = Date.now();
      q.insertShare.run(id, ownerId, JSON.stringify(data), now, now);
    },
    purgeStaleShares: maxAgeMs => q.purgeShares.run(Date.now() - maxAgeMs),

    getData(userId) {
      const row = q.getData.get(userId);
      return row ? { data: JSON.parse(row.data), version: row.version } : { data: null, version: 0 };
    },
    // Optimistic concurrency: the write only lands if baseVersion matches the stored version.
    putData(userId, data, baseVersion) {
      const json = JSON.stringify(data);
      const now = Date.now();
      if (baseVersion === 0) {
        try {
          q.insertData.run(userId, json, now);
          return { ok: true, version: 1 };
        } catch (e) {
          if (!/UNIQUE|PRIMARY KEY/i.test(e.message)) throw e;
          return { ok: false, ...this.getData(userId) };
        }
      }
      const res = q.updateData.run(json, now, userId, baseVersion);
      if (res.changes === 1) return { ok: true, version: baseVersion + 1 };
      return { ok: false, ...this.getData(userId) };
    },
  };
}
