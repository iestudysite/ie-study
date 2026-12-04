import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import {
  friendlyError,
  PROFILE_COLS,
  ROLE_LABELS,
  STATUS_LABELS,
  supabase,
  type Level,
  type Profile,
  type Role,
  type Status,
} from '../supabase'
import { BackIcon } from '../components/Icons'
import { PersonCard } from './Rep'

const ROLES: Role[] = ['student', 'rep', 'admin', 'editor']
type Filter = Status | 'all' | 'reps'

/** Admin: every account (role, rep level, status), levels and the term start date. */
export default function Admin() {
  const { profile: me, preview } = useAuth()
  const [rows, setRows] = useState<Profile[] | null>(null)
  const [levels, setLevels] = useState<Level[]>([])
  const [term, setTerm] = useState('')
  const [filter, setFilter] = useState<Filter>('pending')
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    if (!supabase) return
    const [p, l, s] = await Promise.all([
      preview
        ? supabase.rpc('preview_profiles')
        : supabase.from('profiles').select(PROFILE_COLS).order('created_at', { ascending: false }),
      supabase.from('levels').select('id, name').order('id'),
      supabase.from('settings').select('term_started_at').maybeSingle(),
    ])
    const err = p.error ?? l.error ?? s.error
    if (err) setError(friendlyError(err.message))
    setRows((p.data as Profile[] | null) ?? [])
    setLevels((l.data as Level[] | null) ?? [])
    setTerm((s.data as { term_started_at: string | null } | null)?.term_started_at ?? '')
  }, [preview])

  useEffect(() => {
    void load()
  }, [load])

  const update = async (id: string, patch: Partial<Profile>) => {
    if (!supabase) return
    setError('')
    const { error } = await supabase.from('profiles').update(patch).eq('id', id)
    if (error) setError(friendlyError(error.message))
    await load()
  }

  const all = rows ?? []
  const count = (f: Filter) =>
    f === 'all' ? all.length : f === 'reps' ? all.filter((r) => r.role !== 'student').length : all.filter((r) => r.status === f).length
  const q = query.trim().toLowerCase()
  const list = all
    .filter((r) =>
      filter === 'all' ? true : filter === 'reps' ? r.role !== 'student' : r.status === filter,
    )
    .filter((r) => !q || `${r.full_name ?? ''} ${r.email} ${r.phone ?? ''}`.toLowerCase().includes(q))
  const levelName = (id: number | null) => levels.find((l) => l.id === id)?.name ?? (id ? `Level ${id}` : 'no level')

  const saveTerm = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    setError('')
    setNotice('')
    const { error } = await supabase.from('settings').update({ term_started_at: term || null }).eq('id', true)
    if (error) setError(friendlyError(error.message))
    else setNotice(term ? 'Saved. Students who have not updated their level since this date will be asked.' : 'Saved. Nobody is asked.')
  }

  return (
    <main className="page flush">
      <header className="admin-head">
        <Link to="/" className="back-link"><BackIcon size={18} />Back to site</Link>
        <h1 className="admin-title">Admin</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link to="/admin/stats" className="btn btn-primary admin-dash-link">Open dashboard: visits, time, quizzes</Link>
          <Link to="/admin/sections" className="btn btn-primary admin-dash-link">Update sections from Edugate</Link>
        </div>
        <div className="admin-stats">
          <div><b>{count('approved')}</b><span>approved</span></div>
          <div><b className="warn">{count('pending')}</b><span>waiting</span></div>
          <div><b>{count('blocked') + count('rejected')}</b><span>closed</span></div>
        </div>
      </header>

      <div className="pad">
        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p className="form-ok" role="status">{notice}</p>}
        {preview && <p className="admin-note">Preview: emails, mobiles and surnames are hidden, and the buttons do nothing.</p>}

        <div className="chips wrap" role="tablist" aria-label="Filter accounts">
          {(['pending', 'approved', 'rejected', 'blocked', 'reps', 'all'] as Filter[]).map((f) => (
            <button key={f} role="tab" aria-selected={filter === f} className={filter === f ? 'chip on' : 'chip'} onClick={() => setFilter(f)}>
              {f === 'all' ? 'All' : f === 'reps' ? 'Reps & admins' : STATUS_LABELS[f]} {count(f)}
            </button>
          ))}
        </div>
        <input className="input" type="search" placeholder="Search name, email or mobile" aria-label="Search accounts" value={query} onChange={(e) => setQuery(e.target.value)} />

        {rows === null && <p className="muted">Loading…</p>}
        {rows !== null && list.length === 0 && <div className="empty">No accounts here.</div>}
        <div className="stack cards-grid">
          {list.map((p) => (
            <PersonCard key={p.id} p={p}>
              <div className="person-meta">
                <span className={`pill pill-${p.status}`}>{STATUS_LABELS[p.status]}</span>
                <span className="pill">{levelName(p.level_id)}</span>
                {p.role !== 'student' && <span className="pill pill-role">{ROLE_LABELS[p.role]}{p.role === 'rep' && p.rep_level_id ? ` · ${levelName(p.rep_level_id)}` : ''}</span>}
              </div>
              {p.id === me?.id ? (
                <p className="muted small">This is you. Another admin can change your account.</p>
              ) : (
                <fieldset className="plain-fieldset" disabled={preview}>
                  <AccountEditor p={p} levels={levels} onSave={(patch) => update(p.id, patch)} />
                </fieldset>
              )}
            </PersonCard>
          ))}
        </div>

        <section className="card form">
          <h2 className="h2">New term</h2>
          <p className="muted small">
            At the start of a term, set its first day. Students who have not updated their level since then are asked to
            do it when they open the site (no new approval needed).
          </p>
          <fieldset className="plain-fieldset" disabled={preview}>
          <form className="row-btns" onSubmit={saveTerm}>
            <input className="input grow" type="date" aria-label="Term start date" value={term} onChange={(e) => setTerm(e.target.value)} />
            <button className="btn btn-primary">Save</button>
          </form>
          </fieldset>
        </section>

        <fieldset className="plain-fieldset" disabled={preview}>
          <LevelsEditor levels={levels} onChanged={load} onError={setError} />
        </fieldset>
      </div>
    </main>
  )
}

