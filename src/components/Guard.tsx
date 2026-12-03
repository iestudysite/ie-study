import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase, type Role } from '../supabase'
import HelpBot from './HelpBot'
import ChallengeHub from './ChallengeHub'

export function Loading() {
  return (
    <main className="page narrow center" aria-busy="true">
      <p className="muted">Loading…</p>
    </main>
  )
}

function NotConfigured() {
  return (
    <main className="page narrow">
      <h1 className="h1">Site not set up yet</h1>
      <p className="muted">
        The sign-in service is not connected. The site admin needs to add VITE_SUPABASE_URL and
        VITE_SUPABASE_ANON_KEY and build again.
      </p>
    </main>
  )
}

/** Every study page: needs a signed-in user with a complete, approved profile. */
export function RequireApproved() {
  const { ready, session, profile, incomplete, preview } = useAuth()
  const loc = useLocation()
  if (!supabase) {
    // Local development without .env.local: open, with a banner. Never in a production build.
    if (import.meta.env.DEV)
      return (
        <>
          <div className="dev-banner">Dev mode: Supabase not configured, sign-in skipped.</div>
          <Outlet />
          <HelpBot />
        </>
      )
    return <NotConfigured />
  }
  if (!ready) return <Loading />
  if (!session) return <Navigate to="/signin" replace state={{ from: loc.pathname + loc.search }} />
  if (incomplete) return <Navigate to="/complete" replace />
  if (profile?.status !== 'approved') return <Navigate to="/pending" replace />
  if (preview)
    return (
      <>
        <div className="preview-banner" role="status">Preview mode: you can open every page, but nothing can be changed.</div>
        <Outlet />
        <HelpBot />
        <ChallengeHub />
      </>
    )
  return (
    <>
      <Outlet />
      <HelpBot />
      <ChallengeHub />
    </>
  )
}

/** Auth pages: need Supabase; hide them from users who are already through. */
export function AuthOnly() {
  const a = useAuth()
  const loc = useLocation()
  if (!supabase) return <NotConfigured />
  if (!a.ready) return <Loading />
  // ?reset=1 (forgot password) keeps an approved user here until a new password is set
  const resetting = new URLSearchParams(loc.search).get('reset') === '1'
  if (!resetting && a.session && !a.incomplete && a.profile?.status === 'approved') return <Navigate to="/" replace />
  return <Outlet />
}

/** Rep / admin pages (inside RequireApproved). The database policies are the real check. */
export function RequireRole({ roles }: { roles: Role[] }) {
  const { profile, preview } = useAuth()
  if (!supabase) return <NotConfigured />
  if (!profile || (!preview && !roles.includes(profile.role))) return <Navigate to="/" replace />
  return <Outlet />
}
