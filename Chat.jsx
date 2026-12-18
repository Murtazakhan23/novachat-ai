import { useState, useRef, useEffect } from 'react'
import { Send, Square, Copy, RefreshCw, Pencil, ChevronDown, AlertTriangle, Menu, PanelLeft, KeyRound, Paperclip, Mic, Globe, X, FileText, Loader2, Volume2, VolumeX, Cpu, Server, Crown } from 'lucide-react'
import { useApp } from '../store'
import { MODES } from '../constants'
import { voiceSupport, listen, micErrorMessage, LANG_CODES } from '../lib/voice'
import Markdown from './Markdown'
import Logo from './Logo'
import Footer from './Footer'

const fmt = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
const host = u => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' } }

function ModePicker() {
  const { mode, setMode } = useApp()
  const [open, setOpen] = useState(false)
  const Icon = mode.icon
  return (
    <div className="mode-pick">
      <button className="pill" onClick={() => setOpen(o => !o)} aria-expanded={open}><Icon size={16} /><span className="hide-sm">{mode.name}</span><ChevronDown size={14} /></button>
      {open && <>
        <div className="pop-scrim" onClick={() => setOpen(false)} />
        <div className="pop">{MODES.map(m => { const I = m.icon; return (
          <button key={m.id} className={m.id === mode.id ? 'on' : ''} onClick={() => { setMode(m.id); setOpen(false) }}>
            <I size={18} /><span><b>{m.name}</b><small>{m.desc}</small></span>
          </button>) })}</div>
      </>}
    </div>
  )
}

function ModelPicker() {
  const { models, settings, set, isPremium, setView } = useApp()
  const [open, setOpen] = useState(false)
  const cur = models.find(p => p.id === settings.provider)
  return (
    <div className="mode-pick">
      <button className="pill" onClick={() => setOpen(o => !o)} aria-expanded={open} title="Choose AI model"><Cpu size={16} /><span className="hide-sm">{settings.model}</span><ChevronDown size={14} /></button>
      {open && <>
        <div className="pop-scrim" onClick={() => setOpen(false)} />
        <div className="pop">{models.map(p => (
          <div key={p.id}>
            <div className="pop-h">{p.label}{!p.available && ' (not configured on server)'}</div>
            {p.models.map(m => (
              <button key={m} disabled={!p.available} className={p.id === settings.provider && m === settings.model ? 'on' : ''} onClick={() => { if (p.premiumModels?.includes(m) && !isPremium) { setOpen(false); setView('plans'); return } set({ provider: p.id, model: m }); setOpen(false) }}>
                <Cpu size={16} /><span><b>{m}</b>{p.premiumModels?.includes(m) && !isPremium && <small>Premium model</small>}</span>{p.premiumModels?.includes(m) && !isPremium && <Crown size={14} />}
              </button>))}
          </div>))}
          {!cur && <div className="pop-h">Pick a model</div>}
        </div>
      </>}
    </div>
  )
}

function Chip({ f, onRemove }) {
  const { previewFile } = useApp()
  const img = f.mime?.startsWith('image/')
  const src = f.preview || (f.id && img ? `/api/files/${f.id}` : null)
  return (
    <div className="chip">
      <button onClick={() => f.id && previewFile(f)} title="Preview">{src ? <img src={src} alt="" /> : <FileText size={16} />}<span>{f.name}</span>{f.uploading && <Loader2 size={14} className="spin" />}</button>
      {onRemove && <button aria-label="Remove attachment" onClick={onRemove}><X size={13} /></button>}
    </div>
  )
}

