import { useState, useEffect } from 'react'
import { CheckCircle2, AlertTriangle, Info } from 'lucide-react'
import { useApp } from '../store'

export function Toasts() {
  const { toasts } = useApp()
  const Icon = { success: CheckCircle2, error: AlertTriangle, info: Info }
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map(t => { const I = Icon[t.type] || Info; return <div key={t.id} className={'toast ' + t.type}><I size={16} />{t.msg}</div> })}
    </div>
  )
}

// dialog = { title, text, input?, value?, confirm, danger?, onConfirm(value) }
export function Dialog() {
  const { dialog, setDialog } = useApp()
  const [val, setVal] = useState('')
  useEffect(() => { setVal(dialog?.value || '') }, [dialog])
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && setDialog(null)
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [setDialog])
  if (!dialog) return null
  const ok = () => { dialog.onConfirm?.(val); setDialog(null) }
  return (
    <div className="modal-wrap" onMouseDown={() => setDialog(null)}>
      <div className="modal" role="dialog" aria-modal="true" onMouseDown={e => e.stopPropagation()}>
        <h3>{dialog.title}</h3>
        {dialog.image && <img className="dlg-img" src={dialog.image} alt="" />}
        {dialog.text && <p className={dialog.pre ? 'pre' : ''}>{dialog.text}</p>}
        {dialog.input && <input autoFocus className="field" value={val} onChange={e => setVal(e.target.value)} onKeyDown={e => e.key === 'Enter' && ok()} />}
        <div className="modal-actions">
          {!dialog.hideCancel && <button className="btn ghost" onClick={() => setDialog(null)}>Cancel</button>}
          <button className={'btn ' + (dialog.danger ? 'danger' : 'primary')} onClick={ok}>{dialog.confirm || 'Confirm'}</button>
        </div>
      </div>
    </div>
  )
}
