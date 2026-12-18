import { useState, useEffect } from 'react'
import { Sun, Moon, Download, Trash2, ExternalLink, Copy, LogOut, Pencil, Palette, MessageSquare, Cpu, Mic, User, Crown, ShieldCheck, Info, Smartphone } from 'lucide-react'
import Footer from './Footer'
import { useApp } from '../store'
import { api } from '../lib/api'
import { APP, LANGUAGES, MODES } from '../constants'
import Logo from './Logo'

const ICONS = { Appearance: Palette, 'Chat settings': MessageSquare, 'AI model': Cpu, Voice: Mic, 'Profile settings': User, Subscription: Crown, Privacy: ShieldCheck, 'About NovaChat AI': Info, 'App information': Info, 'Install app': Smartphone, 'Plan comparison': Crown, 'Billing history': Crown }
export const Card = ({ title, hint, children }) => { const I = ICONS[title]; return <section className="card"><h3>{I && <I size={17} />}{title}</h3>{hint && <p className="hint">{hint}</p>}{children}</section> }
export const Row = ({ label, sub, children }) => <div className="row"><div><b>{label}</b>{sub && <small>{sub}</small>}</div>{children}</div>
export const Toggle = ({ on, onChange, label }) => <button role="switch" aria-checked={on} aria-label={label} className={'toggle' + (on ? ' on' : '')} onClick={() => onChange(!on)}><i /></button>
export const Seg = ({ value, onChange, options }) => <div className="seg">{options.map(([v, l, I]) => <button key={v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{I && <I size={15} />}{l}</button>)}</div>
export const Page = ({ title, sub, children }) => <div className="scroll"><div className="page"><h1>{title}</h1><p className="sub2">{sub}</p>{children}<Footer /></div></div>

function useVoices() {
  const [v, setV] = useState([])
  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const load = () => setV(window.speechSynthesis.getVoices())
    load(); window.speechSynthesis.addEventListener('voiceschanged', load)
    return () => window.speechSynthesis.removeEventListener('voiceschanged', load)
  }, [])
  return v
}

function ProfileSettings() {
  const { user, saveProfile, toast } = useApp()
  const [f, setF] = useState({ name: user.name, email: user.email, currentPassword: '', newPassword: '' })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      const patch = { name: f.name, email: f.email }
      if (f.newPassword) { patch.newPassword = f.newPassword; if (user.hasPassword) patch.currentPassword = f.currentPassword }
      await saveProfile(patch); setF({ ...f, currentPassword: '', newPassword: '' }); toast('Profile saved', 'success')
    } catch (e) { toast(e.message, 'error') } finally { setBusy(false) }
  }
  return (
    <Card title="Profile settings" hint="Changing your email requires verifying the new address.">
      <Row label="Display name"><input className="field" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Row>
      <Row label="Email"><input className="field" type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Row>
      {user.hasPassword && <Row label="Current password"><input className="field" type="password" autoComplete="current-password" value={f.currentPassword} onChange={e => setF({ ...f, currentPassword: e.target.value })} /></Row>}
      <Row label={user.hasPassword ? 'New password' : 'Set a password'} sub="Optional. 8+ characters with a letter and a number."><input className="field" type="password" autoComplete="new-password" value={f.newPassword} onChange={e => setF({ ...f, newPassword: e.target.value })} /></Row>
      <Row label=""><button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Saving...' : 'Save profile'}</button></Row>
    </Card>
  )
}

