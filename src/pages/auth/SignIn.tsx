import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth'
import { friendlyError, supabase } from '../../supabase'
import AuthShell from './AuthShell'

export default function SignIn() {
  const nav = useNavigate()
  const loc = useLocation()
  const { refresh } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const from = (loc.state as { from?: string } | null)?.from ?? '/'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
    if (error) {
      setError(friendlyError(error.message))
      setBusy(false)
      return
    }
    await refresh()
    nav(from, { replace: true })
  }

  return (
    <AuthShell>
      <div>
        <h1 className="h1 big">Study every IE course in one place</h1>
        <p className="muted lead">Past exam questions with solutions, organised by exam and lecture. For IE students only.</p>
      </div>
      <form className="card form" onSubmit={submit}>
        <label className="label" htmlFor="em">University email</label>
        <input id="em" className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="label" htmlFor="pw">Password</label>
        <input id="pw" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <Link to="/signup?reset=1" className="small center">Forgot password? Sign in with an email code</Link>
      </form>
      <div className="card form center">
        <span className="muted small">New here?</span>
        <Link to="/signup" className="btn btn-outline">Create an account</Link>
      </div>
    </AuthShell>
  )
}
