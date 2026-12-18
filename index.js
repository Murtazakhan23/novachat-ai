import 'dotenv/config'
import express from 'express'
import helmet from 'helmet'
import compression from 'compression'
import cookieParser from 'cookie-parser'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import fs from 'fs'
import path from 'path'
import { db, id } from './db.js'
import { router as authRouter, requireAuth, adminEmails } from './auth.js'
import { adminRouter } from './admin.js'
import { subscriptionInfo, planCatalog, logEvent } from './plans.js'
import { PROVIDERS, MODE_IDS, catalog, systemPrompt, streamModel, isPremiumModel } from './ai.js'
import { webSearch } from './search.js'
import { upload, storeUpload, filePath, cleanName } from './files.js'

const app = express()
const PROD = process.env.NODE_ENV === 'production'
app.disable('x-powered-by')
app.set('trust proxy', Number(process.env.TRUST_PROXY || 0)) // set TRUST_PROXY=1 behind nginx / a hosting proxy so rate limits see real IPs
const HTTPS = (process.env.APP_URL || '').startsWith('https://')
app.use(compression({ filter: (req, res) => (req.path === '/api/chat/stream' ? false : compression.filter(req, res)) })) // never buffer the SSE stream
app.use(helmet({
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, // needed for the Google login popup
  hsts: HTTPS,
  contentSecurityPolicy: { directives: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'", 'https://accounts.google.com'], styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://accounts.google.com'],
    fontSrc: ["'self'", 'https://fonts.gstatic.com'], imgSrc: ["'self'", 'data:', 'blob:'], connectSrc: ["'self'", 'https://accounts.google.com'],
    frameSrc: ['https://accounts.google.com'], objectSrc: ["'none'"], workerSrc: ["'self'"], manifestSrc: ["'self'"], upgradeInsecureRequests: HTTPS ? [] : null,
  } },
}))
app.use((req, res, next) => { res.set('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()'); next() })
app.use(express.json({ limit: '5mb' }))
app.use(cookieParser())
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 1500, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Slow down a little.' } }))
// CSRF defence: cookies are SameSite=Lax and every state-changing request must carry this header (browsers will not add it cross-site).
app.use('/api', (req, res, next) => (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.get('X-Requested-With') === 'nova') ? next() : res.status(403).json({ error: 'Blocked request.' }))

const chatLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, keyGenerator: (req) => req.user?.id || req.ip, validate: false, message: { error: 'You are sending messages too fast. Wait a moment.' } })
const uploadLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 60, keyGenerator: (req) => req.user?.id || req.ip, validate: false, message: { error: 'Upload limit reached. Try again later.' } })
const err400 = (res, p) => res.status(400).json({ error: p.error.issues[0].message })
const shape = (m) => ({
  id: m.id, role: m.role, content: m.content, ts: m.ts, error: m.error || undefined, stopped: m.stopped ? true : undefined,
  attachments: m.attachments ? JSON.parse(m.attachments) : undefined, sources: m.sources ? JSON.parse(m.sources) : undefined, model: m.model || undefined,
})
const chatMeta = (c) => ({ id: c.id, title: c.title, pinned: !!c.pinned, mode: c.mode, updatedAt: c.updated_at, createdAt: c.created_at })
const ownChat = (cid, uid) => db.prepare('SELECT * FROM chats WHERE id=? AND user_id=?').get(String(cid), uid)

app.get('/api/health', (req, res) => res.json({ ok: true }))
app.get('/api/config', (req, res) => res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || null, requireVerified: process.env.REQUIRE_VERIFIED === 'true' }))
app.use('/api', authRouter)
app.use('/api/admin', adminRouter)

// ---------- models, settings, subscription ----------
app.get('/api/models', requireAuth, (req, res) => res.json({ providers: catalog() }))

