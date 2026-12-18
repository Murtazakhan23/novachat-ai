import { useState, useEffect, lazy, Suspense } from 'react'
import { MessageSquare, History, User, Settings as Cog, WifiOff, MailWarning, CloudOff } from 'lucide-react'
import { useApp } from './store'
import { api } from './lib/api'
import Sidebar from './components/Sidebar'
import Chat from './components/Chat'
import AuthPage from './components/AuthPage'
import Plans from './components/Plans'
import { Settings, Profile, About } from './components/Pages'
import { Toasts, Dialog } from './components/Overlays'
import Logo from './components/Logo'

const Admin = lazy(() => import('./components/Admin')) // loaded only for admins

export default function App() {
  const a = useApp()
  const [ready, setReady] = useState(false)
  useEffect(() => { const t = setTimeout(() => setReady(true), 500); return () => clearTimeout(t) }, [])
  useEffect(() => { document.body.classList.toggle('noscroll', a.drawer) }, [a.drawer])
  if (!ready || !a.authReady) return <div className="splash"><Logo size={64} /><b>NovaChat AI</b><small>A New Light in AI Conversations</small><div className="dots"><i /><i /><i /></div></div>
  if (a.offline) return (
    <div className="splash"><WifiOff size={40} /><b>Cannot reach the server</b><small>Make sure the backend is running and your connection is working.</small>
      <button className="btn primary" onClick={() => location.reload()}>Try again</button></div>)
  if (!a.user) return <><AuthPage /><Toasts /><Dialog /></>
  const tab = (id, I, label, on) => <button className={a.view === id && !a.drawer ? 'on' : ''} onClick={on}><I size={20} />{label}</button>
  const resend = () => api.post('/auth/resend-verification').then(() => a.toast('Verification email sent', 'success')).catch(e => a.toast(e.message, 'error'))
  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        {!a.online && <div className="banner off"><CloudOff size={16} />You are offline. Messages cannot be sent until you reconnect.</div>}
        {!a.user.emailVerified && <div className="banner"><MailWarning size={16} />Please verify your email address.<button onClick={resend}>Resend link</button></div>}
        <div key={a.view} className="view fill">
          {a.view === 'chat' && <Chat />}
          {a.view === 'settings' && <Settings />}
          {a.view === 'profile' && <Profile />}
          {a.view === 'plans' && <Plans />}
          {a.view === 'about' && <About />}
          {a.view === 'admin' && a.user.role === 'admin' && <Suspense fallback={<div className="loading"><div className="dots"><i /><i /><i /></div></div>}><Admin /></Suspense>}
        </div>
      </main>
      <nav className="bottomnav">
        {tab('chat', MessageSquare, 'Chat', () => a.setView('chat'))}
        <button className={a.drawer ? 'on' : ''} onClick={() => a.setDrawer(true)}><History size={20} />History</button>
        {tab('profile', User, 'Profile', () => a.setView('profile'))}
        {tab('settings', Cog, 'Settings', () => a.setView('settings'))}
      </nav>
      <Toasts /><Dialog />
    </div>
  )
}
