import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Copy, Check } from 'lucide-react'
import { useApp } from '../store'

function CodeBlock({ children }) {
  const { toast } = useApp()
  const [done, setDone] = useState(false)
  const code = children?.props || {}
  const text = String(code.children ?? '').replace(/\n$/, '')
  const lang = /language-(\w+)/.exec(code.className || '')?.[1] || 'code'
  const copy = () => navigator.clipboard.writeText(text).then(() => { setDone(true); toast('Code copied', 'success'); setTimeout(() => setDone(false), 1500) })
  return (
    <div className="code">
      <div className="code-bar"><span>{lang}</span><button onClick={copy}>{done ? <Check size={14} /> : <Copy size={14} />}{done ? 'Copied' : 'Copy'}</button></div>
      <pre><code>{text}</code></pre>
    </div>
  )
}

export default function Markdown({ children }) {
  return <div className="md"><ReactMarkdown remarkPlugins={[remarkGfm]} components={{ pre: CodeBlock, a: (p) => <a {...p} target="_blank" rel="noreferrer" /> }}>{children}</ReactMarkdown></div>
}
