import { useEffect, useState } from 'react'
import { Crown, Check, Receipt, Sparkles } from 'lucide-react'
import { useApp } from '../store'
import { api } from '../lib/api'
import { Page, Card, Row } from './Pages'

const LABELS = { plan: 'Plan', request: 'Request' }
const ROWS = [
  ['Messages per day', l => l.dailyMessages || 'Unlimited'],
  ['AI models', l => (l.premiumModels ? 'Basic + advanced models' : 'Basic models')],
  ['File uploads per day', l => l.dailyUploads || 'Unlimited'],
  ['Maximum file size', l => l.maxFileMB + ' MB'],
  ['Web searches per day', l => l.dailySearches || 'Unlimited'],
  ['Conversation memory', l => `Last ${l.context} messages`],
  ['Chat history, voice, all 7 AI modes', () => <Check size={16} />],
]

function Meter({ label, used, max }) {
  const pct = max ? Math.min(100, (used / max) * 100) : 0
  return (
    <div className="meter"><div><span>{label}</span><b>{used} / {max || 'Unlimited'}</b></div><i><u style={{ width: pct + '%' }} className={pct >= 90 ? 'hot' : ''} /></i></div>
  )
}

export default function Plans() {
  const { sub, isPremium, toast, setDialog, refreshSub } = useApp()
  const [bill, setBill] = useState(null)
  useEffect(() => { api.get('/billing').then(setBill).catch(() => setBill({ events: [] })) }, [sub?.plan, sub?.pendingRequest])
  if (!sub) return <Page title="Plans & Billing" sub="Loading..."><div className="skeleton" /></Page>
  const L = sub.limits, U = sub.usage
  const upgrade = () => setDialog({
    title: 'Upgrade to Premium', confirm: 'Send request',
    text: 'Online payments are not enabled on this server yet. You can send an upgrade request and the administrator will review it. You will see the result here.',
    onConfirm: async () => { try { await api.post('/subscription/request'); await refreshSub(); toast('Upgrade request sent', 'success') } catch (e) { toast(e.message, 'error') } },
  })
  const free = sub.plans.find(p => p.id === 'free'), pro = sub.plans.find(p => p.id === 'pro')
  return (
    <Page title="Plans & Billing" sub="Compare plans, track your usage and see your subscription history.">
      <section className="card status-card">
        <div className="status-head">
          <div className="crown"><Crown size={22} /></div>
          <div><b>{isPremium ? 'Premium plan' : 'Free plan'}</b><small>Status: {sub.status}{sub.since ? ` · since ${new Date(sub.since).toLocaleDateString()}` : ''}</small></div>
          {isPremium ? <span className="badge">Active</span>
            : <button className="btn primary" disabled={sub.pendingRequest} onClick={upgrade}><Sparkles size={15} />{sub.pendingRequest ? 'Request pending' : 'Upgrade to Premium'}</button>}
        </div>
        <Meter label="Messages today" used={U.today} max={L.dailyMessages} />
        <Meter label="File uploads today" used={U.uploads} max={L.dailyUploads} />
        <Meter label="Web searches today" used={U.searches} max={L.dailySearches} />
        {sub.pendingRequest && <p className="hint">Your upgrade request is waiting for administrator approval.</p>}
      </section>

      <div className="plans">
        {[free, pro].map(p => (
          <section key={p.id} className={'card plan' + (p.id === 'pro' ? ' pro' : '') + (sub.plan === p.id ? ' current' : '')}>
            {p.id === 'pro' && <span className="ribbon">Best for power users</span>}
            <h3>{p.label}</h3><p className="hint">{p.tagline}</p>
            <ul>{ROWS.slice(0, 6).map(([k, f]) => <li key={k}><Check size={15} /><span><b>{f(p.limits)}</b> {k.toLowerCase()}</span></li>)}</ul>
            {sub.plan === p.id ? <span className="badge">Your current plan</span>
              : p.id === 'pro' ? <button className="btn primary wide" disabled={sub.pendingRequest} onClick={upgrade}>{sub.pendingRequest ? 'Request pending' : 'Upgrade'}</button> : null}
          </section>))}
      </div>

      <Card title="Plan comparison">
        <div className="tablewrap"><table className="table">
          <thead><tr><th>Feature</th><th>Free</th><th>Premium</th></tr></thead>
          <tbody>{ROWS.map(([k, f]) => <tr key={k}><td>{k}</td><td>{f(free.limits)}</td><td>{f(pro.limits)}</td></tr>)}</tbody>
        </table></div>
      </Card>

      <Card title="Billing history" hint="Payments are not enabled on this server, so no charges are made. Plan changes and requests are listed here.">
        {!bill ? <div className="skeleton" /> : bill.events.length === 0
          ? <div className="empty-hist"><Receipt size={22} /><p>No billing history yet</p></div>
          : <div className="tablewrap"><table className="table">
            <thead><tr><th>Date</th><th>Type</th><th>Details</th><th>Amount</th></tr></thead>
            <tbody>{bill.events.map(e => <tr key={e.id}><td>{new Date(e.ts).toLocaleString()}</td><td>{LABELS[e.type] || e.type}</td><td>{e.detail}</td><td>-</td></tr>)}</tbody>
          </table></div>}
        <Row label="Online payments" sub="Card or wallet billing is not connected."><span className="badge muted">Not enabled</span></Row>
      </Card>
    </Page>
  )
}