function AccountEditor({ p, levels, onSave }: { p: Profile; levels: Level[]; onSave: (patch: Partial<Profile>) => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const run = async (patch: Partial<Profile>) => {
    setBusy(true)
    await onSave(patch)
    setBusy(false)
  }
  return (
    <div className="editor">
      <div className="row-btns">
        {p.status !== 'approved' && (
          <button className="btn btn-primary grow" disabled={busy} onClick={() => run({ status: 'approved' })}>Approve</button>
        )}
        {p.status === 'pending' && (
          <button className="btn btn-outline grow" disabled={busy} onClick={() => run({ status: 'rejected' })}>Reject</button>
        )}
        {p.status !== 'blocked' && (
          <button className="btn btn-danger grow" disabled={busy} onClick={() => run({ status: 'blocked' })}>Block</button>
        )}
      </div>
      <details>
        <summary className="small">Role, levels</summary>
        <div className="editor-grid">
          <label className="label" htmlFor={`role-${p.id}`}>Role</label>
          <select id={`role-${p.id}`} className="input" disabled={busy} value={p.role} onChange={(e) => run({ role: e.target.value as Role, rep_level_id: e.target.value === 'rep' ? (p.rep_level_id ?? p.level_id) : null })}>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
          {p.role === 'rep' && (
            <>
              <label className="label" htmlFor={`rl-${p.id}`}>Approves level</label>
              <select id={`rl-${p.id}`} className="input" disabled={busy} value={p.rep_level_id ?? ''} onChange={(e) => run({ rep_level_id: e.target.value ? Number(e.target.value) : null })}>
                <option value="">None</option>
                {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </>
          )}
          <label className="label" htmlFor={`lv-${p.id}`}>Student level</label>
          <select id={`lv-${p.id}`} className="input" disabled={busy} value={p.level_id ?? ''} onChange={(e) => run({ level_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">None</option>
            {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </div>
      </details>
    </div>
  )
}

function LevelsEditor({ levels, onChanged, onError }: { levels: Level[]; onChanged: () => Promise<void>; onError: (m: string) => void }) {
  const [id, setId] = useState('')
  const [name, setName] = useState('')
  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !id) return
    const n = Number(id)
    const { error } = await supabase.from('levels').upsert({ id: n, name: name.trim() || `Level ${n}` })
    if (error) onError(friendlyError(error.message))
    setId('')
    setName('')
    await onChanged()
  }
  return (
    <section className="card form">
      <h2 className="h2">Levels</h2>
      <p className="muted small">{levels.map((l) => l.name).join(' · ') || 'No levels yet.'}</p>
      <form className="row-btns" onSubmit={add}>
        <input className="input" style={{ width: 90 }} type="number" min={1} max={20} placeholder="No." aria-label="Level number" required value={id} onChange={(e) => setId(e.target.value)} />
        <input className="input grow" placeholder="Name (e.g. Level 8)" aria-label="Level name" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-outline">Add</button>
      </form>
    </section>
  )
}
