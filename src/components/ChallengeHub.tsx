import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { dismissToast, startChallenges, useChallengeStore } from '../challenge'

/** Keeps the challenge list live (Realtime) and shows a toast when the other student acts. */
export default function ChallengeHub() {
  const { profile } = useAuth()
  const uid = profile?.id
  const { toasts } = useChallengeStore()
  useEffect(() => {
    if (uid) startChallenges(uid)
  }, [uid])
  if (!toasts.length) return null
  return (
    <div className="ch-toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.key} className="ch-toast">
          <span className="ch-toast-bolt" aria-hidden="true">⚡</span>
          <span className="grow" dir="auto">{t.text}</span>
          <Link to={t.to} onClick={() => dismissToast(t.key)}>{t.action}</Link>
          <button type="button" aria-label="Close" onClick={() => dismissToast(t.key)}>×</button>
        </div>
      ))}
    </div>
  )
}
