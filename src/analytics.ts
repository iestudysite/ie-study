// Free, first-party analytics for the admin dashboard (supabase/upgrade-analytics.sql).
// One row per page opened (path, a random id for this tab's visit, seconds on screen).
// Time counts only while the tab is visible and is sent every 30 s and when the tab is hidden.
// Does nothing for the preview account or until the SQL has been run.
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from './auth'
import { supabase } from './supabase'

const PING_MS = 30000

function sessionId(): string {
  try {
    let s = sessionStorage.getItem('ie-study:sid')
    if (!s) {
      s = Math.random().toString(36).slice(2) + Date.now().toString(36)
      sessionStorage.setItem('ie-study:sid', s)
    }
    return s
  } catch {
    return 'nostorage-' + Math.random().toString(36).slice(2)
  }
}

/** Collapse ids so pages group together (e.g. /challenge/<uuid> -> /challenge/:id). */
export function normalizePath(p: string): string {
  return p.replace(/\/challenge\/[0-9a-f-]{20,}/i, '/challenge/:id').replace(/\/+$/, '') || '/'
}

let off = false // SQL not run (function missing): stop trying for this visit

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T | null> {
  if (!supabase || off) return null
  const { data, error } = await supabase.rpc(fn, args)
  if (error) {
    if (/function|schema cache|not exist/i.test(error.message)) off = true
    return null
  }
  return data as T
}

/** Record that a student started an exam (counted on the dashboard). */
export function trackExam(courseId: string) {
  void rpc('track_view', { p_session: sessionId(), p_path: `/c/${courseId}/exam`, p_kind: 'exam' })
}

/** Mounted once in App: records each page and the time spent on it. */
export function usePageTracking() {
  const { pathname } = useLocation()
  const { profile, preview } = useAuth()
  const active = profile?.status === 'approved' && !preview

  useEffect(() => {
    if (!active) return
    let id: number | null = null
    let seconds = 0
    let since = document.visibilityState === 'visible' ? Date.now() : 0
    let stopped = false

    const total = () => seconds + (since ? (Date.now() - since) / 1000 : 0)
    const send = () => {
      if (id !== null) void rpc('track_time', { p_id: id, p_seconds: Math.round(total()) })
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') since = Date.now()
      else {
        seconds = total()
        since = 0
        send()
      }
    }
    void rpc<number>('track_view', { p_session: sessionId(), p_path: normalizePath(pathname) }).then((r) => {
      if (!stopped) id = r
      else if (r !== null) void rpc('track_time', { p_id: r, p_seconds: Math.round(total()) })
    })
    const timer = window.setInterval(() => since && send(), PING_MS)
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', send)
    return () => {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pagehide', send)
      if (total() >= 1) send()
    }
  }, [pathname, active])
}
