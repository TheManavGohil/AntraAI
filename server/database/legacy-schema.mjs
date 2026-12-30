// Frozen SQLite compatibility schema for local development and import.
export function installTeachingTables(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS teaching_preferences(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,pace TEXT NOT NULL DEFAULT 'normal',interests TEXT NOT NULL DEFAULT '',reduced_motion INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS teaching_progress(lesson_id TEXT PRIMARY KEY REFERENCES lessons(id) ON DELETE CASCADE,turn_id TEXT NOT NULL REFERENCES turns(id),scene_id TEXT NOT NULL,review_scene_id TEXT,elapsed REAL NOT NULL DEFAULT 0,revision INTEGER NOT NULL DEFAULT 1,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS scene_attempts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,turn_id TEXT NOT NULL REFERENCES turns(id),scene_id TEXT NOT NULL,choice INTEGER NOT NULL,correct INTEGER NOT NULL,result TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS scene_attempt_lookup ON scene_attempts(user_id,turn_id,scene_id);`);
}

export function installChapterTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS chapter_packages(id TEXT PRIMARY KEY,book_id TEXT NOT NULL,chapter_index INTEGER NOT NULL,source_revision TEXT NOT NULL,language TEXT NOT NULL,tutor TEXT NOT NULL,title TEXT NOT NULL,status TEXT NOT NULL,outline TEXT,error TEXT,reviewer TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS chapter_topics(id TEXT PRIMARY KEY,package_id TEXT NOT NULL REFERENCES chapter_packages(id),position INTEGER NOT NULL,title TEXT NOT NULL,plan TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',board TEXT,error TEXT,media TEXT,UNIQUE(package_id,position));
    CREATE TABLE IF NOT EXISTS chapter_jobs(id TEXT PRIMARY KEY,package_id TEXT NOT NULL REFERENCES chapter_packages(id),topic_id TEXT REFERENCES chapter_topics(id),kind TEXT NOT NULL,status TEXT NOT NULL,error TEXT,attempts INTEGER NOT NULL DEFAULT 0,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS chapter_sessions(lesson_id TEXT PRIMARY KEY REFERENCES lessons(id) ON DELETE CASCADE,package_id TEXT NOT NULL REFERENCES chapter_packages(id),topic_id TEXT REFERENCES chapter_topics(id));
    CREATE TABLE IF NOT EXISTS chapter_turns(lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,topic_id TEXT NOT NULL REFERENCES chapter_topics(id),turn_id TEXT NOT NULL REFERENCES turns(id),PRIMARY KEY(lesson_id,topic_id));
    CREATE TABLE IF NOT EXISTS chapter_doubts(lesson_id TEXT PRIMARY KEY REFERENCES lessons(id) ON DELETE CASCADE,origin TEXT NOT NULL,turn_id TEXT REFERENCES turns(id),updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS chapter_topic_progress(lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,topic_id TEXT NOT NULL REFERENCES chapter_topics(id),scene_id TEXT NOT NULL,review_scene_id TEXT,elapsed REAL NOT NULL DEFAULT 0,parameters TEXT,PRIMARY KEY(lesson_id,topic_id));
    CREATE TABLE IF NOT EXISTS recording_progress(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,package_id TEXT NOT NULL REFERENCES chapter_packages(id),topic_id TEXT NOT NULL REFERENCES chapter_topics(id),seconds REAL NOT NULL DEFAULT 0,intervals TEXT NOT NULL DEFAULT '[]',revision INTEGER NOT NULL DEFAULT 0,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,package_id));
  `);
  if (
    !db
      .prepare("PRAGMA table_info(chapter_jobs)")
      .all()
      .some((c) => c.name === "owner_pid")
  )
    db.exec("ALTER TABLE chapter_jobs ADD COLUMN owner_pid INTEGER");
  if (
    !db
      .prepare("PRAGMA table_info(chapter_sessions)")
      .all()
      .some((c) => c.name === "resume_pages")
  )
    db.exec("ALTER TABLE chapter_sessions ADD COLUMN resume_pages TEXT");
}

export function installExperienceTables(db) {
  const existed = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='experience_state'",
    )
    .get();
  db.exec(`CREATE TABLE IF NOT EXISTS experience_state(
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    locale TEXT NOT NULL DEFAULT 'en', setup_status TEXT NOT NULL DEFAULT 'not_started',
    setup_step INTEGER NOT NULL DEFAULT 0, preferred_book TEXT,
    subject_languages TEXT NOT NULL DEFAULT '{}', revision INTEGER NOT NULL DEFAULT 0,
    legacy INTEGER NOT NULL DEFAULT 0, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS experience_tours(
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tour_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL, step INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id,tour_id,version));
    CREATE TABLE IF NOT EXISTS lesson_variants(lesson_id TEXT PRIMARY KEY REFERENCES lessons(id) ON DELETE CASCADE,
    previous_id TEXT NOT NULL REFERENCES lessons(id), root_id TEXT NOT NULL REFERENCES lessons(id));`);
  // Only accounts that predate this migration skip first-time setup.
  if (!existed)
    db.prepare(
      "INSERT OR IGNORE INTO experience_state(user_id,setup_status,legacy) SELECT id,'completed',1 FROM users",
    ).run();
}