const settingsSchema = z.object({
  theme: z.enum(['dark', 'light']), language: z.string().max(30), defaultMode: z.enum(MODE_IDS), provider: z.enum(['openai', 'gemini', 'anthropic']),
  model: z.string().max(80), sendOnEnter: z.boolean(), showTimestamps: z.boolean(), fontSize: z.enum(['sm', 'md', 'lg']), saveHistory: z.boolean(),
  webSearch: z.boolean(), autoSpeak: z.boolean(), voiceURI: z.string().max(200), speechRate: z.number().min(0.5).max(2),
}).partial().strict()
const getSettings = (uid) => JSON.parse(db.prepare('SELECT data FROM settings WHERE user_id=?').get(uid)?.data || '{}')
app.get('/api/settings', requireAuth, (req, res) => res.json({ settings: getSettings(req.user.id) }))
app.put('/api/settings', requireAuth, (req, res) => {
  const p = settingsSchema.safeParse(req.body)
  if (!p.success) return err400(res, p)
  const merged = { ...getSettings(req.user.id), ...p.data }
  db.prepare('INSERT INTO settings(user_id,data) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data').run(req.user.id, JSON.stringify(merged))
  res.json({ settings: merged })
})

const usage = (uid) => subscriptionInfo(db, uid)
app.get('/api/subscription', requireAuth, (req, res) => res.json({ ...usage(req.user.id), plans: planCatalog(db) }))
// Payments are NOT integrated. Users can request Premium; an admin approves it in the dashboard.
app.post('/api/subscription/request', requireAuth, (req, res) => {
  const u = req.user
  if (usage(u.id).plan === 'pro') return res.status(400).json({ error: 'You already have Premium.' })
  if (db.prepare("SELECT 1 FROM upgrade_requests WHERE user_id=? AND status='pending'").get(u.id)) return res.status(409).json({ error: 'You already have a pending request.' })
  db.prepare('INSERT INTO upgrade_requests(id,user_id,status,created_at) VALUES(?,?,?,?)').run(id(), u.id, 'pending', Date.now())
  logEvent(db, u.id, 'request', 'Premium upgrade requested')
  res.json({ ok: true })
})
app.get('/api/billing', requireAuth, (req, res) => res.json({
  payments: false,
  events: db.prepare('SELECT id, ts, type, detail FROM subscription_events WHERE user_id=? ORDER BY ts DESC LIMIT 100').all(req.user.id),
}))

