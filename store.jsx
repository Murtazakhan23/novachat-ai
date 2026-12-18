import { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react'
import { api, upload, streamChat } from './lib/api'
import { repo } from './lib/repo'
import { speak, stopSpeak, LANG_CODES } from './lib/voice'
import { MODES } from './constants'

const Ctx = createContext()
export const useApp = () => useContext(Ctx)
export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36)

const DEFAULTS = {
  theme: 'dark', language: 'English', defaultMode: 'general', provider: 'openai', model: 'gpt-4o-mini', sendOnEnter: true,
  showTimestamps: true, fontSize: 'md', saveHistory: true, webSearch: false, autoSpeak: false, voiceURI: '', speechRate: 1,
}

export function AppProvider({ children }) {
  const [settings, setSettings] = useState(() => ({ ...DEFAULTS, theme: repo.get('theme', 'dark') }))
  const [user, setUser] = useState(null)
  const [authReady, setAuthReady] = useState(false)
  const [offline, setOffline] = useState(false)
  const [config, setConfig] = useState(null)
  const [models, setModels] = useState([])
  const [sub, setSub] = useState(null)
  const [chats, setChats] = useState([])
  const [activeId, setActiveId] = useState(null)
  const [draftMode, setDraftMode] = useState('general')
  const [view, setView] = useState('chat')
  const [busy, setBusy] = useState(false)
  const [files, setFiles] = useState([])
  const [webSearch, setWebSearch] = useState(false)
  const [speaking, setSpeaking] = useState(null)
  const [toasts, setToasts] = useState([])
  const [dialog, setDialog] = useState(null)
  const [drawer, setDrawer] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [installEvt, setInstallEvt] = useState(null)
  const [installed, setInstalled] = useState(() => !!(window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone))
  const [online, setOnline] = useState(navigator.onLine)
  const abort = useRef(null), pend = useRef({}), timer = useRef()

  const toast = useCallback((msg, type = 'info') => {
    const id = uid(); setToasts(t => [...t, { id, msg, type }])
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3600)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme
    document.documentElement.dataset.fs = settings.fontSize
    repo.set('theme', settings.theme)
  }, [settings.theme, settings.fontSize])

  useEffect(() => {
    const onPrompt = (e) => { e.preventDefault(); setInstallEvt(e) }
    const onInstalled = () => { setInstallEvt(null); setInstalled(true); toast('NovaChat AI installed', 'success') }
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('beforeinstallprompt', onPrompt); window.addEventListener('appinstalled', onInstalled)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  useEffect(() => { document.querySelector('meta[name=theme-color]')?.setAttribute('content', settings.theme === 'light' ? '#f4f5fb' : '#0b0d14') }, [settings.theme])

  // settings are saved to the database (debounced)
  const set = (patch) => {
    setSettings(s => ({ ...s, ...patch }))
    if (!user) return
    pend.current = { ...pend.current, ...patch }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { const p = pend.current; pend.current = {}; api.put('/settings', p).catch(e => toast(e.message, 'error')) }, 500)
  }

  async function signIn(u) {
    setUser(u)
    try {
      const [s, c, m, sb] = await Promise.all([api.get('/settings'), api.get('/chats'), api.get('/models'), api.get('/subscription')])
      const st = { ...DEFAULTS, ...s.settings }
      // If the saved provider/model cannot be used on this server (no key set, or the model was retired), switch to the first one that works.
      const ok = (x) => { const p = m.providers.find(q => q.id === x.provider); return !!p && p.available && p.models.includes(x.model) }
      if (!ok(st)) {
        const p = m.providers.find(q => q.available)
        if (p) { st.provider = p.id; st.model = p.models[0]; api.put('/settings', { provider: st.provider, model: st.model }).catch(() => {}) }
      }
      setSettings(st); setChats(c.chats); setModels(m.providers); setSub(sb); setWebSearch(!!st.webSearch)
      setDraftMode(st.defaultMode); setActiveId(null); setView('chat')
      const old = repo.get('chats', [])
      if (old.length && !repo.get('importAsked', false)) {
        repo.set('importAsked', true)
        setDialog({
          title: 'Import chats from this device?', text: `Found ${old.length} chat(s) saved on this device by the previous version. Import them to your account?`, confirm: 'Import',
          onConfirm: async () => {
            try {
              await api.post('/chats/import', { chats: old.map(({ title, pinned, mode, createdAt, updatedAt, messages }) => ({ title, pinned, mode, createdAt, updatedAt, messages: messages.filter(x => !x.error && x.content).map(({ role, content, ts }) => ({ role, content, ts })) })) })
              repo.remove('chats'); setChats((await api.get('/chats')).chats); toast('Chats imported', 'success')
            } catch (e) { toast('Import failed: ' + e.message, 'error') }
          },
        })
      }
    } catch (e) { toast(e.message, 'error') }
  }

  useEffect(() => {
    (async () => {
      try {
        const cfg = await api.get('/config'); setConfig(cfg)
        const qs = new URLSearchParams(location.search)
        if (qs.get('verify')) {
          try { await api.post('/auth/verify-email', { token: qs.get('verify') }); toast('Email verified. Thank you!', 'success') } catch (e) { toast(e.message, 'error') }
          history.replaceState(null, '', '/')
        }
        const { user: u } = await api.get('/auth/me')
        if (u) await signIn(u)
      } catch { setOffline(true) }
      setAuthReady(true)
    })()
  }, [])

  const refreshUser = async () => { const { user: u } = await api.get('/auth/me'); if (u) setUser(u) }
  const saveProfile = async (patch) => { const { user: u } = await api.patch('/profile', patch); setUser(u); return u }
  const logout = async () => {
    try { if (!settings.saveHistory) await api.del('/chats'); await api.post('/auth/logout') } catch { /* ignore */ }
    stopSpeak(); setUser(null); setChats([]); setActiveId(null); setView('chat'); setFiles([]); setDrawer(false)
  }

  const upd = (id, fn) => setChats(cs => cs.map(c => (c.id === id ? fn(c) : c)))
  const chat = chats.find(c => c.id === activeId) || null
  const modeId = chat?.mode || draftMode
  const mode = MODES.find(m => m.id === modeId) || MODES[0]
  const setMode = (id) => { if (chat && chat.id !== 'tmp') { upd(chat.id, c => ({ ...c, mode: id })); api.patch('/chats/' + chat.id, { mode: id }).catch(() => {}) } else setDraftMode(id) }

  const newChat = () => { setActiveId(null); setDraftMode(settings.defaultMode); setView('chat'); setDrawer(false) }
  const openChat = async (id) => {
    setActiveId(id); setView('chat'); setDrawer(false)
    if (busy) return
    try { const d = await api.get('/chats/' + id); upd(id, c => ({ ...c, messages: d.messages })) } catch (e) { toast(e.message, 'error') }
  }
  const go = (v) => { setView(v); setDrawer(false) }

  async function run(body, newMsgs, baseMessages) {
    const aid = uid(), ac = new AbortController()
    let cid = body.chatId || 'tmp'
    abort.current = ac; setBusy(true); stopSpeak(); setSpeaking(null)
    const asst = { id: aid, role: 'assistant', content: '', ts: Date.now(), pending: true }
    const msgs = [...baseMessages, ...newMsgs, asst]
    if (!body.chatId) {
      setChats(cs => [{ id: 'tmp', title: 'New chat', pinned: false, mode: modeId, updatedAt: Date.now(), messages: msgs }, ...cs.filter(c => c.id !== 'tmp')]); setActiveId('tmp')
    } else upd(cid, c => ({ ...c, updatedAt: Date.now(), messages: msgs }))
    const patch = (p) => upd(cid, c => ({ ...c, messages: (c.messages || []).map(m => (m.id === aid ? { ...m, ...p } : m)) }))
    const lastNew = newMsgs[newMsgs.length - 1]?.id
    let acc = '', ok = false
    try {
      await streamChat({ mode: modeId, provider: settings.provider, model: settings.model, webSearch, ...body }, ac.signal, (ev) => {
        if (ev.type === 'meta') {
          if (!body.chatId) { setChats(cs => cs.map(c => (c.id === 'tmp' ? { ...c, id: ev.chatId } : c))); setActiveId(ev.chatId) }
          cid = ev.chatId
          if (ev.userMessage) upd(cid, c => ({ ...c, messages: c.messages.map(m => (m.id === lastNew ? ev.userMessage : m)) }))
        } else if (ev.type === 'token') { acc += ev.t; patch({ content: acc }) }
        else if (ev.type === 'sources') patch({ sources: ev.sources })
        else if (ev.type === 'notice') toast(ev.message, 'info')
        else if (ev.type === 'title') upd(cid, c => ({ ...c, title: ev.title }))
        else if (ev.type === 'error') patch({ pending: false, error: ev.message })
        else if (ev.type === 'done') { ok = true; patch({ pending: false, id: ev.id, ts: ev.ts }) }
      })
      patch({ pending: false })
      if (ok && settings.autoSpeak && acc) speakText(acc)
    } catch (e) {
      if (e.name === 'AbortError') patch({ pending: false, stopped: true })
      else { patch({ pending: false, error: e.message || 'Something went wrong.', upgrade: e.code === 'upgrade' }); if (e.status === 401) { setUser(null); toast('Session expired. Please log in again.', 'error') } }
    } finally {
      setBusy(false)
      api.get('/subscription').then(setSub).catch(() => {})
    }
  }

  const send = (text) => {
    text = text.trim()
    const atts = files.filter(f => f.id)
    if ((!text && !atts.length) || busy) return
    if (files.some(f => f.uploading)) return toast('Please wait for the upload to finish.', 'info')
    setFiles([])
    const real = chat && chat.id !== 'tmp' ? chat : null
    const um = { id: uid(), role: 'user', content: text || 'Please analyze the attached file(s).', ts: Date.now(), attachments: atts.map(({ id, name, mime, size }) => ({ id, name, mime, size })) }
    run({ chatId: real?.id, text, attachmentIds: atts.map(f => f.id) }, [um], real?.messages || [])
  }
  const stop = () => abort.current?.abort()
  const editMessage = (mid, text) => {
    if (busy || !chat || !text.trim()) return
    const i = chat.messages.findIndex(m => m.id === mid)
    run({ chatId: chat.id, editMessageId: mid, text: text.trim() }, [{ ...chat.messages[i], content: text.trim(), ts: Date.now() }], chat.messages.slice(0, i))
  }
  const regenerate = () => {
    if (busy || !chat) return
    const ms = [...chat.messages]
    while (ms.length && ms[ms.length - 1].role !== 'user') ms.pop()
    if (ms.length) run({ chatId: chat.id, regenerate: true }, [], ms)
  }

  const renameChat = (id, title) => { if (!title.trim()) return; upd(id, c => ({ ...c, title: title.trim() })); api.patch('/chats/' + id, { title: title.trim() }).catch(e => toast(e.message, 'error')) }
  const pinChat = (id) => { const c = chats.find(x => x.id === id); upd(id, x => ({ ...x, pinned: !x.pinned })); api.patch('/chats/' + id, { pinned: !c.pinned }).catch(e => toast(e.message, 'error')) }
  const deleteChat = async (id) => { try { await api.del('/chats/' + id); setChats(cs => cs.filter(c => c.id !== id)); if (id === activeId) setActiveId(null); toast('Chat deleted', 'success') } catch (e) { toast(e.message, 'error') } }
  const clearAll = async () => { try { await api.del('/chats'); setChats([]); setActiveId(null); toast('All chats deleted', 'success') } catch (e) { toast(e.message, 'error') } }
  const searchChats = (q) => api.get('/chats?q=' + encodeURIComponent(q)).then(d => d.chats.map(c => c.id))

  const addFiles = (list) => {
    for (const f of list) {
      const tid = uid()
      setFiles(a => [...a, { tid, name: f.name, size: f.size, mime: f.type, uploading: true, preview: f.type.startsWith('image/') ? URL.createObjectURL(f) : null }])
      upload(f).then(r => setFiles(a => a.map(x => (x.tid === tid ? { ...x, ...r.file, uploading: false } : x))))
        .catch(e => { toast(e.message, 'error'); setFiles(a => a.filter(x => x.tid !== tid)) })
    }
  }
  const removeFile = (tid) => { const f = files.find(x => x.tid === tid); setFiles(a => a.filter(x => x.tid !== tid)); if (f?.id) api.del('/files/' + f.id).catch(() => {}) }
  const previewFile = async (f) => {
    if (f.mime?.startsWith('image/')) return setDialog({ title: f.name, image: f.id ? `/api/files/${f.id}` : f.preview, confirm: 'Close', hideCancel: true })
    try { const d = await api.get(`/files/${f.id}/text`); setDialog({ title: d.name, text: d.text + (d.truncated ? '\n\n... (preview truncated)' : ''), pre: true, confirm: 'Close', hideCancel: true }) } catch (e) { toast(e.message, 'error') }
  }

  const speakText = (text, id) => {
    const ok = speak(text, { voiceURI: settings.voiceURI, rate: settings.speechRate, lang: LANG_CODES[settings.language] || 'en-US', onEnd: () => setSpeaking(null) })
    if (!ok) return toast('Text-to-speech is not supported in this browser.', 'error')
    setSpeaking(id || 'auto')
  }
  const toggleSpeak = (m) => { if (speaking === m.id) { stopSpeak(); setSpeaking(null) } else speakText(m.content, m.id) }

  const refreshSub = () => api.get('/subscription').then(setSub).catch(() => {})
  const install = async () => {
    if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice; if (r.outcome === 'accepted') setInstalled(true); setInstallEvt(null); return }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
    setDialog({ title: 'Install NovaChat AI', confirm: 'OK', hideCancel: true, text: ios ? 'In Safari, tap the Share button, then "Add to Home Screen".' : 'Open your browser menu (or the install icon in the address bar) and choose "Install NovaChat AI". Installing needs HTTPS or localhost.' })
  }

  const profile = user ? { name: user.name, email: user.email, plan: sub?.plan === 'pro' ? 'Pro' : 'Free' } : { name: '', email: '', plan: 'Free' }
  const value = {
    settings, set, user, authReady, offline, config, signIn, refreshUser, saveProfile, profile, setProfile: saveProfile, models, sub,
    chats, chat, activeId, mode, setMode, view, setView: go, busy, files, addFiles, removeFile, previewFile, webSearch,
    setWebSearch: (v) => { setWebSearch(v); set({ webSearch: v }) }, speaking, toggleSpeak, speakText,
    toasts, toast, dialog, setDialog, drawer, setDrawer, collapsed, setCollapsed,
    online, installed, canInstall: !installed, install, isPremium: sub?.plan === 'pro', refreshSub,
    newChat, openChat, send, stop, editMessage, regenerate, renameChat, pinChat, deleteChat, clearAll, searchChats, logout,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
