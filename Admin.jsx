import { useEffect, useState, useCallback } from 'react'
import { Users, Activity, MessageSquare, Zap, Crown, Ban, FileUp, AlertTriangle, UserPlus, Search, ShieldCheck } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../store'
import { Page, Card, Row, Toggle, Seg } from './Pages'

const Stat = ({ icon: I, label, value, hint }) => <div className="stat"><I size={18} /><b>{value}</b><span>{label}</span>{hint && <small>{hint}</small>}</div>
const ago = (t) => { if (!t) return 'never'; const m = Math.floor((Date.now() - t) / 6e4); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.floor(m / 60) + ' h ago' : Math.floor(m / 1440) + ' d ago' }

function Overview() {
  const { toast } = useApp()
  const [o, setO] = useState(null)
  useEffect(() => { api.get('/admin/overview').then(setO).catch(e => toast(e.message, 'error')) }, [])
  if (!o) return <div className="skeleton tall" />
  const max = Math.max(1, ...o.series.map(d => d.n)), mm = Math.max(1, ...o.byModel.map(m => m.n))
  return (
    <>
      <div className="stat-grid">
        <Stat icon={Users} label="Total users" value={o.users.total} hint={`${o.users.new7d} new this week`} />
        <Stat icon={Activity} label="Active users (7 days)" value={o.users.active7d} hint={`${o.users.activeToday} today`} />
        <Stat icon={MessageSquare} label="Conversations" value={o.chats} />
        <Stat icon={Zap} label="Messages sent" value={o.messages.total} hint={`${o.messages.today} in 24 h`} />
        <Stat icon={Crown} label="Premium users" value={o.plans.pro || 0} hint={o.pendingRequests ? `${o.pendingRequests} request(s) waiting` : null} />
        <Stat icon={Ban} label="Suspended" value={o.users.suspended} />
        <Stat icon={FileUp} label="Files uploaded" value={o.uploads} />
        <Stat icon={AlertTriangle} label="AI errors (7 days)" value={o.messages.errors7d} hint={`${o.messages.aiReplies} successful replies`} />
      </div>
      <Card title="Messages per day (last 14 days)">
        <div className="bars">{o.series.map(d => <div key={d.d} title={`${d.d}: ${d.n}`}><em>{d.n || ''}</em><u style={{ height: Math.max(3, (d.n / max) * 100) + '%' }} /><small>{d.d.slice(8)}</small></div>)}</div>
      </Card>
      <div className="two">
        <Card title="AI usage by model">
          {o.byModel.length === 0 ? <p className="hint">No AI replies yet.</p> : o.byModel.map(m => <div className="hbar" key={m.provider + m.model}><span>{m.model}</span><i><u style={{ width: (m.n / mm) * 100 + '%' }} /></i><b>{m.n}</b></div>)}
        </Card>
        <Card title="Most active users (7 days)">
          {o.topUsers.length === 0 ? <p className="hint">No activity yet.</p> : o.topUsers.map(u => <Row key={u.id} label={u.name} sub={u.email}><b>{u.n} msgs</b></Row>)}
        </Card>
      </div>
    </>
  )
}

function UsersTab() {
  const { user, toast, setDialog } = useApp()
  const [q, setQ] = useState(''), [page, setPage] = useState(1), [d, setD] = useState(null)
  const load = useCallback(() => api.get(`/admin/users?q=${encodeURIComponent(q)}&page=${page}`).then(setD).catch(e => toast(e.message, 'error')), [q, page])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])
  const patch = async (u, body, msg) => { try { await api.patch('/admin/users/' + u.id, body); toast(msg || 'User updated', 'success'); load() } catch (e) { toast(e.message, 'error') } }
  const toggle = (u) => {
    const to = u.status === 'suspended' ? 'active' : 'suspended'
    setDialog({ title: to === 'suspended' ? 'Suspend this account?' : 'Activate this account?', text: to === 'suspended' ? `${u.email} will be signed out and unable to log in until reactivated.` : `${u.email} will be able to log in again.`, confirm: to === 'suspended' ? 'Suspend' : 'Activate', danger: to === 'suspended', onConfirm: () => patch(u, { status: to }, to === 'suspended' ? 'Account suspended' : 'Account activated') })
  }
  return (
    <>
      <label className="search wide-search"><Search size={15} /><input placeholder="Search users by name or email" value={q} onChange={e => { setQ(e.target.value); setPage(1) }} /></label>
      {!d ? <div className="skeleton tall" /> : (
        <div className="card tablewrap"><table className="table users">
          <thead><tr><th>User</th><th>Plan</th><th>Role</th><th>Usage</th><th>Last active</th><th>Status</th></tr></thead>
          <tbody>{d.users.map(u => (
            <tr key={u.id}>
              <td><b>{u.name}</b><small>{u.email}{!u.emailVerified && ' (unverified)'}</small></td>
              <td><select className="field sel sm" value={u.plan} onChange={e => patch(u, { plan: e.target.value }, 'Plan updated')}><option value="free">Free</option><option value="pro">Premium</option></select></td>
              <td><select className="field sel sm" value={u.role} disabled={u.id === user.id} onChange={e => patch(u, { role: e.target.value }, 'Role updated')}><option value="user">User</option><option value="admin">Admin</option></select></td>
              <td>{u.chats} chats<small>{u.messages} messages</small></td>
              <td>{ago(u.lastActive)}</td>
              <td><button className={'btn sm ' + (u.status === 'suspended' ? 'primary' : 'ghost')} disabled={u.id === user.id} onClick={() => toggle(u)}>{u.status === 'suspended' ? 'Activate' : 'Suspend'}</button>{u.status === 'suspended' && <small className="red">Suspended</small>}</td>
            </tr>))}
            {d.users.length === 0 && <tr><td colSpan="6" className="mut">No users found.</td></tr>}
          </tbody>
        </table></div>)}
      {d && d.pages > 1 && <div className="pager"><button className="btn ghost sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {d.page} of {d.pages} ({d.total} users)</span><button className="btn ghost sm" disabled={page >= d.pages} onClick={() => setPage(page + 1)}>Next</button></div>}
    </>
  )
}

