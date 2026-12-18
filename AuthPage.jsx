import { useState, useEffect, useRef } from 'react'
import { api } from '../lib/api'
import { useApp } from '../store'
import Logo from './Logo'
import Footer from './Footer'

const TITLES = { login: 'Welcome back', signup: 'Create your account', forgot: 'Forgot password', reset: 'Choose a new password' }

export default function AuthPage() {
  const { signIn, config, toast } = useApp()
  const token = new URLSearchParams(location.search).get('reset')
  const [mode, setMode] = useState(token ? 'reset' : 'login')
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const [err, setErr] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const g = useRef(null)
  const go = (m) => { setMode(m); setErr(''); setInfo('') }

  useEffect(() => {
    if (!config?.googleClientId || !['login', 'signup'].includes(mode)) return
    const init = () => {
      if (!window.google || !g.current) return
      window.google.accounts.id.initialize({ client_id: config.googleClientId, callback: async (r) => {
        try { const d = await api.post('/auth/google', { credential: r.credential }); signIn(d.user) } catch (e) { setErr(e.message) }
      } })
      window.google.accounts.id.renderButton(g.current, { theme: 'filled_black', size: 'large', width: 320, text: 'continue_with' })
    }
    if (window.google) init()
    else { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = init; document.head.appendChild(s) }
  }, [config, mode])

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setInfo(''); setBusy(true)
    try {
      if (mode === 'login') signIn((await api.post('/auth/login', { email: f.email, password: f.password })).user)
      else if (mode === 'signup') { signIn((await api.post('/auth/signup', f)).user); toast('Account created. Check your email to verify it.', 'success') }
      else if (mode === 'forgot') { await api.post('/auth/forgot-password', { email: f.email }); setInfo('If that email has an account, a reset link is on its way.') }
      else { await api.post('/auth/reset-password', { token, password: f.password }); history.replaceState(null, '', '/'); setMode('login'); setInfo('Password updated. You can log in now.') }
    } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value })

  return (
    <div className="auth-wrap">
      <form className="card auth" onSubmit={submit}>
        <div className="auth-logo"><Logo size={46} /><h1>NovaChat AI</h1><p className="tag">A New Light in AI Conversations</p></div>
        <h2>{TITLES[mode]}</h2>
        {mode === 'signup' && <input className="field" placeholder="Your name" autoComplete="name" required value={f.name} onChange={up('name')} />}
        {mode !== 'reset' && <input className="field" type="email" placeholder="Email" autoComplete="email" required value={f.email} onChange={up('email')} />}
        {mode !== 'forgot' && <input className="field" type="password" placeholder={mode === 'reset' ? 'New password' : 'Password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required value={f.password} onChange={up('password')} />}
        {mode !== 'login' && mode !== 'forgot' && <small className="mut">At least 8 characters, with a letter and a number.</small>}
        {err && <div className="form-err" role="alert">{err}</div>}
        {info && <div className="form-ok" role="status">{info}</div>}
        <button className="btn primary wide" disabled={busy}>{busy ? 'Please wait...' : { login: 'Log in', signup: 'Sign up', forgot: 'Send reset link', reset: 'Update password' }[mode]}</button>
        {config?.googleClientId && ['login', 'signup'].includes(mode) && <><div className="or"><span>or</span></div><div ref={g} className="g-btn" /></>}
        <div className="auth-links">
          {mode === 'login' && <><button type="button" onClick={() => go('forgot')}>Forgot password?</button><button type="button" onClick={() => go('signup')}>Create account</button></>}
          {mode !== 'login' && <button type="button" onClick={() => go('login')}>Back to log in</button>}
        </div>
      </form>
      <Footer />
    </div>
  )
}
