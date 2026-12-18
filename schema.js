// Database schema + migrations. Works with better-sqlite3 (app) and node:sqlite (tests).
export function migrate(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password_hash TEXT,
  email_verified INTEGER DEFAULT 0, google_id TEXT, tv INTEGER DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tokens(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL, hash TEXT NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS subscriptions(
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, plan TEXT NOT NULL DEFAULT 'free',
  status TEXT NOT NULL DEFAULT 'active', started_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS chats(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL,
  pinned INTEGER DEFAULT 0, mode TEXT NOT NULL DEFAULT 'general', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS messages(
  id TEXT PRIMARY KEY, chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE, user_id TEXT NOT NULL,
  role TEXT NOT NULL, content TEXT NOT NULL, ts INTEGER NOT NULL, error TEXT, stopped INTEGER DEFAULT 0,
  attachments TEXT, sources TEXT, provider TEXT, model TEXT);
CREATE TABLE IF NOT EXISTS files(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL,
  mime TEXT NOT NULL, size INTEGER NOT NULL, stored TEXT NOT NULL, text TEXT, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS app_settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS subscription_events(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, ts INTEGER NOT NULL, type TEXT NOT NULL, detail TEXT);
CREATE TABLE IF NOT EXISTS upgrade_requests(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL, decided_at INTEGER);
CREATE TABLE IF NOT EXISTS admin_log(
  id TEXT PRIMARY KEY, admin_id TEXT, ts INTEGER NOT NULL, action TEXT NOT NULL, target TEXT, detail TEXT);
`)
  // columns added after Part 2 (safe on existing databases)
  const cols = db.prepare('PRAGMA table_info(users)').all().map(c => c.name)
  const add = (n, def) => { if (!cols.includes(n)) db.exec(`ALTER TABLE users ADD COLUMN ${n} ${def}`) }
  add('role', "TEXT NOT NULL DEFAULT 'user'")
  add('status', "TEXT NOT NULL DEFAULT 'active'")
  add('last_active', 'INTEGER')
  db.exec(`
CREATE INDEX IF NOT EXISTS idx_chats_user ON chats(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_msgs_chat ON messages(chat_id);
CREATE INDEX IF NOT EXISTS idx_msgs_user_ts ON messages(user_id, ts);
CREATE INDEX IF NOT EXISTS idx_msgs_role_ts ON messages(role, ts);
CREATE INDEX IF NOT EXISTS idx_files_user_ts ON files(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_users_active ON users(last_active);
CREATE INDEX IF NOT EXISTS idx_tokens_exp ON tokens(expires_at);
`)
}
