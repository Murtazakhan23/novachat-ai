// Storage layer. Part 1 = localStorage. Part 2: swap these functions for a database/API
// (keep the same get/set/remove interface and the rest of the app does not change).
const P = 'novachat:'
export const repo = {
  get(key, fallback) { try { const v = localStorage.getItem(P + key); return v ? JSON.parse(v) : fallback } catch { return fallback } },
  set(key, value) { try { localStorage.setItem(P + key, JSON.stringify(value)) } catch { /* storage full */ } },
  remove(key) { try { localStorage.removeItem(P + key) } catch { /* ignore */ } },
}
