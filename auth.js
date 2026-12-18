import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import crypto from 'crypto'
import { z } from 'zod'
import rateLimit from 'express-rate-limit'
import { OAuth2Client } from 'google-auth-library'
import { db, SECRET, id } from './db.js'
import { sendMail } from './mail.js'
import { getAppSettings, logEvent } from './plans.js'

export const router = Router()
const COOKIE = 'nova_session'
const APP = () => process.env.APP_URL || 'http://localhost:5173'
export const adminEmails = () => (process.env.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex')
const DUMMY = bcrypt.hashSync('not-a-real-password', 12)
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Please try again in a few minutes.' } })

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, validate: false, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}|${String(req.body?.email || '').toLowerCase().slice(0, 120)}`, message: { error: 'Too many login attempts for this account. Try again in 15 minutes.' } })
const password = z.string().min(8, 'Password must be at least 8 characters.').max(100)
  .regex(/[A-Za-z]/, 'Password needs at least one letter.').regex(/\d/, 'Password needs at least one number.')
const email = z.string().trim().toLowerCase().email('Enter a valid email address.').max(120)
const name = z.string().trim().min(1, 'Name is required.').max(60)
const fail = (res, p) => res.status(400).json({ error: p.error.issues[0].message })

export function publicUser(u) {
  const plan = db.prepare('SELECT plan FROM subscriptions WHERE user_id=?').get(u.id)?.plan || 'free'
  const chatCount = db.prepare('SELECT COUNT(*) n FROM chats WHERE user_id=?').get(u.id).n
  const messageCount = db.prepare('SELECT COUNT(*) n FROM messages WHERE user_id=?').get(u.id).n
  return { id: u.id, email: u.email, name: u.name, emailVerified: !!u.email_verified, hasPassword: !!u.password_hash, role: u.role || 'user', plan, chatCount, messageCount }
}
function startSession(res, u) {
  const t = jwt.sign({ sub: u.id, tv: u.tv }, SECRET, { expiresIn: '7d' })
  res.cookie(COOKIE, t, { httpOnly: true, sameSite: 'lax', secure: (process.env.APP_URL || '').startsWith('https://'), maxAge: 7 * 864e5 })
}
function readUser(req) {
  try {
    const p = jwt.verify(req.cookies?.[COOKIE] || '', SECRET)
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(p.sub)
    return u && u.tv === p.tv ? u : null
  } catch { return null }
}
export function requireAuth(req, res, next) {
  const u = readUser(req)
  if (!u) return res.status(401).json({ error: 'Please log in to continue.' })
  if (u.status === 'suspended') { res.clearCookie(COOKIE); return res.status(403).json({ error: 'This account has been suspended.' }) }
  if (!u.last_active || Date.now() - u.last_active > 300000) db.prepare('UPDATE users SET last_active=? WHERE id=?').run(Date.now(), u.id)
  req.user = u; next()
}
function makeToken(userId, type, ttlMs) {
  const raw = crypto.randomBytes(32).toString('hex')
  db.prepare('DELETE FROM tokens WHERE user_id=? AND type=?').run(userId, type)
  db.prepare('INSERT INTO tokens(id,user_id,type,hash,expires_at) VALUES(?,?,?,?,?)').run(id(), userId, type, sha(raw), Date.now() + ttlMs)
  return raw
}
function useToken(raw, type) {
  const r = db.prepare('SELECT * FROM tokens WHERE hash=? AND type=? AND expires_at>?').get(sha(String(raw)), type, Date.now())
  if (!r) return null
  db.prepare('DELETE FROM tokens WHERE id=?').run(r.id)
  return r.user_id
}
async function sendVerification(u) {
  const t = makeToken(u.id, 'verify', 24 * 36e5)
  await sendMail(u.email, 'Verify your NovaChat AI email', `Hi ${u.name},\n\nConfirm your email: ${APP()}/?verify=${t}\n\nThis link expires in 24 hours.`)
}
function createUser({ email, name, hash, google }) {
  const uid = id(), now = Date.now()
  db.prepare('INSERT INTO users(id,email,name,password_hash,email_verified,google_id,created_at) VALUES(?,?,?,?,?,?,?)').run(uid, email, name, hash || null, google ? 1 : 0, google || null, now)
  db.prepare('INSERT INTO settings(user_id,data) VALUES(?,?)').run(uid, '{}')
  db.prepare('INSERT INTO subscriptions(user_id,plan,status,started_at) VALUES(?,?,?,?)').run(uid, 'free', 'active', now)
  logEvent(db, uid, 'plan', 'Account created on the Free plan')
  if (adminEmails().includes(email)) db.prepare("UPDATE users SET role='admin' WHERE id=?").run(uid)
  return db.prepare('SELECT * FROM users WHERE id=?').get(uid)
}

router.post('/auth/signup', limiter, async (req, res, next) => {
  try {
    const p = z.object({ name, email, password }).strict().safeParse(req.body)
    if (!p.success) return fail(res, p)
    if (!getAppSettings(db).allowSignups) return res.status(403).json({ error: 'New sign-ups are currently closed.' })
    if (db.prepare('SELECT 1 FROM users WHERE email=?').get(p.data.email)) return res.status(409).json({ error: 'An account with this email already exists.' })
    const u = createUser({ ...p.data, hash: await bcrypt.hash(p.data.password, 12) })
    sendVerification(u).catch(e => console.error('verification mail failed:', e.message))
    startSession(res, u); res.json({ user: publicUser(u) })
  } catch (e) { next(e) }
})
router.post('/auth/login', limiter, loginLimiter, async (req, res, next) => {
  try {
    const p = z.object({ email, password: z.string().min(1).max(100) }).strict().safeParse(req.body)
    if (!p.success) return fail(res, p)
    const u = db.prepare('SELECT * FROM users WHERE email=?').get(p.data.email)
    const ok = await bcrypt.compare(p.data.password, u?.password_hash || DUMMY)
    if (!u || !u.password_hash || !ok) return res.status(401).json({ error: u && !u.password_hash ? 'This account uses Google login. Use "Continue with Google" or reset your password.' : 'Incorrect email or password.' })
    if (u.status === 'suspended') return res.status(403).json({ error: 'This account has been suspended. Contact the administrator.' })
    db.prepare('UPDATE users SET last_active=? WHERE id=?').run(Date.now(), u.id)
    startSession(res, u); res.json({ user: publicUser(u) })
  } catch (e) { next(e) }
})
router.post('/auth/logout', (req, res) => { res.clearCookie(COOKIE); res.json({ ok: true }) })
router.get('/auth/me', (req, res) => {
  const u = readUser(req)
  if (u?.status === 'suspended') { res.clearCookie(COOKIE); return res.json({ user: null }) }
  res.json({ user: u ? publicUser(u) : null })
})

router.post('/auth/verify-email', limiter, (req, res) => {
  const uid = useToken(req.body?.token, 'verify')
  if (!uid) return res.status(400).json({ error: 'This verification link is invalid or has expired.' })
  db.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(uid); res.json({ ok: true })
})
router.post('/auth/resend-verification', requireAuth, limiter, async (req, res, next) => {
  try {
    if (req.user.email_verified) return res.json({ ok: true })
    await sendVerification(req.user); res.json({ ok: true })
  } catch (e) { next(e) }
})
router.post('/auth/forgot-password', limiter, async (req, res) => {
  const p = z.object({ email }).safeParse(req.body)
  if (!p.success) return fail(res, p)
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(p.data.email)
  if (u) {
    const t = makeToken(u.id, 'reset', 36e5)
    sendMail(u.email, 'Reset your NovaChat AI password', `Reset your password: ${APP()}/?reset=${t}\n\nThis link expires in 1 hour. If you did not ask for it, ignore this email.`).catch(e => console.error('reset mail failed:', e.message))
  }
  res.json({ ok: true }) // same answer whether or not the account exists
})
router.post('/auth/reset-password', limiter, async (req, res, next) => {
  try {
    const p = z.object({ token: z.string().min(10).max(100), password }).safeParse(req.body)
    if (!p.success) return fail(res, p)
    const uid = useToken(p.data.token, 'reset')
    if (!uid) return res.status(400).json({ error: 'This reset link is invalid or has expired.' })
    db.prepare('UPDATE users SET password_hash=?, tv=tv+1, email_verified=1 WHERE id=?').run(await bcrypt.hash(p.data.password, 12), uid)
    res.json({ ok: true })
  } catch (e) { next(e) }
})
router.post('/auth/google', limiter, async (req, res, next) => {
  try {
    const cid = process.env.GOOGLE_CLIENT_ID
    if (!cid) return res.status(400).json({ error: 'Google login is not configured on the server.' })
    const cred = z.string().min(20).max(4000).safeParse(req.body?.credential)
    if (!cred.success) return res.status(400).json({ error: 'Invalid Google credential.' })
    const t = await new OAuth2Client(cid).verifyIdToken({ idToken: cred.data, audience: cid })
    const g = t.getPayload()
    if (!g?.email || !g.email_verified) return res.status(400).json({ error: 'Your Google email is not verified.' })
    const mail = g.email.toLowerCase()
    let u = db.prepare('SELECT * FROM users WHERE email=?').get(mail)
    if (u) db.prepare('UPDATE users SET google_id=?, email_verified=1 WHERE id=?').run(g.sub, u.id)
    else u = createUser({ email: mail, name: (g.name || mail.split('@')[0]).slice(0, 60), google: g.sub })
    startSession(res, db.prepare('SELECT * FROM users WHERE id=?').get(u.id))
    res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(u.id)) })
  } catch (e) { e.status = 401; e.message = 'Google login failed.'; next(e) }
})

router.patch('/profile', requireAuth, limiter, async (req, res, next) => {
  try {
    const p = z.object({ name: name.optional(), email: email.optional(), currentPassword: z.string().max(100).optional(), newPassword: password.optional() }).strict().safeParse(req.body)
    if (!p.success) return fail(res, p)
    const u = req.user, d = p.data
    if (d.name) db.prepare('UPDATE users SET name=? WHERE id=?').run(d.name, u.id)
    if (d.newPassword) {
      if (u.password_hash && !(await bcrypt.compare(d.currentPassword || '', u.password_hash))) return res.status(400).json({ error: 'Current password is incorrect.' })
      db.prepare('UPDATE users SET password_hash=?, tv=tv+1 WHERE id=?').run(await bcrypt.hash(d.newPassword, 12), u.id)
    }
    if (d.email && d.email !== u.email) {
      if (db.prepare('SELECT 1 FROM users WHERE email=? AND id!=?').get(d.email, u.id)) return res.status(409).json({ error: 'That email is already in use.' })
      db.prepare('UPDATE users SET email=?, email_verified=0 WHERE id=?').run(d.email, u.id)
      sendVerification({ ...u, email: d.email }).catch(() => {})
    }
    const fresh = db.prepare('SELECT * FROM users WHERE id=?').get(u.id)
    if (d.newPassword) startSession(res, fresh) // keep this device logged in, sign out the others
    res.json({ user: publicUser(fresh) })
  } catch (e) { next(e) }
})
