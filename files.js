import multer from 'multer'
import path from 'path'
import fs from 'fs'
import crypto from 'crypto'
import mammoth from 'mammoth'
import pdf from 'pdf-parse/lib/pdf-parse.js'
import { DATA } from './db.js'

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const TYPES = { 'application/pdf': '.pdf', 'text/plain': '.txt', [DOCX]: '.docx', 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' }
const bad = (m) => Object.assign(new Error(m), { status: 400 })
const MAGIC = {
  'application/pdf': b => b.subarray(0, 4).toString() === '%PDF',
  [DOCX]: b => b[0] === 0x50 && b[1] === 0x4b,
  'image/png': b => b[0] === 0x89 && b.subarray(1, 4).toString() === 'PNG',
  'image/jpeg': b => b[0] === 0xff && b[1] === 0xd8,
  'image/webp': b => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP',
  'image/gif': b => b.subarray(0, 3).toString() === 'GIF',
  'text/plain': b => !b.subarray(0, 4096).includes(0),
}

export const upload = multer({
  storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, f, cb) => {
    const ext = path.extname(f.originalname).toLowerCase()
    const ok = TYPES[f.mimetype] && (TYPES[f.mimetype] === ext || (f.mimetype === 'image/jpeg' && ext === '.jpeg'))
    cb(ok ? null : bad('Unsupported file. Use PDF, TXT, DOCX, PNG, JPG, WEBP or GIF.'), !!ok)
  },
})

export const cleanName = (n) => path.basename(n).replace(/[^\w.\- ()]/g, '_').slice(0, 100) || 'file'

// Verifies the real content type, extracts text for documents, and saves under a random name.
export async function storeUpload(file) {
  const { buffer, mimetype } = file
  if (!MAGIC[mimetype](buffer)) throw bad('The file content does not match its type.')
  if (mimetype.startsWith('image/') && buffer.length > 5 * 1024 * 1024) throw bad('Images must be under 5 MB.')
  let text = null
  if (!mimetype.startsWith('image/')) {
    try {
      text = mimetype === 'application/pdf' ? (await pdf(buffer)).text
        : mimetype === DOCX ? (await mammoth.extractRawText({ buffer })).value : buffer.toString('utf8')
    } catch { throw bad('Could not read this file. It may be corrupted or password protected.') }
    text = text.replace(/\u0000/g, '').trim()
    if (!text) throw bad('No readable text found in this file (scanned PDFs are not supported).')
  }
  const stored = crypto.randomUUID() + TYPES[mimetype]
  fs.writeFileSync(path.join(DATA, 'uploads', stored), buffer)
  return { stored, text }
}
export const filePath = (stored) => path.join(DATA, 'uploads', path.basename(stored))
