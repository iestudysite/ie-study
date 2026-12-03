// Level announcements posted by reps (and admins). Stored in public.announcements.
import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export interface Announcement {
  id: string
  level_id: number | null
  author_id: string
  author_name: string | null
  title: string
  body: string
  created_at: string
}

export const ANN_COLS = 'id, level_id, author_id, author_name, title, body, created_at'
export const MAX_TITLE = 120
export const MAX_BODY = 2000

/** A missing table means the SQL step was not run yet. */
export function setupMissing(message: string | undefined): boolean {
  const m = (message ?? '').toLowerCase()
  return m.includes('does not exist') || m.includes('schema cache') || m.includes('could not find')
}

const SEEN = (uid: string) => `ie-study:u:${uid}:ann-seen`
export function lastSeen(uid: string): string {
  try {
    return localStorage.getItem(SEEN(uid)) ?? ''
  } catch {
    return ''
  }
}
export function markSeen(uid: string, iso: string) {
  try {
    if (iso > lastSeen(uid)) localStorage.setItem(SEEN(uid), iso)
  } catch {
    /* ignore */
  }
}

/** Newest announcement for the home tile, and how many are new since the last visit. */
export function useLatest(uid: string | undefined): { latest: Announcement | null; fresh: number; rows: Announcement[] | null } {
  const [state, setState] = useState<{ latest: Announcement | null; fresh: number; rows: Announcement[] | null }>({ latest: null, fresh: 0, rows: null })
  useEffect(() => {
    if (!supabase || !uid) return
    let alive = true
    supabase
      .from('announcements')
      .select(ANN_COLS)
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data }) => {
        if (!alive) return
        const rows = (data as Announcement[] | null) ?? []
        const seen = lastSeen(uid)
        setState({ rows, latest: rows[0] ?? null, fresh: rows.filter((r) => r.created_at > seen && r.author_id !== uid).length })
      })
    return () => {
      alive = false
    }
  }, [uid])
  return state
}
