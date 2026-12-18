// All network calls go through here. Cookies carry the session; no API keys exist in the browser.
const H = { 'X-Requested-With': 'nova' }
async function fail(r) {
  let d = null
  try { d = await r.json() } catch { /* not json */ }
  throw Object.assign(new Error(d?.error || `Request failed (${r.status})`), { status: r.status, code: d?.code })
}
async function req(method, url, body) {
  const r = await fetch('/api' + url, { method, credentials: 'include', headers: { ...H, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  if (!r.ok) await fail(r)
  return r.json()
}
export const api = {
  get: (u) => req('GET', u), post: (u, b) => req('POST', u, b || {}), put: (u, b) => req('PUT', u, b),
  patch: (u, b) => req('PATCH', u, b), del: (u) => req('DELETE', u),
}
export async function upload(file) {
  const fd = new FormData(); fd.append('file', file)
  const r = await fetch('/api/files', { method: 'POST', credentials: 'include', headers: H, body: fd })
  if (!r.ok) await fail(r)
  return r.json()
}
export async function streamChat(body, signal, onEvent) {
  const r = await fetch('/api/chat/stream', { method: 'POST', credentials: 'include', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  if (!r.ok) await fail(r)
  const rd = r.body.getReader(), dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await rd.read()
    if (done) return
    buf += dec.decode(value, { stream: true })
    const parts = buf.split('\n\n'); buf = parts.pop()
    for (const p of parts) if (p.startsWith('data:')) { try { onEvent(JSON.parse(p.slice(5))) } catch { /* partial */ } }
  }
}
