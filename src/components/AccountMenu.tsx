import { Link } from 'react-router-dom'
import { useAuth } from '../auth'

/** Signed-in user's name and a sign-out button (top of Home). */
export default function AccountMenu() {
  const { profile, signOut, preview } = useAuth()
  if (!profile) return null
  const first = (profile.full_name ?? profile.email).split(/[\s@]/)[0]
  return (
    <div className="account">
      {(profile.role === 'rep' || preview) && <Link to="/rep" className="btn-small">Requests</Link>}
      {(profile.role === 'admin' || preview) && <Link to="/admin" className="btn-small">Admin</Link>}
      <span className="account-name" title={profile.email}>{first}</span>
      <button type="button" className="btn-small" onClick={() => void signOut()}>Sign out</button>
    </div>
  )
}
