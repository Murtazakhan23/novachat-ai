import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { db, id } from './db.js'
import { requireAuth } from './auth.js'
import { overview, listUsers } from './stats.js'
import { getAppSettings, saveAppSettings, setPlan, logEvent } from './plans.js'

export const adminRouter = Router()
const log = (adminId, action, target, detail) => db.prepare('INSERT INTO admin_log(id,admin_id,ts,action,target,detail) VALUES(?,?,?,?,?,?)').run(id(), adminId, Date.now(), action, target || null, detail || null)

// Every admin route requires: valid session + admin role + verified email. Checked on the server on every request.
adminRouter.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false, validate: false, message: { error: 'Too many admin requests.' } }))
adminRouter.use(requireAuth, (req, res, next) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' })
  if (!req.user.email_verified) return res.status(403).json({ error: 'Verify your email address to use admin tools.' })
  next()
})

adminRouter.get('/overview', (req, res) => res.json(overview(db)))
adminRouter.get('/users', (req, res) => res.json(listUsers(db, { q: String(req.query.q || '').slice(0, 100), page: req.query.page })))

adminRouter.patch('/users/:id', (req, res) => {
  const p = z.object({ status: z.enum(['active', 'suspended']), plan: z.enum(['free', 'pro']), role: z.enum(['user', 'admin']) }).partial().strict().safeParse(req.body)
  if (!p.success) return res.status(400).json({ error: p.error.issues[0].message })
  const t = db.prepare('SELECT * FROM users WHERE id=?').get(String(req.params.id))
  if (!t) return res.status(404).json({ error: 'User not found.' })
  const d = p.data, self = t.id === req.user.id
  if (self && (d.status || d.role)) return res.status(400).json({ error: 'You cannot change your own status or role.' })
  if (d.role === 'user' && t.role === 'admin' && db.prepare("SELECT COUNT(*) n FROM users WHERE role='admin'").get().n <= 1) return res.status(400).json({ error: 'There must be at least one admin.' })
  if (d.status) {
    // suspending also signs the user out everywhere (token version bump)
    db.prepare('UPDATE users SET status=?, tv=tv+1 WHERE id=?').run(d.status, t.id)
    log(req.user.id, d.status === 'suspended' ? 'suspend_user' : 'activate_user', t.email)
  }
  if (d.role) { db.prepare('UPDATE users SET role=? WHERE id=?').run(d.role, t.id); log(req.user.id, 'set_role', t.email, d.role) }
  if (d.plan) { setPlan(db, t.id, d.plan, `Plan set to ${d.plan === 'pro' ? 'Premium' : 'Free'} by an administrator`); log(req.user.id, 'set_plan', t.email, d.plan) }
  res.json({ ok: true })
})

adminRouter.get('/requests', (req, res) => res.json({ requests: db.prepare("SELECT r.id, r.created_at createdAt, u.id userId, u.name, u.email FROM upgrade_requests r JOIN users u ON u.id=r.user_id WHERE r.status='pending' ORDER BY r.created_at").all() }))
adminRouter.patch('/requests/:id', (req, res) => {
  const p = z.object({ action: z.enum(['approve', 'decline']) }).strict().safeParse(req.body)
  if (!p.success) return res.status(400).json({ error: 'Invalid action.' })
  const r = db.prepare("SELECT * FROM upgrade_requests WHERE id=? AND status='pending'").get(String(req.params.id))
  if (!r) return res.status(404).json({ error: 'Request not found.' })
  const ok = p.data.action === 'approve'
  db.prepare('UPDATE upgrade_requests SET status=?, decided_at=? WHERE id=?').run(ok ? 'approved' : 'declined', Date.now(), r.id)
  if (ok) setPlan(db, r.user_id, 'pro', 'Upgrade request approved: Premium activated')
  else logEvent(db, r.user_id, 'request', 'Upgrade request declined')
  log(req.user.id, ok ? 'approve_upgrade' : 'decline_upgrade', r.user_id)
  res.json({ ok: true })
})

const int = z.number().int().min(0).max(1000000)
const settingsSchema = z.object({
  freeDailyMessages: int, premiumDailyMessages: int, freeDailyUploads: int, premiumDailyUploads: int, freeDailySearches: int, premiumDailySearches: int,
  freeContext: z.number().int().min(2).max(100), premiumContext: z.number().int().min(2).max(100), allowSignups: z.boolean(),
}).partial().strict()
adminRouter.get('/settings', (req, res) => res.json({ settings: getAppSettings(db) }))
adminRouter.put('/settings', (req, res) => {
  const p = settingsSchema.safeParse(req.body)
  if (!p.success) return res.status(400).json({ error: p.error.issues[0].message })
  const s = saveAppSettings(db, p.data)
  log(req.user.id, 'update_settings', null, Object.keys(p.data).join(', '))
  res.json({ settings: s })
})
adminRouter.get('/log', (req, res) => res.json({ log: db.prepare('SELECT l.id, l.ts, l.action, l.target, l.detail, u.email admin FROM admin_log l LEFT JOIN users u ON u.id=l.admin_id ORDER BY l.ts DESC LIMIT 100').all() }))
