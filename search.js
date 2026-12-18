// Web search: Tavily when TAVILY_API_KEY is set, otherwise a best-effort DuckDuckGo HTML lookup.
const clean = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim()
const http = (u) => /^https?:\/\//i.test(u)

export async function webSearch(query) {
  const q = query.slice(0, 300)
  if (process.env.TAVILY_API_KEY) {
    const r = await fetch('https://api.tavily.com/search', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
      body: JSON.stringify({ query: q, max_results: 5 }),
    })
    if (!r.ok) throw new Error(`Search service returned ${r.status}`)
    const j = await r.json()
    return (j.results || []).filter(x => http(x.url)).map(x => ({ title: clean(x.title || x.url), url: x.url, snippet: clean(x.content || '').slice(0, 500) }))
  }
  const r = await fetch('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q), { headers: { 'User-Agent': 'Mozilla/5.0 NovaChatAI' }, signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw new Error(`Search service returned ${r.status}`)
  const html = await r.text(), out = []
  const re = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g
  for (let m; (m = re.exec(html)) && out.length < 5;) {
    let url = m[1].replace(/&amp;/g, '&')
    try { url = new URL(url, 'https://duckduckgo.com').searchParams.get('uddg') || url } catch { /* keep */ }
    if (http(url)) out.push({ title: clean(m[2]), url, snippet: clean(m[3]).slice(0, 500) })
  }
  if (!out.length) throw new Error('No results found or the search service blocked the request')
  return out
}
