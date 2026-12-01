import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../auth'
import { useLevels } from './Complete'
import AuthShell from './AuthShell'

/** Step 3: waiting for the level representative. Also shows rejected / blocked accounts. */
export default function Pending() {
  const { ready, session, profile, incomplete, refresh, signOut } = useAuth()
  const levels = useLevels()
  const [checking, setChecking] = useState(false)

  if (!ready) return null
  if (!session) return <Navigate to="/signin" replace />
  if (incomplete) return <Navigate to="/complete" replace />
  if (profile?.status === 'approved') return <Navigate to="/" replace />

  const level = levels.find((l) => l.id === profile?.level_id)?.name ?? 'your level'
  const status = profile?.status
  const check = async () => {
    setChecking(true)
    await refresh()
    setChecking(false)
  }

  return (
    <AuthShell step={status === 'pending' ? 3 : undefined}>
      <div className="status-hero">
        <span className={`status-icon ${status}`} aria-hidden="true">
          <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {status === 'pending' ? <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></> : <><circle cx="12" cy="12" r="9" /><path d="M8 8l8 8M16 8l-8 8" /></>}
          </svg>
        </span>
        {status === 'pending' && (
          <>
            <h1 className="h1">Waiting for approval</h1>
            <p className="muted lead">Your request was sent to the <b>{level}</b> representative. You can study as soon as it is approved.</p>
          </>
        )}
        {status === 'rejected' && (
          <>
            <h1 className="h1">Request not approved</h1>
            <p className="muted lead">The {level} representative did not approve this account. If this is a mistake, contact your representative.</p>
          </>
        )}
        {status === 'blocked' && (
          <>
            <h1 className="h1">Account closed</h1>
            <p className="muted lead">This account was closed by the site admin.</p>
          </>
        )}
      </div>

      {status === 'pending' && (
        <ul className="card checklist">
          <li className="done">University email verified</li>
          <li className="done">Password, mobile and level saved</li>
          <li className="wait">Approval by level representative</li>
        </ul>
      )}

      <button className="btn btn-outline" onClick={check} disabled={checking}>{checking ? 'Checking…' : 'Check again'}</button>
      <button className="link-btn center" onClick={() => void signOut()}>Sign out</button>
      {status === 'pending' && <p className="small muted center">After approval, you stay signed in on this device.</p>}
    </AuthShell>
  )
}
