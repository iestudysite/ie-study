import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { ago, friendlyError, supabase } from '../supabase'
import { useLevels } from './auth/Complete'
import { ANN_COLS, MAX_BODY, MAX_TITLE, markSeen, setupMissing, type Announcement } from '../announce'
import { BackIcon } from '../components/Icons'
import ConfirmButton from '../components/Confirm'

/** Level announcements: students read; their level rep (and admins) post and delete. */
export default function Announcements() {
  const { profile: me, preview } = useAuth()
  const levels = useLevels()
  const [rows, setRows] = useState<Announcement[] | null>(null)
  const [error, setError] = useState('')

  const isAdmin = me?.role === 'admin'
  const repLevel = me?.role === 'rep' ? me.rep_level_id : null
  const canPost = isAdmin || !!repLevel || preview
  const levelName = (id: number | null) => (id === null ? 'All levels' : levels.find((l) => l.id === id)?.name ?? `Level ${id}`)

  const load = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase.from('announcements').select(ANN_COLS).order('created_at', { ascending: false }).limit(100)
    if (error) setError(setupMissing(error.message) ? 'Announcements are not set up yet. The site admin needs to run one database step.' : friendlyError(error.message))
    const list = (data as Announcement[] | null) ?? []
    setRows(list)
    if (me && list[0]) markSeen(me.id, list[0].created_at)
  }, [me])

  useEffect(() => {
    void load()
  }, [load])

  const remove = async (a: Announcement) => {
    if (!supabase) return
    const { error } = await supabase.from('announcements').delete().eq('id', a.id)
    if (error) setError(friendlyError(error.message))
    await load()
  }
  const canDelete = (a: Announcement) => isAdmin || (repLevel !== null && a.level_id === repLevel)

  return (
    <main className="page">
      <Link to="/" className="back-link dark"><BackIcon size={18} />Home</Link>
      <div>
        <h1 className="h1">Announcements</h1>
        <p className="muted small sched-sub">
          {canPost ? 'Post news for your level: a moved lecture, a room change, a quiz date.' : `News from your level representative (${levelName(me?.level_id ?? null)}).`}
        </p>
      </div>

      {canPost && <Compose isAdmin={isAdmin || preview} preview={preview} repLevel={repLevel ?? null} levels={levels} levelName={levelName} onPosted={load} />}

      {error && <p className="form-error" role="alert">{error}</p>}
      {rows === null && !error && <p className="muted">Loading…</p>}
      {rows !== null && rows.length === 0 && !error && <div className="empty">No announcements yet.</div>}

      <div className="stack">
        {rows?.map((a) => (
          <article key={a.id} className="card ann">
            <div className="ann-top">
              <span className="lvl">{levelName(a.level_id)}</span>
              <span className="muted small">{ago(a.created_at)} · {new Date(a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
            </div>
            <h2 className="ann-title">{a.title}</h2>
            {a.body && <p className="ann-body" dir="auto">{a.body}</p>}
            <span className="muted small">{a.author_name ? `By ${a.author_name}` : 'Level representative'}</span>
            {canDelete(a) && (
              <ConfirmButton
                className="cal-delete"
                label="Delete"
                question="Delete this announcement for everyone?"
                onConfirm={() => remove(a)}
              />
            )}
          </article>
        ))}
      </div>
    </main>
  )
}

function Compose({
  isAdmin,
  preview,
  repLevel,
  levels,
  levelName,
  onPosted,
}: {
  isAdmin: boolean
  preview: boolean
  repLevel: number | null
  levels: { id: number; name: string }[]
  levelName: (id: number | null) => string
  onPosted: () => Promise<void>
}) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [level, setLevel] = useState<string>(repLevel ? String(repLevel) : 'all')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const post = async () => {
    if (!supabase || !title.trim()) return
    setBusy(true)
    setMsg(null)
    const level_id = isAdmin ? (level === 'all' ? null : Number(level)) : repLevel
    const { error } = await supabase.from('announcements').insert({ level_id, title: title.trim(), body: body.trim() })
    setBusy(false)
    if (error) {
      setMsg({ ok: false, text: setupMissing(error.message) ? 'Announcements are not set up yet (database step missing).' : friendlyError(error.message) })
      return
    }
    setTitle('')
    setBody('')
    setMsg({ ok: true, text: 'Posted.' })
    await onPosted()
  }

  return (
    <section className="card form">
      <h2 className="h2" style={{ margin: 0 }}>New announcement</h2>
      {isAdmin ? (
        <>
          <label className="label" htmlFor="al">For</label>
          <select id="al" className="input" value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="all">All levels</option>
            {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </>
      ) : (
        <p className="muted small" style={{ margin: 0 }}>Students of {levelName(repLevel)} will see it.</p>
      )}
      <label className="label" htmlFor="at">Title</label>
      <input id="at" className="input" dir="auto" value={title} maxLength={MAX_TITLE} placeholder="e.g. IE 251 lecture moved to room 2A-55"
        onChange={(e) => setTitle(e.target.value)} />
      <label className="label" htmlFor="ab">Details <span className="muted">(optional)</span></label>
      <textarea id="ab" className="input textarea" dir="auto" value={body} maxLength={MAX_BODY} rows={4}
        onChange={(e) => setBody(e.target.value)} />
      {msg && <p className={msg.ok ? 'form-ok' : 'form-error'}>{msg.text}</p>}
      {preview && <p className="muted small" style={{ margin: 0 }}>Preview: reps see this form; posting is off.</p>}
      <button className="btn btn-primary" onClick={post} disabled={busy || !title.trim() || preview}>{busy ? 'Posting…' : 'Post'}</button>
    </section>
  )
}