export function Settings() {
  const { settings: s, set, models, sub, chats, clearAll, setDialog, toast, speakText, setView, install, canInstall, isPremium } = useApp()
  const voices = useVoices()
  const prov = models.find(p => p.id === s.provider)
  const exportChats = async () => {
    try {
      const data = await api.get('/chats/export')
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      Object.assign(document.createElement('a'), { href: url, download: 'novachat-chats.json' }).click(); URL.revokeObjectURL(url)
      toast('Chats exported', 'success')
    } catch (e) { toast(e.message, 'error') }
  }
  return (
    <Page title="Settings" sub="Customize how NovaChat AI looks and behaves. Saved to your account.">
      <Card title="Appearance">
        <Row label="Theme" sub="Dark is the default."><Seg value={s.theme} onChange={v => set({ theme: v })} options={[['dark', 'Dark Mode', Moon], ['light', 'Light Mode', Sun]]} /></Row>
        <Row label="Text size"><Seg value={s.fontSize} onChange={v => set({ fontSize: v })} options={[['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large']]} /></Row>
        <Row label="Language" sub="NovaChat AI replies in this language. Also used for voice."><select className="field sel" value={s.language} onChange={e => { set({ language: e.target.value }); toast('Language set to ' + e.target.value, 'success') }}>{LANGUAGES.map(l => <option key={l}>{l}</option>)}</select></Row>
      </Card>
      <Card title="Chat settings">
        <Row label="Default AI mode"><select className="field sel" value={s.defaultMode} onChange={e => set({ defaultMode: e.target.value })}>{MODES.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Row>
        <Row label="Press Enter to send" sub="Use Shift+Enter for a new line."><Toggle label="Press Enter to send" on={s.sendOnEnter} onChange={v => set({ sendOnEnter: v })} /></Row>
        <Row label="Show timestamps"><Toggle label="Show timestamps" on={s.showTimestamps} onChange={v => set({ showTimestamps: v })} /></Row>
        <Row label="Web search by default" sub="Lets the AI look up current information and show sources."><Toggle label="Web search by default" on={s.webSearch} onChange={v => set({ webSearch: v })} /></Row>
      </Card>
      <Card title="AI model" hint="Keys are stored on the server only. Providers without a key are shown as not configured.">
        <Row label="Provider"><select className="field sel" value={s.provider} onChange={e => { const p = models.find(x => x.id === e.target.value); set({ provider: p.id, model: p.models[0] }) }}>{models.map(p => <option key={p.id} value={p.id}>{p.label}{p.available ? '' : ' (not configured)'}</option>)}</select></Row>
        <Row label="Default model"><select className="field sel" value={s.model} onChange={e => { const m = e.target.value; if (prov?.premiumModels?.includes(m) && !isPremium) { toast('That is a Premium model. See Plans & Billing.', 'info'); return } set({ model: m }) }}>{(prov?.models || [s.model]).map(m => <option key={m} value={m}>{m}{prov?.premiumModels?.includes(m) && !isPremium ? ' (Premium)' : ''}</option>)}</select></Row>
      </Card>
      <Card title="Voice">
        <Row label="Read answers aloud automatically"><Toggle label="Auto read aloud" on={s.autoSpeak} onChange={v => set({ autoSpeak: v })} /></Row>
        <Row label="Voice"><select className="field sel" value={s.voiceURI} onChange={e => set({ voiceURI: e.target.value })}><option value="">Default voice</option>{voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}</select></Row>
        <Row label={`Speech speed: ${s.speechRate.toFixed(1)}x`}><input type="range" min="0.5" max="2" step="0.1" value={s.speechRate} onChange={e => set({ speechRate: Number(e.target.value) })} /></Row>
        <Row label="Test voice"><button className="btn ghost" onClick={() => speakText('Hello! This is how NovaChat AI sounds.')}>Play sample</button></Row>
      </Card>
      <ProfileSettings />
      <Card title="Subscription">
        <Row label="Current plan"><span className="badge">{sub?.plan === 'pro' ? 'Pro' : 'Free'} · {sub?.status || 'active'}</span></Row>
        <Row label="Plans & billing" sub="Compare plans and see your usage."><button className="btn ghost" onClick={() => setView('plans')}>View plans</button></Row>
        <Row label="Messages today" sub="Online payments are not enabled."><span>{sub ? `${sub.usage.today} / ${sub.limits.dailyMessages || 'unlimited'}` : '...'}</span></Row>
      </Card>
      <Card title="Privacy">
        <Row label="Keep chat history" sub="Turn off to delete your chats automatically when you log out."><Toggle label="Keep chat history" on={s.saveHistory} onChange={v => set({ saveHistory: v })} /></Row>
        <Row label="Export chats" sub={`${chats.length} saved chat${chats.length === 1 ? '' : 's'}`}><button className="btn ghost" disabled={!chats.length} onClick={exportChats}><Download size={15} />Export JSON</button></Row>
        <Row label="Delete all chats"><button className="btn danger" disabled={!chats.length} onClick={() => setDialog({ title: 'Delete all chats?', text: 'Every conversation will be permanently deleted.', confirm: 'Delete all', danger: true, onConfirm: clearAll })}><Trash2 size={15} />Delete all</button></Row>
      </Card>
      <Card title="Install app" hint="Install NovaChat AI on your PC or phone for a full-screen app experience.">
        <Row label="Install on this device" sub={canInstall ? 'Works on supported browsers over HTTPS or localhost.' : 'Already installed or running as an app.'}><button className="btn ghost" disabled={!canInstall} onClick={install}><Smartphone size={15} />Install</button></Row>
      </Card>
      <Card title="About NovaChat AI">
        <div className="about-mini"><Logo size={34} /><div><b>{APP.name}</b><small>{APP.tagline} · Version {APP.version}</small></div></div>
      </Card>
    </Page>
  )
}

export function Profile() {
  const { user, profile, saveProfile, chats, setDialog, toast, logout } = useApp()
  const [edit, setEdit] = useState(false)
  const [f, setF] = useState({ name: user.name, email: user.email })
  const initials = profile.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'U'
  const save = async () => {
    try { await saveProfile(f); setEdit(false); toast('Profile updated', 'success') } catch (e) { toast(e.message, 'error') }
  }
  return (
    <Page title="My Profile" sub="Your account on NovaChat AI.">
      <section className="card profile">
        <div className="big-avatar">{initials}</div>
        {edit ? (
          <div className="pform">
            <input className="field" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Name" />
            <input className="field" type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="Email" />
            <div><button className="btn ghost" onClick={() => { setEdit(false); setF({ name: user.name, email: user.email }) }}>Cancel</button><button className="btn primary" onClick={save}>Save changes</button></div>
          </div>
        ) : (<><h2>{profile.name}</h2><p className="mut">{profile.email}{!user.emailVerified && ' (not verified)'}</p><span className="badge">{profile.plan} account</span>
          <div className="stats"><div><b>{chats.length}</b><small>Chats</small></div><div><b>{user.messageCount}</b><small>Messages</small></div></div>
          <div className="btns"><button className="btn primary" onClick={() => { setF({ name: user.name, email: user.email }); setEdit(true) }}><Pencil size={15} />Edit profile</button>
            <button className="btn ghost" onClick={() => setDialog({ title: 'Log out?', text: 'You will need to log in again to see your chats.', confirm: 'Log out', onConfirm: logout })}><LogOut size={15} />Logout</button></div></>)}
      </section>
    </Page>
  )
}

export function About() {
  const { toast } = useApp()
  const copy = () => navigator.clipboard.writeText(APP.tiktok).then(() => toast('TikTok ID copied', 'success'))
  return (
    <Page title="About Developer" sub="The person behind NovaChat AI.">
      <section className="card profile">
        <div className="big-avatar">MK</div>
        <h2>{APP.developer}</h2><p className="mut">{APP.role}</p>
        <span className="badge">TikTok {APP.tiktok}</span>
        <div className="btns"><a className="btn primary" href={APP.tiktokUrl} target="_blank" rel="noreferrer"><ExternalLink size={15} />Open TikTok</a>
          <button className="btn ghost" onClick={copy}><Copy size={15} />Copy ID</button></div>
      </section>
      <Card title="App information">
        <Row label="App name"><span>{APP.name}</span></Row>
        <Row label="Tagline"><span>{APP.tagline}</span></Row>
        <Row label="Version"><span>{APP.version}</span></Row>
        <Row label="Built with"><span>React, Vite, Markdown</span></Row>
      </Card>
      <p className="credit">Designed and developed by {APP.developer} · {APP.tiktok}</p>
    </Page>
  )
}
