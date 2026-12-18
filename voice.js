// Browser speech features: speech recognition (voice input) and speech synthesis (read aloud).
const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)
export const voiceSupport = { stt: !!SR, tts: typeof window !== 'undefined' && 'speechSynthesis' in window }
export const LANG_CODES = { English: 'en-US', Urdu: 'ur-PK', Hindi: 'hi-IN', Arabic: 'ar-SA', Spanish: 'es-ES', French: 'fr-FR', German: 'de-DE', Turkish: 'tr-TR', Chinese: 'zh-CN' }

export function micErrorMessage(code) {
  return ({
    'not-allowed': 'Microphone access was blocked. Allow the microphone for this site in your browser settings, then try again.',
    'service-not-allowed': 'Voice input is not allowed in this browser. Allow the microphone in the site settings.',
    'audio-capture': 'No microphone was found. Connect one and try again.',
    'no-speech': 'No speech heard. Tap the microphone and speak.',
    network: 'Voice input needs an internet connection.',
  })[code] || 'Voice input failed. Please try again.'
}
export function listen({ lang, onText, onEnd, onError }) {
  const r = new SR()
  r.lang = lang; r.interimResults = true; r.continuous = false
  r.onresult = (e) => onText([...e.results].map(x => x[0].transcript).join(''))
  r.onerror = (e) => onError(e.error)
  r.onend = onEnd
  r.start()
  return r
}
export function stopSpeak() { if (voiceSupport.tts) window.speechSynthesis.cancel() }
export function speak(text, { voiceURI, rate, lang, onEnd }) {
  if (!voiceSupport.tts) return false
  stopSpeak()
  const clean = text.replace(/```[\s\S]*?```/g, ' (code block) ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_#`>|~]/g, '')
  const u = new SpeechSynthesisUtterance(clean)
  const v = window.speechSynthesis.getVoices().find(x => x.voiceURI === voiceURI)
  if (v) u.voice = v
  u.lang = v?.lang || lang; u.rate = rate || 1
  u.onend = u.onerror = () => onEnd?.()
  window.speechSynthesis.speak(u)
  return true
}