function Requests() {
  const { toast } = useApp()
  const [r, setR] = useState(null)
  const load = () => api.get('/admin/requests').then(d => setR(d.requests)).catch(e => toast(e.message, 'error'))
  useEffect(() => { load() }, [])
  const act = async (id, action) => { try { await api.patch('/admin/requests/' + id, { action }); toast(action === 'approve' ? 'Premium activated' : 'Request declined', 'success'); load() } catch (e) { toast(e.message, 'error') } }
  return (
    <Card title="Premium upgrade requests" hint="Payments are not integrated, so upgrades are approved manually here.">
      {!r ? <div className="skeleton" /> : r.length === 0 ? <p className="hint">No pending requests.</p> : r.map(x => (
        <Row key={x.id} label={x.name} sub={`${x.email} · ${ago(x.createdAt)}`}>
          <span className="btns"><button className="btn primary sm" onClick={() => act(x.id, 'approve')}>Approve</button><button className="btn ghost sm" onClick={() => act(x.id, 'decline')}>Decline</button></span>
        </Row>))}
    </Card>
  )
}

const FIELDS = [['freeDailyMessages', 'Free: messages per day'], ['premiumDailyMessages', 'Premium: messages per day'], ['freeDailyUploads', 'Free: uploads per day'], ['premiumDailyUploads', 'Premium: uploads per day'], ['freeDailySearches', 'Free: web searches per day'], ['premiumDailySearches', 'Premium: web searches per day'], ['freeContext', 'Free: conversation memory (messages)'], ['premiumContext', 'Premium: conversation memory (messages)']]
function AppSettings() {
  const { toast } = useApp()
  const [s, setS] = useState(null)
  useEffect(() => { api.get('/admin/settings').then(d => setS(d.settings)).catch(e => toast(e.message, 'error')) }, [])
  if (!s) return <div className="skeleton tall" />
  const save = async () => { try { setS((await api.put('/admin/settings', s)).settings); toast('App settings saved', 'success') } catch (e) { toast(e.message, 'error') } }
  return (
    <Card title="App settings" hint="Limits apply to everyone on the plan. Use 0 for unlimited.">
      {FIELDS.map(([k, l]) => <Row key={k} label={l}><input className="field num" type="number" min="0" value={s[k]} onChange={e => setS({ ...s, [k]: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} /></Row>)}
      <Row label="Allow new sign-ups" sub="Turn off to close registration."><Toggle label="Allow sign-ups" on={s.allowSignups} onChange={v => setS({ ...s, allowSignups: v })} /></Row>
      <Row label=""><button className="btn primary" onClick={save}>Save settings</button></Row>
    </Card>
  )
}

function Log() {
  const [l, setL] = useState(null)
  useEffect(() => { api.get('/admin/log').then(d => setL(d.log)).catch(() => setL([])) }, [])
  return (
    <Card title="Admin activity log">
      {!l ? <div className="skeleton" /> : l.length === 0 ? <p className="hint">Nothing logged yet.</p> : l.map(e => <Row key={e.id} label={e.action.replace(/_/g, ' ')} sub={`${e.admin || 'admin'} · ${new Date(e.ts).toLocaleString()}`}><small>{[e.target, e.detail].filter(Boolean).join(' · ')}</small></Row>)}
    </Card>
  )
}

export default function Admin() {
  const { user } = useApp()
  const [tab, setTab] = useState('overview')
  if (user.role !== 'admin') return <Page title="Admin Dashboard" sub="Access denied."><p className="hint">You do not have permission to view this page.</p></Page>
  return (
    <Page title="Admin Dashboard" sub="Monitor usage and manage users. Only aggregate numbers are shown, never chat content.">
      <div className="tabs"><Seg value={tab} onChange={setTab} options={[['overview', 'Overview', ShieldCheck], ['users', 'Users', Users], ['requests', 'Requests', Crown], ['settings', 'App settings'], ['log', 'Activity']]} /></div>
      <div key={tab} className="view">
        {tab === 'overview' && <Overview />}{tab === 'users' && <UsersTab />}{tab === 'requests' && <Requests />}{tab === 'settings' && <AppSettings />}{tab === 'log' && <Log />}
      </div>
    </Page>
  )
}
