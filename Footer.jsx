import { APP } from '../constants'

// Permanent developer credit, shown in the sidebar, pages, sign-in and the welcome screen.
export default function Footer({ compact }) {
  return (
    <footer className={'credit-foot' + (compact ? ' compact' : '')}>
      <span>Created &amp; Developed by <b>{APP.developer}</b></span>
      <span className="dot">·</span>
      <a href={APP.tiktokUrl} target="_blank" rel="noopener noreferrer">TikTok {APP.tiktok}</a>
      <span className="dot">·</span>
      <span>{APP.copyright}</span>
    </footer>
  )
}