function Message({ m, last }) {
  const { settings, busy, toast, editMessage, regenerate, setView, speaking, toggleSpeak } = useApp()
  const [edit, setEdit] = useState(false)
  const [val, setVal] = useState(m.content)
  const user = m.role === 'user'
  const copy = () => navigator.clipboard.writeText(m.content).then(() => toast('Copied to clipboard', 'success'))
  return (
    <div className={'msg ' + (user ? 'user' : 'ai')}>
      {!user && <div className="avatar"><Logo size={20} /></div>}
      <div className="col">
        {user && m.attachments?.length > 0 && <div className="chips">{m.attachments.map(a => <Chip key={a.id} f={a} />)}</div>}
        {edit ? (
          <div className="editbox">
            <textarea autoFocus value={val} onChange={e => setVal(e.target.value)} rows={3} />
            <div><button className="btn ghost" onClick={() => { setEdit(false); setVal(m.content) }}>Cancel</button>
              <button className="btn primary" onClick={() => { setEdit(false); editMessage(m.id, val) }}>Save & resend</button></div>
          </div>
        ) : (
          <div className="bubble">
            {user ? <p className="plain">{m.content}</p>
              : m.error ? (
                <div className="err"><AlertTriangle size={18} /><div><b>Could not get a response</b><p>{m.error}</p>
                  <div className="err-acts">{!busy && <button className="btn ghost sm" onClick={regenerate}><RefreshCw size={14} />Try again</button>}
                    {m.upgrade && <button className="btn primary sm" onClick={() => setView('plans')}><Crown size={14} />View plans</button>}<button className="btn ghost sm" onClick={() => setView('settings')}><KeyRound size={14} />Open settings</button></div></div>
                </div>)
              : m.pending && !m.content ? <div className="dots"><i /><i /><i /></div>
              : <><Markdown>{m.content}</Markdown>{m.stopped && <small className="stopped">Generation stopped</small>}</>}
            {!user && m.sources?.length > 0 && (
              <div className="sources"><b><Globe size={13} />Sources</b>
                {m.sources.map((s, i) => <a key={i} href={s.url} target="_blank" rel="noopener noreferrer"><i>{i + 1}</i><span>{s.title}</span><small>{host(s.url)}</small></a>)}
              </div>)}
          </div>
        )}
        {!edit && !m.pending && (
          <div className="meta">
            {settings.showTimestamps && <span>{fmt(m.ts)}</span>}
            {m.content && !m.error && <button aria-label="Copy message" title="Copy" onClick={copy}><Copy size={14} /></button>}
            {!user && m.content && !m.error && <button aria-label={speaking === m.id ? 'Stop audio' : 'Read aloud'} title={speaking === m.id ? 'Stop audio' : 'Read aloud'} onClick={() => toggleSpeak(m)}>{speaking === m.id ? <VolumeX size={14} /> : <Volume2 size={14} />}</button>}
            {user && !busy && <button aria-label="Edit message" title="Edit" onClick={() => { setVal(m.content); setEdit(true) }}><Pencil size={14} /></button>}
            {!user && last && !busy && !m.error && <button aria-label="Regenerate response" title="Regenerate" onClick={regenerate}><RefreshCw size={14} /></button>}
          </div>
        )}
      </div>
    </div>
  )
}

function Welcome() {
  const { mode, setMode, send, models } = useApp()
  const none = models.length > 0 && models.every(p => !p.available)
  return (
    <div className="welcome">
      <div className="hero-logo"><Logo size={56} /></div>
      <h1>Hello! Welcome to NovaChat AI</h1>
      <p className="sub">How can I help you today?</p>
      <p className="tag">A New Light in AI Conversations</p>
      {none && <div className="notice"><Server size={16} />No AI provider key is set on the server. Add one to the .env file and restart.</div>}
      <div className="modes">{MODES.map(m => { const I = m.icon; return (
        <button key={m.id} className={'mode-card' + (m.id === mode.id ? ' on' : '')} onClick={() => setMode(m.id)}>
          <I size={20} /><b>{m.name}</b><small>{m.desc}</small>
        </button>) })}</div>
      <div className="starters">{mode.starters.map(s => <button key={s} onClick={() => send(s)}>{s}</button>)}</div>
      <Footer compact />
    </div>
  )
}

