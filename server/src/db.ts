import { DatabaseSync } from 'node:sqlite';

/** Append-only migrations; the schema version lives in PRAGMA user_version. Never edit one that has shipped. */
export const MIGRATIONS: string[] = [
  `CREATE TABLE users (
     id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL,
     is_admin INTEGER NOT NULL DEFAULT 0, settings TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT (datetime('now')));
   CREATE TABLE sessions (
     token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     csrf TEXT NOT NULL, expires_at INTEGER NOT NULL);
   CREATE TABLE boards (
     id INTEGER PRIMARY KEY, name TEXT NOT NULL, emoji TEXT NOT NULL DEFAULT '📋', position REAL NOT NULL,
     version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')));
   CREATE TABLE columns (
     id INTEGER PRIMARY KEY, board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
     name TEXT NOT NULL, color TEXT NOT NULL DEFAULT '#8b5cf6', position REAL NOT NULL, version INTEGER NOT NULL DEFAULT 1);
   CREATE TABLE cards (
     id INTEGER PRIMARY KEY, board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
     column_id INTEGER NOT NULL REFERENCES columns(id) ON DELETE CASCADE,
     title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200), description TEXT NOT NULL DEFAULT '',
     priority TEXT NOT NULL DEFAULT 'none' CHECK (priority IN ('none','low','medium','high','urgent')),
     due_date TEXT CHECK (due_date IS NULL OR date(due_date) IS due_date),
     labels TEXT NOT NULL DEFAULT '[]', checklist TEXT NOT NULL DEFAULT '[]',
     position REAL NOT NULL, archived INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 1,
     created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
   CREATE INDEX cards_board ON cards(board_id, column_id, position);`,
  `CREATE TABLE comments (
     id INTEGER PRIMARY KEY, card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 5000), created_at TEXT NOT NULL DEFAULT (datetime('now')));
   CREATE INDEX comments_card ON comments(card_id, id);
   ALTER TABLE cards ADD COLUMN assignees TEXT NOT NULL DEFAULT '[]';
   ALTER TABLE cards ADD COLUMN reminder_at TEXT;
   ALTER TABLE cards ADD COLUMN reminded INTEGER NOT NULL DEFAULT 0;
   CREATE INDEX cards_reminder ON cards(reminded, reminder_at);`,
];

export function openDb(file = ':memory:'): DatabaseSync {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  const current = Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
  if (current > MIGRATIONS.length) { db.close(); throw new Error(`database schema v${current} is newer than this build`); }
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN IMMEDIATE');
    try { db.exec(MIGRATIONS[v]); db.exec(`PRAGMA user_version = ${v + 1}`); db.exec('COMMIT'); }
    catch (err) { db.exec('ROLLBACK'); db.close(); throw err; }
  }
  return db;
}