// ---------- chats ----------
const like = (s) => '%' + s.replace(/[\\%_]/g, c => '\\' + c) + '%'
app.get('/api/chats', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100), uid = req.user.id
  const rows = q
    ? db.prepare("SELECT * FROM chats WHERE user_id=? AND (title LIKE ? ESCAPE '\\' OR id IN (SELECT chat_id FROM messages WHERE user_id=? AND content LIKE ? ESCAPE '\\')) ORDER BY updated_at DESC LIMIT 200").all(uid, like(q), uid, like(q))
    : db.prepare('SELECT * FROM chats WHERE user_id=? ORDER BY updated_at DESC LIMIT 500').all(uid)
  res.json({ chats: rows.map(chatMeta) })
})
app.get('/api/chats/export', requireAuth, (req, res) => {
  const chats = db.prepare('SELECT * FROM chats WHERE user_id=? ORDER BY updated_at DESC').all(req.user.id)
  res.json(chats.map(c => ({ ...chatMeta(c), messages: db.prepare('SELECT * FROM messages WHERE chat_id=? ORDER BY rowid').all(c.id).map(shape) })))
})
const importSchema = z.object({ chats: z.array(z.object({
  title: z.string().max(120), pinned: z.boolean().optional(), mode: z.enum(MODE_IDS).catch('general'), createdAt: z.number().optional(), updatedAt: z.number().optional(),
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(100000), ts: z.number().optional() })).max(1000),
})).max(200) })
app.post('/api/chats/import', requireAuth, (req, res) => {
  const p = importSchema.safeParse(req.body)
  if (!p.success) return err400(res, p)
  const tx = db.transaction(() => p.data.chats.forEach(c => {
    const cid = id(), now = Date.now()
    db.prepare('INSERT INTO chats(id,user_id,title,pinned,mode,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(cid, req.user.id, c.title || 'Imported chat', c.pinned ? 1 : 0, c.mode, c.createdAt || now, c.updatedAt || now)
    c.messages.forEach(m => db.prepare('INSERT INTO messages(id,chat_id,user_id,role,content,ts) VALUES(?,?,?,?,?,?)').run(id(), cid, req.user.id, m.role, m.content, m.ts || now))
  }))
  tx(); res.json({ imported: p.data.chats.length })
})
app.get('/api/chats/:id', requireAuth, (req, res) => {
  const c = ownChat(req.params.id, req.user.id)
  if (!c) return res.status(404).json({ error: 'Chat not found.' })
  res.json({ chat: chatMeta(c), messages: db.prepare('SELECT * FROM messages WHERE chat_id=? ORDER BY rowid').all(c.id).map(shape) })
})
app.patch('/api/chats/:id', requireAuth, (req, res) => {
  const p = z.object({ title: z.string().trim().min(1).max(120), pinned: z.boolean(), mode: z.enum(MODE_IDS) }).partial().strict().safeParse(req.body)
  if (!p.success) return err400(res, p)
  const c = ownChat(req.params.id, req.user.id)
  if (!c) return res.status(404).json({ error: 'Chat not found.' })
  const d = p.data
  db.prepare('UPDATE chats SET title=?, pinned=?, mode=? WHERE id=?').run(d.title ?? c.title, d.pinned === undefined ? c.pinned : d.pinned ? 1 : 0, d.mode ?? c.mode, c.id)
  res.json({ chat: chatMeta(ownChat(c.id, req.user.id)) })
})
app.delete('/api/chats/:id', requireAuth, (req, res) => {
  const r = db.prepare('DELETE FROM chats WHERE id=? AND user_id=?').run(String(req.params.id), req.user.id)
  r.changes ? res.json({ ok: true }) : res.status(404).json({ error: 'Chat not found.' })
})
app.delete('/api/chats', requireAuth, (req, res) => { db.prepare('DELETE FROM chats WHERE user_id=?').run(req.user.id); res.json({ ok: true }) })

// ---------- files ----------
app.post('/api/files', requireAuth, uploadLimiter, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file received.' })
    const us = usage(req.user.id)
    if (us.limits.dailyUploads && us.usage.uploads >= us.limits.dailyUploads) return res.status(429).json({ error: `Daily upload limit of ${us.limits.dailyUploads} files reached on the ${us.plan === 'pro' ? 'Premium' : 'Free'} plan.`, code: 'upgrade' })
    if (req.file.size > us.limits.maxFileMB * 1024 * 1024) return res.status(413).json({ error: `Files are limited to ${us.limits.maxFileMB} MB on your plan.`, code: 'upgrade' })
    const { stored, text } = await storeUpload(req.file)
    const f = { id: id(), name: cleanName(req.file.originalname), mime: req.file.mimetype, size: req.file.size }
    db.prepare('INSERT INTO files(id,user_id,name,mime,size,stored,text,created_at) VALUES(?,?,?,?,?,?,?,?)').run(f.id, req.user.id, f.name, f.mime, f.size, stored, text, Date.now())
    res.json({ file: f })
  } catch (e) { next(e) }
})
const ownFile = (fid, uid) => db.prepare('SELECT * FROM files WHERE id=? AND user_id=?').get(String(fid), uid)
app.get('/api/files/:id', requireAuth, (req, res) => {
  const f = ownFile(req.params.id, req.user.id)
  if (!f || !fs.existsSync(filePath(f.stored))) return res.status(404).json({ error: 'File not found.' })
  res.set({ 'Content-Type': f.mime, 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `${f.mime.startsWith('image/') ? 'inline' : 'attachment'}; filename="${encodeURIComponent(f.name)}"`, 'Cache-Control': 'private, max-age=3600' })
  fs.createReadStream(filePath(f.stored)).pipe(res)
})
app.get('/api/files/:id/text', requireAuth, (req, res) => {
  const f = ownFile(req.params.id, req.user.id)
  if (!f) return res.status(404).json({ error: 'File not found.' })
  res.json({ name: f.name, text: (f.text || '').slice(0, 6000), truncated: (f.text || '').length > 6000 })
})
app.delete('/api/files/:id', requireAuth, (req, res) => {
  const f = ownFile(req.params.id, req.user.id)
  if (!f) return res.status(404).json({ error: 'File not found.' })
  db.prepare('DELETE FROM files WHERE id=?').run(f.id)
  fs.rm(filePath(f.stored), () => {})
  res.json({ ok: true })
})

