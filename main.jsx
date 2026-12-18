import React from 'react'
import { createRoot } from 'react-dom/client'
import { AppProvider } from './store'
import App from './App'
import './styles.css'
createRoot(document.getElementById('root')).render(<AppProvider><App /></AppProvider>)

// Installable app: register the service worker in production builds only.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
}
