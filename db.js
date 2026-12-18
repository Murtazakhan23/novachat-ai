import Database from 'better-sqlite3'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { migrate } from './schema.js'

export const DATA = path.resolve(process.env.DATA_DIR || 'data')
fs.mkdirSync(path.join(DATA, 'uploads'), { recursive: true })
try { fs.chmodSync(DATA, 0o700) } catch { /* not supported on this OS */ }
export const id = () => crypto.randomUUID()

// JWT secret: from .env, otherwise generated once and kept in data/jwt.secret
export const SECRET = process.env.JWT_SECRET || (() => {
  const f = path.join(DATA, 'jwt.secret')
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(48).toString('hex'), { mode: 0o600 })
  return fs.readFileSync(f, 'utf8')
})()

export const db = new Database(path.join(DATA, 'novachat.db'))
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')
db.pragma('busy_timeout = 5000')
db.pragma('synchronous = NORMAL')
migrate(db)
try { fs.chmodSync(path.join(DATA, 'novachat.db'), 0o600) } catch { /* ignore */ }