// ---------- AI chat (streaming) ----------
const chatSchema = z.object({
  chatId: z.string().max(60).optional(), mode: z.enum(MODE_IDS), provider: z.enum(['openai', 'gemini', 'anthropic']), model: z.string().max(80),
  text: z.string().max(20000).optional(), attachmentIds: z.array(z.string().max(60)).max(5).optional(), webSearch: z.boolean().optional(),
  regenerate: z.boolean().optional(), editMessageId: z.string().max(60).optional(),
}).strict()

function loadAttachments(list, uid) {
  const out = { docs: [], images: [] }
  for (const a of list) {
    const f = ownFile(a.id, uid)
    if (!f) continue
    if (f.mime.startsWith('image/')) { try { out.images.push({ mime: f.mime, b64: fs.readFileSync(filePath(f.stored)).toString('base64') }) } catch { /* file missing */ } }
    else out.docs.push({ name: f.name, text: f.text || '' })
  }
  return out
}
function buildContext(chatId, uid, n = 30) {
  const rows = db.prepare("SELECT role,content,attachments FROM messages WHERE chat_id=? AND error IS NULL AND content!='' ORDER BY rowid DESC LIMIT " + Math.max(2, Number(n) || 30)).all(chatId).reverse()
  while (rows.length && rows[0].role !== 'user') rows.shift()
  let images = 4, docChars = 60000
  const out = new Array(rows.length)
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]; let content = r.content; const imgs = []
    const atts = JSON.parse(r.attachments || '[]')
    if (r.role === 'user' && atts.length) {
      const l = loadAttachments(atts, uid)
      for (const d of l.docs) { const t = d.text.slice(0, Math.min(30000, Math.max(docChars, 0))); docChars -= t.length; content += `\n\n<document name="${d.name.replace(/"/g, '')}">\n${t}\n</document>` }
      for (const im of l.images) if (images-- > 0) imgs.push(im)
    }
    out[i] = { role: r.role, content, images: imgs }
  }
  return out
}

