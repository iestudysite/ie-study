// Auth state for the whole app: Supabase session + the user's profiles row.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { PROFILE_COLS, supabase, type Profile } from './supabase'
import { startSync, stopSync } from './sync'

interface AuthState {
  /** false until the stored session (and profile) have been read */
  ready: boolean
  session: Session | null
  profile: Profile | null
  /** true when the profile needs name, mobile and level */
  incomplete: boolean
  /** Read-only preview account: sees everything, changes nothing (enforced in the database). */
  preview: boolean
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthState | null>(null)

export function isIncomplete(p: Profile | null): boolean {
  return !p || !p.full_name || !p.phone || !p.level_id
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!supabase)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [preview, setPreview] = useState(false)

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!supabase || !s) {
      setProfile(null)
      setPreview(false)
      return
    }
    // a network blip must not look like "no profile" (that sends the student to /complete)
    let res = await supabase.from('profiles').select(PROFILE_COLS).eq('id', s.user.id).maybeSingle()
    for (let i = 0; res.error && i < 3; i++) {
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)))
      res = await supabase.from('profiles').select(PROFILE_COLS).eq('id', s.user.id).maybeSingle()
    }
    const data = res.data
    const pv = await supabase.rpc('is_preview')
    setPreview(pv.data === true) // false when the preview SQL step was not run
    setProfile((data as Profile | null) ?? null)
  }, [])

  useEffect(() => {
    if (!supabase) return
    let alive = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return
      setSession(data.session)
      await loadProfile(data.session)
      if (alive) setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'INITIAL_SESSION') return
      setSession(s)
      // token refreshes keep the same user: no need to reload the profile
      if (event !== 'TOKEN_REFRESHED') {
        // run outside the auth callback (Supabase advises against awaiting inside it)
        setTimeout(() => void loadProfile(s), 0)
      }
    })
    return () => {
      alive = false
      sub.subscription.unsubscribe()
    }
  }, [loadProfile])

  const refresh = useCallback(async () => {
    if (!supabase) return
    const { data } = await supabase.auth.getSession()
    setSession(data.session)
    await loadProfile(data.session)
  }, [loadProfile])

  const signOut = useCallback(async () => {
    if (!supabase) return
    await stopSync() // saves unsaved answers first
    await supabase.auth.signOut()
    setSession(null)
    setProfile(null)
    setPreview(false)
  }, [])

  // progress sync runs only for approved accounts (the progress table policy requires it)
  // the preview account keeps its answers on its own device only (the database refuses its writes)
  const syncId = profile?.status === 'approved' && !preview ? profile.id : null
  useEffect(() => {
    if (syncId) startSync(syncId)
    else void stopSync()
  }, [syncId])

  return (
    <Ctx.Provider value={{ ready, session, profile, incomplete: isIncomplete(profile), preview, refresh, signOut }}>
      {children}
    </Ctx.Provider>
  )
}

export function useAuth(): AuthState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}
