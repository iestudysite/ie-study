import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { ago, friendlyError, PROFILE_COLS, supabase, type Profile, type Status } from '../supabase'
import { useLevels } from './auth/Complete'
import { BackIcon } from '../components/Icons'

/** Level representative: approve or reject students of their own level. RLS limits the rows. */
export default function Rep() {
  const { profile: me, preview } = useAuth()
  const levels = useLevels()
  const [rows, setRows] = useState<Profile[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [tab, setTab] = useState<'approved' | 'rejected'>('approved')

  const [previewLevel, setPreviewLevel] = useState<number | null>(null)
  const levelId = preview ? (previewLevel ?? me?.level_id ?? null) : me?.rep_level_id
  const levelName = levels.find((l) => l.id === levelId)?.name ?? (levelId ? `Level ${levelId}` : '')

  const load = useCallback(async () => {
    if (!supabase || !levelId) return
    if (preview) {
      const { data, error } = await supabase.rpc('preview_profiles')
      if (error) setError(friendlyError(error.message))
      setRows(((data as Profile[] | null) ?? []).filter((r) => r.level_id === levelId && r.id !== me?.id).reverse())
      return
    }
    const { data, error } = await supabase
      .from('profiles')
      .select(PROFILE_COLS)
      .eq('level_id', levelId)
      .neq('id', me?.id ?? '')
      .order('created_at', { ascending: true })
    if (error) setError(friendlyError(error.message))
    setRows((data as Profile[] | null) ?? [])
  }, [levelId, me?.id, preview])

  useEffect(() => {
    void load()
  }, [load])

  const decide = async (p: Profile, status: Extract<Status, 'approved' | 'rejected'>) => {
    if (!supabase) return
    setBusy(p.id)
    setError('')
    const { error } = await supabase.from('profiles').update({ status }).eq('id', p.id)
    if (error) setError(friendlyError(error.message))
    await load()
    setBusy(null)
  }

  if (!levelId)
    return (
      <main className="page">
        <Link to="/" className="back-link dark"><BackIcon size={18} />Back to site</Link>
        <h1 className="h1">Requests</h1>
        <div className="empty">No level is assigned to you yet. Ask the site admin to set your rep level.</div>
      </main>
    )

  // only complete profiles have reached the rep (name, mobile, level)
  const list = (rows ?? []).filter((r) => r.full_name && r.phone)
  const pending = list.filter((r) => r.status === 'pending')
  const approved = list.filter((r) => r.status === 'approved')
  const rejected = list.filter((r) => r.status === 'rejected')
  const others = tab === 'approved' ? approved : rejected

  return (
    <main className="page flush">
      <header className="admin-head">
        <Link to="/" className="back-link"><BackIcon size={18} />Back to site</Link>
        <h1 className="admin-title">{levelName} · Requests</h1>
        <Link to="/admin/sections" className="btn btn-primary admin-dash-link">Update sections from Edugate</Link>
        <div className="admin-stats">
          <div><b>{approved.length}</b><span>approved</span></div>
          <div><b className="warn">{pending.length}</b><span>waiting</span></div>
          <div><b>{rejected.length}</b><span>rejected</span></div>
        </div>
      </header>

      <div className="pad">
        {error && <p className="form-error" role="alert">{error}</p>}
        {preview && (
          <div className="admin-note stack">
            <span>Preview: this is what a level rep sees. Emails, mobiles and surnames are hidden, and the buttons do nothing.</span>
            <select className="input" aria-label="Level to look at" value={levelId ?? ''} onChange={(e) => setPreviewLevel(Number(e.target.value))}>
              {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
        )}
        <h2 className="h2">Waiting for approval</h2>
        {rows === null && <p className="muted">Loading…</p>}
        {rows !== null && pending.length === 0 && <div className="empty">Nobody is waiting. New sign-ups show up here.</div>}
        <div className="stack cards-grid">
          {pending.map((p) => (
            <PersonCard key={p.id} p={p}>
              <div className="row-btns">
                <button className="btn btn-primary grow" disabled={busy === p.id || preview} onClick={() => decide(p, 'approved')}>Approve</button>
                <button className="btn btn-outline grow" disabled={busy === p.id || preview} onClick={() => decide(p, 'rejected')}>Reject</button>
              </div>
            </PersonCard>
          ))}
        </div>

        <div className="admin-note">
          Approve only students you know from your level. The site admin can close any account at any time.
        </div>

        <div className="seg small">
          <button className={tab === 'approved' ? 'on' : ''} aria-pressed={tab === 'approved'} onClick={() => setTab('approved')}>Approved ({approved.length})</button>
          <button className={tab === 'rejected' ? 'on' : ''} aria-pressed={tab === 'rejected'} onClick={() => setTab('rejected')}>Rejected ({rejected.length})</button>
        </div>
        {others.length === 0 && <p className="muted small center">None.</p>}
        <div className="stack cards-grid">
          {others.map((p) => (
            <PersonCard key={p.id} p={p} compact>
              <button
                className="btn-small"
                disabled={busy === p.id || preview}
                onClick={() => decide(p, p.status === 'approved' ? 'rejected' : 'approved')}
              >
                {p.status === 'approved' ? 'Remove approval' : 'Approve'}
              </button>
            </PersonCard>
          ))}
        </div>
      </div>
    </main>
  )
}

export function initials(name: string | null, email: string): string {
  const src = (name ?? '').trim() || email
  const parts = src.split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?'
}

/** User-typed values (name, mobile) are rendered as text, never HTML. */
export function PersonCard({ p, children, compact }: { p: Profile; children?: React.ReactNode; compact?: boolean }) {
  return (
    <div className={`person card${compact ? ' compact' : ''}`}>
      <div className="person-top">
        <span className="avatar" aria-hidden="true">{initials(p.full_name, p.email)}</span>
        <span className="grow">
          <span className="row-title">{p.full_name || '(no name yet)'}</span>
          <span className="row-meta break">{p.email}</span>
          <span className="row-meta">
            {p.phone ? <a href={`tel:${p.phone}`}>{p.phone}</a> : 'no mobile'} · requested {ago(p.created_at)}
          </span>
        </span>
        {compact && children}
      </div>
      {!compact && children}
    </div>
  )
}