app.post('/api/chat/stream', requireAuth, chatLimiter, async (req, res, next) => {
  try {
    const p = chatSchema.safeParse(req.body)
    if (!p.success) return err400(res, p)
    const b = p.data, u = req.user, prov = PROVIDERS[b.provider]
    if (process.env.REQUIRE_VERIFIED === 'true' && !u.email_verified) return res.status(403).json({ error: 'Please verify your email to use the AI.' })
    if (!prov.key()) return res.status(400).json({ error: `${prov.label} is not configured on the server. Add its API key to the .env file.` })
    if (!prov.models.includes(b.model)) return res.status(400).json({ error: 'That model is not available.' })
    const isNew = !b.regenerate
    const us = usage(u.id)
    if (isPremiumModel(b.model) && us.plan !== 'pro') return res.status(402).json({ error: `${b.model} is a Premium model. Choose a basic model or upgrade to Premium.`, code: 'upgrade' })
    if (isNew && us.limits.dailyMessages && us.usage.today >= us.limits.dailyMessages) return res.status(429).json({ error: `Daily limit of ${us.limits.dailyMessages} messages reached on the ${us.plan === 'pro' ? 'Premium' : 'Free'} plan.`, code: 'upgrade' })

    let chat = null
    if (b.chatId) { chat = ownChat(b.chatId, u.id); if (!chat) return res.status(404).json({ error: 'Chat not found.' }) }
    else if (b.regenerate || b.editMessageId) return res.status(400).json({ error: 'Nothing to regenerate.' })

    // validate and prepare the new user message before touching the database
    let text = (b.text || '').trim(), atts = [], old = null
    if (b.editMessageId) {
      old = db.prepare("SELECT rowid rid, * FROM messages WHERE id=? AND chat_id=? AND role='user'").get(b.editMessageId, chat.id)
      if (!old) return res.status(404).json({ error: 'Message not found.' })
      atts = JSON.parse(old.attachments || '[]')
    } else if (!b.regenerate) {
      atts = (b.attachmentIds || []).map(fid => db.prepare('SELECT id,name,mime,size FROM files WHERE id=? AND user_id=?').get(fid, u.id)).filter(Boolean)
      if (!text && !atts.length) return res.status(400).json({ error: 'Type a message or attach a file.' })
      if (!text) text = 'Please analyze the attached file(s).'
    }
    const now = Date.now()
    if (!chat) {
      chat = { id: id(), title: 'New chat', mode: b.mode }
      db.prepare('INSERT INTO chats(id,user_id,title,pinned,mode,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(chat.id, u.id, chat.title, 0, b.mode, now, now)
    }
    let userMsg = null
    if (b.regenerate) {
      const last = db.prepare("SELECT rowid rid FROM messages WHERE chat_id=? AND role='user' ORDER BY rowid DESC LIMIT 1").get(chat.id)
      if (!last) return res.status(400).json({ error: 'Nothing to regenerate.' })
      db.prepare('DELETE FROM messages WHERE chat_id=? AND rowid>?').run(chat.id, last.rid)
    } else {
      if (old) db.prepare('DELETE FROM messages WHERE chat_id=? AND rowid>=?').run(chat.id, old.rid)
      userMsg = { id: id(), role: 'user', content: text, ts: now, attachments: atts.length ? atts : undefined }
      db.prepare('INSERT INTO messages(id,chat_id,user_id,role,content,ts,attachments) VALUES(?,?,?,?,?,?,?)').run(userMsg.id, chat.id, u.id, 'user', text, now, atts.length ? JSON.stringify(atts) : null)
    }
    db.prepare('UPDATE chats SET mode=?, updated_at=? WHERE id=?').run(b.mode, Date.now(), chat.id)

    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    res.flushHeaders()
    const send = (type, data = {}) => { if (!res.writableEnded) res.write('data: ' + JSON.stringify({ type, ...data }) + '\n\n') }
    const ac = new AbortController()
    res.on('close', () => { if (!res.writableEnded) ac.abort() }) // client pressed Stop or left
    send('meta', { chatId: chat.id, title: chat.title, userMessage: userMsg })

    const language = getSettings(u.id).language || 'English'
    let results = null
    const searchBlocked = b.webSearch && us.limits.dailySearches && us.usage.searches >= us.limits.dailySearches
    if (searchBlocked) send('notice', { message: 'Daily web search limit reached. Answering without search.' })
    if (b.webSearch && !searchBlocked) {
      const q = [...db.prepare("SELECT content FROM messages WHERE chat_id=? AND role='user' ORDER BY rowid DESC LIMIT 1").all(chat.id)][0]?.content || text
      try { results = await webSearch(q); send('sources', { sources: results.map(({ title, url }) => ({ title, url })) }) }
      catch (e) { send('notice', { message: 'Web search failed: ' + e.message + '. Answering without it.' }) }
    }

    let acc = ''
    const aid = id(), ats = Date.now()
    const save = (error, stopped) => {
      if (!acc && !error) return
      db.prepare('INSERT INTO messages(id,chat_id,user_id,role,content,ts,error,stopped,sources,provider,model) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
        .run(aid, chat.id, u.id, 'assistant', acc, ats, error || null, stopped ? 1 : 0, results ? JSON.stringify(results.map(({ title, url }) => ({ title, url }))) : null, b.provider, b.model)
      db.prepare('UPDATE chats SET updated_at=? WHERE id=?').run(Date.now(), chat.id)
    }
    try {
      await streamModel(b.provider, {
        model: b.model, system: systemPrompt({ mode: b.mode, language, results }), messages: buildContext(chat.id, u.id, us.limits.context), signal: ac.signal,
        onToken: (t) => { acc += t; send('token', { t }) },
      })
      save(null, false)
      send('done', { id: aid, ts: ats })
    } catch (e) {
      if (ac.signal.aborted) { save(null, true); return }
      console.error('AI error:', e.message)
      const message = e.name === 'TimeoutError' ? 'The AI took too long to respond.' : e.message.replace(/(sk|key)[-_A-Za-z0-9]{12,}/g, '[hidden]')
      save(message, false)
      send('error', { message })
      return res.end()
    }
    // automatic title for brand-new chats
    if (chat.title === 'New chat') {
      let title = ''
      try {
        await streamModel(b.provider, {
          model: b.model, system: 'Write a concise title (maximum 5 words, no quotes, no trailing punctuation) for this conversation. Reply with the title only, in the conversation language.',
          messages: [{ role: 'user', content: `User: ${(text || 'File analysis').slice(0, 300)}\nAssistant: ${acc.slice(0, 300)}`, images: [] }], signal: AbortSignal.timeout(15000), onToken: t => { title += t },
        })
      } catch { /* fall back below */ }
      title = title.replace(/["'*#\n]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[.!?]$/, '').slice(0, 60) || (text || 'File analysis').slice(0, 42)
      db.prepare('UPDATE chats SET title=? WHERE id=?').run(title, chat.id)
      send('title', { title })
    }
    res.end()
  } catch (e) { next(e) }
})

// ---------- static frontend (production) + errors ----------
const dist = path.resolve('dist')
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, setHeaders: (res, p) => {
    if (/(sw\.js|index\.html|manifest\.webmanifest)$/.test(p)) res.setHeader('Cache-Control', 'no-cache')
    else if (p.includes(path.sep + 'assets' + path.sep)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  } }))
  app.get(/^(?!\/api).*/, (req, res) => { res.set('Cache-Control', 'no-cache'); res.sendFile(path.join(dist, 'index.html')) })
}
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }))
app.use((e, req, res, next) => {
  if (res.headersSent) return res.end()
  const status = e.code === 'LIMIT_FILE_SIZE' ? 413 : e.type === 'entity.too.large' ? 413 : e.status || 500
  const msg = e.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 10 MB).' : status < 500 ? e.message : 'Something went wrong on the server.'
  if (status >= 500) console.error(e)
  res.status(status).json({ error: msg })
})

const port = Number(process.env.PORT || 3001)
const server = app.listen(port, () => {
  const on = catalog().filter(p => p.available).map(p => p.label)
  console.log(`NovaChat AI server on http://localhost:${port}`)
  console.log(on.length ? `AI providers ready: ${on.join(', ')}` : 'WARNING: no AI provider key set. Add OPENAI_API_KEY, GEMINI_API_KEY or ANTHROPIC_API_KEY to .env')
})

// ---------- housekeeping ----------
// Admins come from ADMIN_EMAILS (verified accounts are promoted at startup; new signups are promoted on creation).
const admins = adminEmails()
if (admins.length) {
  for (const e of admins) db.prepare("UPDATE users SET role='admin' WHERE email=? AND email_verified=1").run(e)
}
setInterval(() => { try { db.prepare('DELETE FROM tokens WHERE expires_at<?').run(Date.now()) } catch (e) { console.error('cleanup failed:', e.message) } }, 60 * 60 * 1000).unref()
process.on('unhandledRejection', (e) => console.error('Unhandled rejection:', e))
const shutdown = () => server.close(() => { try { db.close() } catch { /* ignore */ } process.exit(0) })
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown)
