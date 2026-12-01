import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth'
import { friendlyError, supabase, type Level } from '../../supabase'
import AuthShell from './AuthShell'

export const PHONE_RE = /^05\d{8}$/

/** Turn "+966 5x xxx xxxx" or "05x xxx xxxx" into "05xxxxxxxx". */
export function cleanPhone(raw: string): string {
  let d = raw.replace(/[^\d+]/g, '')
  if (d.startsWith('+966')) d = '0' + d.slice(4)
  else if (d.startsWith('00966')) d = '0' + d.slice(5)
  else if (d.startsWith('966')) d = '0' + d.slice(3)
  return d.replace(/\D/g, '')
}

export function useLevels(): Level[] & { error?: string } {
  const [levels, setLevels] = useState<Level[] & { error?: string }>([])
  useEffect(() => {
    supabase
      ?.from('levels')
      .select('id, name')
      .order('id')
      .then(({ data, error }) => {
        const list: Level[] & { error?: string } = [...((data as Level[] | null) ?? [])]
        // shown on the form, so a missing table, grant or policy is visible instead of an empty list
        if (error) list.error = error.message
        else if (!list.length) list.error = 'No levels in the database yet (table public.levels is empty).'
        setLevels(list)
      })
  }, [])
  return levels
}

/** Step 2: password, name, mobile and level. With ?reset=1 (or a complete profile) only a new password. */
export default function Complete() {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const { ready, session, profile, incomplete, refresh } = useAuth()
  const passwordOnly = !incomplete && params.get('reset') === '1'
  const levels = useLevels()
  const [name, setName] = useState(profile?.full_name ?? '')
  const [phone, setPhone] = useState(profile?.phone ?? '')
  const [level, setLevel] = useState(profile?.level_id ? String(profile.level_id) : '')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!ready) return null
  if (!session) return <Navigate to="/signup" replace />
  if (!incomplete && !passwordOnly) return <Navigate to="/" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !session) return
    if (pw.length < 8) return setError('Use at least 8 characters for the password.')
    if (pw !== pw2) return setError('The two passwords are not the same.')
    const ph = cleanPhone(phone)
    if (!passwordOnly) {
      if (name.trim().length < 3) return setError('Write your full name.')
      if (!PHONE_RE.test(ph)) return setError('Mobile number should look like 05XXXXXXXX.')
      if (!level) return setError('Choose your level.')
    }
    setBusy(true)
    setError('')
    const { error: pwErr } = await supabase.auth.updateUser({ password: pw })
    // "same password" is fine when someone repeats the step
    if (pwErr && !/different from the old/i.test(pwErr.message)) {
      setBusy(false)
      return setError(friendlyError(pwErr.message))
    }
    if (!passwordOnly) {
      const { error: pErr } = await supabase
        .from('profiles')
        .update({ full_name: name.trim(), phone: ph, level_id: Number(level), level_updated_at: new Date().toISOString() })
        .eq('id', session.user.id)
      if (pErr) {
        setBusy(false)
        return setError(friendlyError(pErr.message))
      }
    }
    await refresh()
    nav(passwordOnly ? '/' : '/pending', { replace: true })
  }

  const strong = pw.length >= 10 && /\d/.test(pw) && /[a-zA-Z]/.test(pw)

  return (
    <AuthShell step={passwordOnly ? undefined : 2}>
      <div>
        <div className="muted small">{passwordOnly ? 'Signed in' : 'Step 2 of 3 · Email verified ✓'}</div>
        <h1 className="h1">{passwordOnly ? 'Set a new password' : 'Complete your account'}</h1>
        <p className="muted lead">{session.user.email}</p>
      </div>
      <form className="card form" onSubmit={submit}>
        {!passwordOnly && (
          <>
            <label className="label" htmlFor="nm">Full name</label>
            <input id="nm" className="input" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} />
          </>
        )}
        <label className="label" htmlFor="pw">{passwordOnly ? 'New password' : 'Create a password'}</label>
        <input id="pw" className="input" type="password" autoComplete="new-password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} />
        {pw && <span className={`small ${pw.length < 8 ? 'amber' : strong ? 'teal' : 'muted'}`}>{pw.length < 8 ? 'At least 8 characters' : strong ? 'Strong password' : 'OK. Longer with numbers is stronger.'}</span>}
        <label className="label" htmlFor="pw2">Repeat password</label>
        <input id="pw2" className="input" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} />
        {!passwordOnly && (
          <>
            <label className="label" htmlFor="ph">Mobile number</label>
            <input id="ph" className="input" type="tel" inputMode="tel" autoComplete="tel" placeholder="05X XXX XXXX" required value={phone} onChange={(e) => setPhone(e.target.value)} />
            <label className="label" htmlFor="lv">Your current level</label>
            <select id="lv" className="input" required value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value="" disabled>Choose…</option>
              {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
            {levels.error && <p className="form-error" role="alert">Could not load levels: {levels.error}</p>}
            <span className="small muted">Your request goes to the representative of this level.</span>
          </>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : passwordOnly ? 'Save password' : 'Send request'}</button>
      </form>
      {!passwordOnly && (
        <p className="small muted">Your mobile number is visible only to your level representative and the site admin.</p>
      )}
    </AuthShell>
  )
}
