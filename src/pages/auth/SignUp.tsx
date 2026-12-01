import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth'
import { ALLOWED_DOMAIN, friendlyError, supabase } from '../../supabase'
import AuthShell from './AuthShell'

const WAIT = 60 // seconds before a new code can be sent

/** Step 1: prove the university email with a one-time code. With ?reset=1 it signs in an existing user. */
export default function SignUp() {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const reset = params.get('reset') === '1'
  const { refresh } = useAuth()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [left, setLeft] = useState(0)

  useEffect(() => {
    if (left <= 0) return
    const t = window.setTimeout(() => setLeft(left - 1), 1000)
    return () => window.clearTimeout(t)
  }, [left])

  const clean = email.trim().toLowerCase()

  const send = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!supabase) return
    if (!clean.endsWith('@' + ALLOWED_DOMAIN)) {
      setError(`Use your university email (…@${ALLOWED_DOMAIN}).`)
      return
    }
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.signInWithOtp({ email: clean, options: { shouldCreateUser: !reset } })
    setBusy(false)
    if (error) {
      setError(friendlyError(error.message))
      return
    }
    setSent(true)
    setLeft(WAIT)
  }

  const verify = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.verifyOtp({ email: clean, token: code.trim(), type: 'email' })
    if (error) {
      setBusy(false)
      setError(friendlyError(error.message))
      return
    }
    await refresh()
    nav(reset ? '/complete?reset=1' : '/complete', { replace: true })
  }

  return (
    <AuthShell step={reset ? undefined : 1}>
      <div>
        <h1 className="h1">{reset ? 'Sign in with a code' : 'Create your account'}</h1>
        <p className="muted lead">
          {reset
            ? 'We email you a code. After that you can set a new password.'
            : 'Step 1 of 3. We email a code to your university email to check it is yours.'}
        </p>
      </div>

      {!sent ? (
        <form className="card form" onSubmit={send}>
          <label className="label" htmlFor="em">University email</label>
          <input
            id="em"
            className="input"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder={`445xxxxxx@${ALLOWED_DOMAIN}`}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send code'}</button>
        </form>
      ) : (
        <form className="card form" onSubmit={verify}>
          <p className="small">Code sent to <b>{clean}</b>. Check your inbox and junk folder.</p>
          <label className="label" htmlFor="code">Code from your email</label>
          <input
            id="code"
            className="input code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6,10}"
            maxLength={10}
            required
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn btn-primary" disabled={busy || code.length < 6}>{busy ? 'Checking…' : 'Verify email'}</button>
          <span className="small muted center">
            Didn't get it?{' '}
            {left > 0 ? `Send a new code in ${left}s` : <button type="button" className="link-btn" onClick={() => send()}>Send a new code</button>}
            {' · '}
            <button type="button" className="link-btn" onClick={() => { setSent(false); setCode(''); setError('') }}>Change email</button>
          </span>
        </form>
      )}

      {!reset && (
        <div className="note">After sign-up, your level representative approves your account.</div>
      )}
      <p className="small muted center">
        Already approved? <Link to="/signin">Sign in with password</Link>
      </p>
    </AuthShell>
  )
}
