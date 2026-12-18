import { useState, useMemo, useEffect } from 'react'
import { Plus, Search, Pin, PinOff, Pencil, Trash2, Settings, User, Info, LogOut, MessageSquare, X, PanelLeftClose, Crown, ShieldCheck, Download } from 'lucide-react'
import { useApp } from '../store'
import Logo from './Logo'
import Footer from './Footer'

export default function Sidebar() {
  const a = useApp()
  const [q, setQ] = useState('')
  const [ids, setIds] = useState(null)
  useEffect(() => {
    const s = q.trim()
    if (!s) { setIds(null); return }
    const t = setTimeout(() => a.searchChats(s).then(setIds).catch(() => setIds([])), 250)
    return () => clearTimeout(t)
  }, [q])
  const list = useMemo(() => [...a.chats].sort((x, y) => y.updatedAt - x.updatedAt).filter(c => !ids || ids.includes(c.id)), [a.chats, ids])
  const pinned = list.filter(c => c.pinned), recent = list.filter(c => !c.pinned)

  const rename = (c) => a.setDialog({ title: 'Rename chat', input: true, value: c.title, confirm: 'Save', onConfirm: v => { a.renameChat(c.id, v); a.toast('Chat renamed', 'success') } })
  const del = (c) => a.setDialog({ title: 'Delete this chat?', text: `"${c.title}" will be permanently deleted. This cannot be undone.`, confirm: 'Delete', danger: true, onConfirm: () => a.deleteChat(c.id) })
  const logout = () => a.setDialog({ title: 'Log out?', text: 'You will need to log in again to see your chats.', confirm: 'Log out', onConfirm: () => a.logout() })

  const Item = ({ c }) => (
    <div className={'chat-item' + (c.id === a.activeId && a.view === 'chat' ? ' active' : '')}>
      <button className="chat-open" onClick={() => a.openChat(c.id)} title={c.title}><MessageSquare size={15} /><span>{c.title}</span></button>
      <span className="chat-acts">
        <button aria-label="Pin chat" onClick={() => a.pinChat(c.id)}>{c.pinned ? <PinOff size={14} /> : <Pin size={14} />}</button>
        <button aria-label="Rename chat" onClick={() => rename(c)}><Pencil size={14} /></button>
        <button aria-label="Delete chat" onClick={() => del(c)}><Trash2 size={14} /></button>
      </span>
    </div>
  )
  const nav = (id, Icon, label) => <button className={'nav' + (a.view === id ? ' active' : '')} onClick={() => a.setView(id)}><Icon size={17} />{label}</button>

  return (
    <>
      {a.drawer && <div className="scrim" onClick={() => a.setDrawer(false)} />}
      <aside className={'side' + (a.collapsed ? ' collapsed' : '') + (a.drawer ? ' open' : '')}>
        <div className="side-top">
          <div className="brand"><Logo size={30} /><strong>NovaChat AI</strong></div>
          <button className="icon-btn desk-only" aria-label="Collapse sidebar" onClick={() => a.setCollapsed(true)}><PanelLeftClose size={18} /></button>
          <button className="icon-btn mob-only" aria-label="Close menu" onClick={() => a.setDrawer(false)}><X size={18} /></button>
        </div>
        <button className="btn primary wide" onClick={a.newChat}><Plus size={17} />New Chat</button>
        <label className="search"><Search size={15} /><input placeholder="Search chats" value={q} onChange={e => setQ(e.target.value)} />{q && <button aria-label="Clear search" onClick={() => setQ('')}><X size={14} /></button>}</label>
        <div className="history">
          <div className="sec-title">Chat History</div>
          {a.chats.length === 0 && <div className="empty-hist"><MessageSquare size={22} /><p>No chats yet</p><small>Start a conversation and it will appear here.</small></div>}
          {a.chats.length > 0 && list.length === 0 && <div className="empty-hist"><Search size={22} /><p>No matches</p><small>Try a different word.</small></div>}
          {pinned.length > 0 && <><div className="sub-title">Pinned Chats</div>{pinned.map(c => <Item key={c.id} c={c} />)}</>}
          {recent.length > 0 && <><div className="sub-title">Recent Chats</div>{recent.map(c => <Item key={c.id} c={c} />)}</>}
        </div>
        <div className="side-foot">
          <button className="plan-chip" onClick={() => a.setView('plans')}>
            <Crown size={15} /><span>{a.isPremium ? 'Premium plan' : 'Free plan'}</span>
            <small>{a.sub ? `${a.sub.usage.today}/${a.sub.limits.dailyMessages || 'unlimited'} today` : ''}</small>
          </button>
          {nav('settings', Settings, 'Settings')}
          {nav('profile', User, 'My Profile')}
          {nav('plans', Crown, 'Plans & Billing')}
          {a.user?.role === 'admin' && nav('admin', ShieldCheck, 'Admin Dashboard')}
          {nav('about', Info, 'About Developer')}
          {a.canInstall && <button className="nav" onClick={a.install}><Download size={17} />Install app</button>}
          <button className="nav logout" onClick={logout}><LogOut size={17} />Logout</button>
          <Footer compact />
        </div>
      </aside>
    </>
  )
}
