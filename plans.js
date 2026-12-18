// Plans, limits and usage. Pure functions that take the db handle (easy to unit test).
import { randomUUID } from 'crypto'

const DEFAULTS = {
  freeDailyMessages: Number(process.env.FREE_DAILY_LIMIT || 50), premiumDailyMessages: 1000,
  freeDailyUploads: 5, premiumDailyUploads: 50, freeDailySearches: 5, premiumDailySearches: 100,
  freeContext: 16, premiumContext: 40, allowSignups: true,
}
export const SETTING_KEYS = Object.keys(DEFAULTS)

export function getAppSettings(db) {
  const o = { ...DEFAULTS }
  for (const r of db.prepare('SELECT key, value FROM app_settings').all()) {
    if (r.key in DEFAULTS) { try { o[r.key] = JSON.parse(r.value) } catch { /* keep default */ } }
  }
  return o
}
export function saveAppSettings(db, patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in DEFAULTS)) continue
    db.prepare('INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, JSON.stringify(v))
  }
  return getAppSettings(db)
}

export function limitsFor(db, plan) {
  const s = getAppSettings(db), p = plan === 'pro'
  return {
    dailyMessages: p ? s.premiumDailyMessages : s.freeDailyMessages, dailyUploads: p ? s.premiumDailyUploads : s.freeDailyUploads,
    dailySearches: p ? s.premiumDailySearches : s.freeDailySearches, context: p ? s.premiumContext : s.freeContext,
    premiumModels: p, maxFileMB: p ? 10 : 5,
  }
}
const dayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() }
export function usageFor(db, uid) {
  const t = dayStart(), n = (sql) => db.prepare(sql).get(uid, t).n
  return {
    today: n("SELECT COUNT(*) n FROM messages WHERE user_id=? AND role='user' AND ts>=?"),
    uploads: n('SELECT COUNT(*) n FROM files WHERE user_id=? AND created_at>=?'),
    searches: n("SELECT COUNT(*) n FROM messages WHERE user_id=? AND role='assistant' AND sources IS NOT NULL AND ts>=?"),
  }
}
export function subscriptionInfo(db, uid) {
  const sub = db.prepare('SELECT * FROM subscriptions WHERE user_id=?').get(uid) || { plan: 'free', status: 'active', started_at: Date.now() }
  return {
    plan: sub.plan, status: sub.status, since: sub.started_at, limits: limitsFor(db, sub.plan), usage: usageFor(db, uid),
    pendingRequest: !!db.prepare("SELECT 1 FROM upgrade_requests WHERE user_id=? AND status='pending'").get(uid),
    payments: { enabled: false },
  }
}
export function planCatalog(db) {
  return ['free', 'pro'].map(id => ({
    id, label: id === 'pro' ? 'Premium' : 'Free', limits: limitsFor(db, id),
    tagline: id === 'pro' ? 'Higher limits and advanced AI models.' : 'Everything you need to get started.',
  }))
}
export function logEvent(db, uid, type, detail) {
  db.prepare('INSERT INTO subscription_events(id,user_id,ts,type,detail) VALUES(?,?,?,?,?)').run(randomUUID(), uid, Date.now(), type, detail)
}
export function setPlan(db, uid, plan, detail) {
  db.prepare('INSERT INTO subscriptions(user_id,plan,status,started_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET plan=excluded.plan, status=\'active\', started_at=excluded.started_at').run(uid, plan, 'active', Date.now())
  logEvent(db, uid, 'plan', detail || `Plan changed to ${plan === 'pro' ? 'Premium' : 'Free'}`)
}
