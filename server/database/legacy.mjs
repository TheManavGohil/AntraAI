import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import {
  installTeachingTables,
  installChapterTables,
  installExperienceTables,
} from "./legacy-schema.mjs";

export function openLegacyDatabase(
  path = process.env.DATABASE_PATH || "data/yolearn.sqlite",
) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,board TEXT NOT NULL DEFAULT 'Maharashtra State Board',grade INTEGER NOT NULL DEFAULT 9,language TEXT NOT NULL DEFAULT 'English',created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS otps(email TEXT PRIMARY KEY,hash TEXT NOT NULL,expires INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,sent_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS auth_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS lessons(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,topic TEXT NOT NULL,subject TEXT NOT NULL,tutor TEXT NOT NULL,language TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'active',created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS turns(id TEXT PRIMARY KEY,lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,role TEXT NOT NULL,content TEXT NOT NULL,board TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS artifacts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,kind TEXT NOT NULL,title TEXT NOT NULL,content TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS bookmarks(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,title TEXT NOT NULL,kind TEXT NOT NULL,content TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,answers TEXT NOT NULL,score INTEGER NOT NULL,total INTEGER NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,artifact_id));
    CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,kind TEXT NOT NULL,title TEXT NOT NULL,xp INTEGER DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  `);
  const lessonColumns = new Set(
    db
      .prepare("PRAGMA table_info(lessons)")
      .all()
      .map((c) => c.name),
  );
  if (!lessonColumns.has("source_book"))
    db.exec("ALTER TABLE lessons ADD COLUMN source_book TEXT");
  if (!lessonColumns.has("source_chapter"))
    db.exec("ALTER TABLE lessons ADD COLUMN source_chapter INTEGER");
  const userColumns = new Set(
    db
      .prepare("PRAGMA table_info(users)")
      .all()
      .map((c) => c.name),
  );
  if (!userColumns.has("medium"))
    db.exec(
      "ALTER TABLE users ADD COLUMN medium TEXT NOT NULL DEFAULT 'English'",
    );
  if (!userColumns.has("legacy_profile"))
    db.exec("ALTER TABLE users ADD COLUMN legacy_profile TEXT");
  db.exec(
    `UPDATE users SET legacy_profile=json_object('board',board,'grade',grade),board='Maharashtra State Board',grade=9,medium='English' WHERE board!='Maharashtra State Board' OR grade!=9;`,
  );
  for (const [column, type] of [
    ["source_revision", "TEXT"],
    ["source_chapter_id", "TEXT"],
  ]) {
    if (!lessonColumns.has(column))
      db.exec(`ALTER TABLE lessons ADD COLUMN ${column} ${type}`);
  }
  const noteColumns = new Set(
    db
      .prepare("PRAGMA table_info(bookmarks)")
      .all()
      .map((c) => c.name),
  );
  if (!noteColumns.has("lesson_id"))
    db.exec(
      "ALTER TABLE bookmarks ADD COLUMN lesson_id TEXT REFERENCES lessons(id)",
    );
  installTeachingTables(db);
  installChapterTables(db);
  installExperienceTables(db);
  installPortableTables(db);
  return db;
}

function installPortableTables(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS auth_credentials(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,username TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS auth_invitations(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,username TEXT NOT NULL,expires REAL NOT NULL,used_at REAL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE UNIQUE INDEX IF NOT EXISTS invitation_username ON auth_invitations(username);
 CREATE TABLE IF NOT EXISTS operation_leases(key TEXT PRIMARY KEY,owner TEXT NOT NULL,expires REAL NOT NULL);`);
  const columns = new Set(
    db
      .prepare("PRAGMA table_info(chapter_jobs)")
      .all()
      .map((c) => c.name),
  );
  for (const [name, type] of [
    ["owner_id", "TEXT"],
    ["lease_until", "REAL"],
    ["available_at", "REAL NOT NULL DEFAULT 0"],
  ])
    if (!columns.has(name))
      db.exec(`ALTER TABLE chapter_jobs ADD COLUMN ${name} ${type}`);
}