function Composer() {
  const { send, stop, busy, settings, mode, files, addFiles, removeFile, webSearch, setWebSearch, toast } = useApp()
  const [text, setText] = useState('')
  const [rec, setRec] = useState(null)
  const ref = useRef(null), fileRef = useRef(null)
  useEffect(() => { const el = ref.current; if (el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 180) + 'px' } }, [text])
  useEffect(() => () => rec?.stop(), [rec])
  const uploading = files.some(f => f.uploading)
  const can = (text.trim() || files.some(f => f.id)) && !uploading
  const submit = () => { if (can && !busy) { rec?.stop(); send(text); setText('') } }
  const key = e => { if (e.key === 'Enter' && !e.shiftKey && settings.sendOnEnter) { e.preventDefault(); submit() } }
  const pick = (e) => { addFiles([...e.target.files]); e.target.value = '' }
  const paste = (e) => { const imgs = [...e.clipboardData.files].filter(f => f.type.startsWith('image/')); if (imgs.length) { e.preventDefault(); addFiles(imgs) } }
  const mic = () => {
    if (!voiceSupport.stt) return toast('Voice input is not supported in this browser. Try Chrome, Edge or Safari.', 'error')
    if (rec) { rec.stop(); return }
    const base = text
    try {
      const r = listen({ lang: LANG_CODES[settings.language] || 'en-US', onText: t => setText((base ? base + ' ' : '') + t), onEnd: () => setRec(null), onError: c => toast(micErrorMessage(c), c === 'no-speech' ? 'info' : 'error') })
      setRec(r)
    } catch { toast('Could not start voice input.', 'error') }
  }
  return (
    <div className="composer-wrap">
      {files.length > 0 && <div className="chips">{files.map(f => <Chip key={f.tid} f={f} onRemove={() => removeFile(f.tid)} />)}</div>}
      <div className="composer">
        <input ref={fileRef} type="file" hidden multiple accept=".pdf,.txt,.docx,image/png,image/jpeg,image/webp,image/gif" onChange={pick} />
        <button className="tool" aria-label="Attach file" title="Attach PDF, TXT, DOCX or image" onClick={() => fileRef.current.click()}><Paperclip size={18} /></button>
        <textarea ref={ref} rows={1} value={text} onChange={e => setText(e.target.value)} onKeyDown={key} onPaste={paste} placeholder={`Message NovaChat AI (${mode.name})`} />
        <button className={'tool' + (webSearch ? ' on' : '')} aria-pressed={webSearch} aria-label="Toggle web search" title={webSearch ? 'Web search on' : 'Web search off'} onClick={() => setWebSearch(!webSearch)}><Globe size={18} /></button>
        <button className={'tool' + (rec ? ' rec' : '')} aria-label={rec ? 'Stop voice input' : 'Voice input'} title="Voice input" onClick={mic}><Mic size={18} /></button>
        {busy
          ? <button className="send stop" onClick={stop} aria-label="Stop generating"><Square size={16} fill="currentColor" /></button>
          : <button className="send" onClick={submit} disabled={!can} aria-label="Send message"><Send size={17} /></button>}
      </div>
      <small>{webSearch ? 'Web search is on. ' : ''}NovaChat AI can make mistakes. Check important information.</small>
    </div>
  )
}

export default function Chat() {
  const { chat, setDrawer, collapsed, setCollapsed, busy } = useApp()
  const end = useRef(null)
  const last = chat?.messages?.[chat.messages.length - 1]
  useEffect(() => { end.current?.scrollIntoView({ behavior: busy ? 'auto' : 'smooth', block: 'end' }) }, [chat?.messages?.length, last?.content, busy])
  return (
    <>
      <header className="top">
        <button className="icon-btn mob-only" aria-label="Open menu" onClick={() => setDrawer(true)}><Menu size={20} /></button>
        {collapsed && <button className="icon-btn desk-only" aria-label="Open sidebar" onClick={() => setCollapsed(false)}><PanelLeft size={20} /></button>}
        <h2 className="title">{chat ? chat.title : 'New chat'}</h2>
        <ModelPicker />
        <ModePicker />
      </header>
      <div className="scroll">
        {chat && !chat.messages ? <div className="loading"><div className="dots"><i /><i /><i /></div><small>Loading conversation</small></div>
          : !chat || chat.messages.length === 0 ? <Welcome /> : (
            <div className="thread">{chat.messages.map((m, i) => <Message key={m.id} m={m} last={i === chat.messages.length - 1} />)}<div ref={end} /></div>
          )}
      </div>
      <Composer />
    </>
  )
}
