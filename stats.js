// Read-only statistics for the admin dashboard (aggregate numbers only, never message content).
const DAY = 864e5
const esc = (s) => '%' + s.replace(/[\\%_]/g, c => '\\' + c) + '%'

export function overview(db, now = Date.now()) {
  const n = (sql, ...a) => db.prepare(sql).get(...a).n
  const week = now - 7 * DAY, day = now - DAY
  const since = new Date(now - 13 * DAY); since.setUTCHours(0, 0, 0, 0)
  const perDay = Object.fromEntries(db.prepare("SELECT strftime('%Y-%m-%d', ts/1000, 'unixepoch') d, COUNT(*) n FROM messages WHERE role='user' AND ts>=? GROUP BY d").all(since.getTime()).map(r => [r.d, r.n]))
  const series = Array.from({ length: 14 }, (_, i) => { const d = new Date(since.getTime() + i * DAY).toISOString().slice(0, 10); return { d, n: perDay[d] || 0 } })
  return {
    users: { total: n('SELECT COUNT(*) n FROM users'), active7d: n('SELECT COUNT(*) n FROM users WHERE last_active>=?', week), activeToday: n('SELECT COUNT(*) n FROM users WHERE last_active>=?', day), new7d: n('SELECT COUNT(*) n FROM users WHERE created_at>=?', week), suspended: n("SELECT COUNT(*) n FROM users WHERE status='suspended'"), admins: n("SELECT COUNT(*) n FROM users WHERE role='admin'") },
    chats: n('SELECT COUNT(*) n FROM chats'),
    messages: { total: n("SELECT COUNT(*) n FROM messages WHERE role='user'"), today: n("SELECT COUNT(*) n FROM messages WHERE role='user' AND ts>=?", day), aiReplies: n("SELECT COUNT(*) n FROM messages WHERE role='assistant' AND error IS NULL"), errors7d: n("SELECT COUNT(*) n FROM messages WHERE role='assistant' AND error IS NOT NULL AND ts>=?", week) },
    uploads: n('SELECT COUNT(*) n FROM files'),
    plans: Object.fromEntries(db.prepare('SELECT plan, COUNT(*) n FROM subscriptions GROUP BY plan').all().map(r => [r.plan, r.n])),
    pendingRequests: n("SELECT COUNT(*) n FROM upgrade_requests WHERE status='pending'"),
    series,
    byModel: db.prepare("SELECT provider, model, COUNT(*) n FROM messages WHERE role='assistant' AND provider IS NOT NULL GROUP BY provider, model ORDER BY n DESC LIMIT 8").all(),
    topUsers: db.prepare("SELECT u.id, u.name, u.email, COUNT(*) n FROM messages m JOIN users u ON u.id=m.user_id WHERE m.role='user' AND m.ts>=? GROUP BY u.id ORDER BY n DESC LIMIT 5").all(week),
  }
}

export function listUsers(db, { q = '', page = 1, pageSize = 20 } = {}) {
  const like = q ? esc(q) : '%', p = Math.max(1, Number(page) || 1)
  const where = "(u.email LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\')"
  const total = db.prepare(`SELECT COUNT(*) n FROM users u WHERE ${where}`).get(like, like).n
  const users = db.prepare(`SELECT u.id, u.email, u.name, u.role, u.status, u.email_verified emailVerified, u.created_at createdAt, u.last_active lastActive,
      COALESCE(s.plan,'free') plan,
      (SELECT COUNT(*) FROM chats c WHERE c.user_id=u.id) chats,
      (SELECT COUNT(*) FROM messages m WHERE m.user_id=u.id AND m.role='user') messages
    FROM users u LEFT JOIN subscriptions s ON s.user_id=u.id WHERE ${where} ORDER BY u.created_at DESC LIMIT ? OFFSET ?`).all(like, like, pageSize, (p - 1) * pageSize)
  return { users: users.map(u => ({ ...u, emailVerified: !!u.emailVerified })), total, page: p, pages: Math.max(1, Math.ceil(total / pageSize)) }
}
