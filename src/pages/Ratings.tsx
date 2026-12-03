import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { friendlyError, supabase } from '../supabase'
import { setupMissing } from '../announce'
import { ALL_PLAN } from '../plan'
import { schedCourses } from '../schedule'
import { BackIcon, SearchIcon } from '../components/Icons'
import ConfirmButton from '../components/Confirm'

type Kind = 'course' | 'instructor'
interface Target { kind: Kind; id: string; title: string; sub: string; ar?: boolean }
interface Summary { kind: Kind; target: string; n: number; avg_stars: number }
interface Mine { id: string; kind: Kind; target: string; stars: number; comment: string }
interface Comment { id: string; stars: number; comment: string; created_on: string; mine: boolean }

const MAX_COMMENT = 500

/** Scores are out of 100. Ratings saved before the change were 1–5 stars, so those count as ×20. */
const score = (v: number) => Math.round(v <= 5 ? v * 20 : v)

const isIE = (code: string) => /^IE\s/.test(code)

// IE courses of level 5 and above in the study plan (elective slots left out), plus this term's IE electives
const COURSES: Target[] = [
  ...ALL_PLAN.filter((c) => !c.slot && c.level >= 5 && isIE(c.code)).map((c) => ({ kind: 'course' as const, id: c.code, title: c.code, sub: c.title })),
  ...schedCourses
    .filter((c) => c.level === 'ie-elective')
    .map((c) => ({ kind: 'course' as const, id: c.code, title: c.code, sub: `IE elective · ${c.name}`, })),
]

/** Only IE courses of level 5 and above (and IE electives) are rateable. */
const rateable = (c: (typeof schedCourses)[number]) => isIE(c.code) && (c.level === 'ie-elective' || (typeof c.level === 'number' && c.level >= 5))

// instructors teaching level 5+ IE sections this term (names as written on Edugate)
const INSTRUCTORS: Target[] = (() => {
  const m = new Map<string, Set<string>>()
  for (const c of schedCourses.filter(rateable))
    for (const g of c.groups)
      for (const s of [g.lecture, ...g.tutorials, ...g.labs])
        if (s.instructor) m.set(s.instructor, (m.get(s.instructor) ?? new Set()).add(c.code))
  return [...m.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], 'ar'))
    .map(([name, cs]) => ({ kind: 'instructor', id: name, title: name, sub: [...cs].join(', '), ar: true }))
})()

export default function Ratings() {
  const { profile: me, preview } = useAuth()
  const [kind, setKind] = useState<Kind>('instructor')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [sum, setSum] = useState<Map<string, Summary>>(new Map())
  const [mine, setMine] = useState<Map<string, Mine>>(new Map())
  const [error, setError] = useState('')

  const key = (k: Kind, t: string) => `${k}|${t}`

  const load = useCallback(async () => {
    if (!supabase || !me) return
    const [s, m] = await Promise.all([
      supabase.rpc('rating_summary'),
      supabase.from('ratings').select('id, kind, target, stars, comment').eq('user_id', me.id),
    ])
    const err = s.error ?? m.error
    if (err) setError(setupMissing(err.message) ? 'Ratings are not set up yet. The site admin needs to run one database step.' : friendlyError(err.message))
    else setError('')
    setSum(new Map(((s.data as Summary[] | null) ?? []).map((r) => [key(r.kind, r.target), r])))
    setMine(new Map(((m.data as Mine[] | null) ?? []).map((r) => [key(r.kind, r.target), r])))
  }, [me])

  useEffect(() => {
    void load()
  }, [load])

  const list = useMemo(() => {
    const all = kind === 'course' ? COURSES : INSTRUCTORS
    const t = q.trim().toLowerCase()
    return t ? all.filter((x) => (x.title + ' ' + x.sub).toLowerCase().includes(t)) : all
  }, [kind, q])

  return (
    <main className="page">
      <Link to="/" className="back-link dark"><BackIcon size={18} />Home</Link>
      <div>
        <h1 className="h1">Ratings</h1>
        <p className="muted small sched-sub">Rate instructors and courses to help other students choose.</p>
      </div>
      <p className="admin-note">
        🔒 Ratings are anonymous: other students and reps never see who wrote them. Be fair and respectful.
        You can change or delete your rating at any time.
      </p>

      <div className="seg small" role="group" aria-label="Rate">
        <button className={kind === 'instructor' ? 'on' : ''} onClick={() => { setKind('instructor'); setOpen(null) }}>Instructors</button>
        <button className={kind === 'course' ? 'on' : ''} onClick={() => { setKind('course'); setOpen(null) }}>Courses</button>
      </div>
      <label className="search-link">
        <SearchIcon />
        <input className="bare-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={kind === 'course' ? 'Search a course, e.g. IE 251' : 'Search a name or course'} />
      </label>

      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="stack">
        {list.map((t) => {
          const k = key(t.kind, t.id)
          const s = sum.get(k)
          const my = mine.get(k)
          const isOpen = open === k
          return (
            <div key={k} className={`card rate-card${isOpen ? ' open' : ''}`}>
              <button className="rate-head" onClick={() => setOpen(isOpen ? null : k)} aria-expanded={isOpen}>
                <span className="grow">
                  <span className={`row-title${t.ar ? ' ar-inline' : ''}`} dir="auto">{t.title}</span>
                  <span className="row-meta">{t.sub}</span>
                </span>
                <span className="rate-score">
                  {s ? <><Score value={score(Number(s.avg_stars))} /><span className="small muted">{s.n} rating{s.n === 1 ? '' : 's'}</span></> : <span className="muted small">No ratings</span>}
                  {my && <span className="rate-mine">You rated</span>}
                </span>
              </button>
              {isOpen && <Detail target={t} mine={my ?? null} isAdmin={me?.role === 'admin'} preview={preview} userId={me?.id ?? ''} onChanged={load} />}
            </div>
          )
        })}
        {list.length === 0 && <div className="empty">Nothing matches.</div>}
      </div>
    </main>
  )
}

function Detail({ target, mine, isAdmin, preview, userId, onChanged }: { target: Target; mine: Mine | null; isAdmin: boolean; preview: boolean; userId: string; onChanged: () => Promise<void> }) {
  const [stars, setStars] = useState(mine ? score(mine.stars) : 0)
  const [comment, setComment] = useState(mine?.comment ?? '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [comments, setComments] = useState<Comment[] | null>(null)

  const loadComments = useCallback(async () => {
    if (!supabase) return
    const { data } = await supabase.rpc('rating_comments', { p_kind: target.kind, p_target: target.id })
    setComments((data as Comment[] | null) ?? [])
  }, [target])

  useEffect(() => {
    void loadComments()
  }, [loadComments])

  const save = async () => {
    if (!supabase || !stars) return
    setBusy(true)
    setMsg(null)
    const { error } = await supabase
      .from('ratings')
      .upsert({ user_id: userId, kind: target.kind, target: target.id, stars, comment: comment.trim() }, { onConflict: 'user_id,kind,target' })
    setBusy(false)
    if (error)
      return setMsg({ ok: false, text: /check/i.test(error.message) ? 'Scores out of 100 need one database step first. Ask the site admin.' : friendlyError(error.message) })
    setMsg({ ok: true, text: 'Saved. Thank you!' })
    await Promise.all([onChanged(), loadComments()])
  }

  const removeMine = async () => {
    if (!supabase || !mine) return
    const { error } = await supabase.from('ratings').delete().eq('id', mine.id)
    if (error) return setMsg({ ok: false, text: friendlyError(error.message) })
    setStars(0)
    setComment('')
    setMsg({ ok: true, text: 'Your rating was deleted.' })
    await Promise.all([onChanged(), loadComments()])
  }

  const removeAny = async (id: string) => {
    if (!supabase) return
    const { error } = await supabase.from('ratings').delete().eq('id', id)
    if (error) setMsg({ ok: false, text: friendlyError(error.message) })
    await Promise.all([onChanged(), loadComments()])
  }

  return (
    <div className="rate-body">
      <div className="label">{mine ? 'Your rating' : 'Your rating (anonymous)'}</div>
      <ScorePicker value={stars} onChange={setStars} />
      <textarea className="input textarea" dir="auto" rows={3} maxLength={MAX_COMMENT} value={comment}
        placeholder="Optional: what should other students know?" onChange={(e) => setComment(e.target.value)} />
      <div className="row-btns">
        <button className="btn btn-primary" onClick={save} disabled={busy || !stars || preview}>{busy ? 'Saving…' : mine ? 'Update rating' : 'Save rating'}</button>
        {mine && <ConfirmButton className="btn btn-danger" label="Delete my rating" question="Delete your rating?" onConfirm={removeMine} />}
      </div>
      {preview && <p className="muted small" style={{ margin: 0 }}>Preview: saving a rating is off.</p>}
      {msg && <p className={msg.ok ? 'form-ok' : 'form-error'}>{msg.text}</p>}

      <div className="label" style={{ marginTop: 6 }}>What students wrote</div>
      {comments === null && <p className="muted small">Loading…</p>}
      {comments?.length === 0 && <p className="muted small">No comments yet.</p>}
      {comments?.map((c) => (
        <div key={c.id} className="rate-comment">
          <div className="ann-top">
            <Score value={score(c.stars)} />
            <span className="muted small">{c.mine ? 'You · ' : 'Student · '}{c.created_on}</span>
          </div>
          <p className="ann-body" dir="auto">{c.comment}</p>
          {isAdmin && !c.mine && <ConfirmButton className="cal-delete" label="Remove (admin)" question="Remove this rating for everyone?" yes="Yes, remove" onConfirm={() => removeAny(c.id)} />}
        </div>
      ))}
    </div>
  )
}

function Score({ value }: { value: number }) {
  const tone = value >= 80 ? 'hi' : value >= 60 ? 'mid' : 'lo'
  return (
    <span className={`score100 ${tone}`} aria-label={`${value} out of 100`}>
      <b>{value}</b><span>/100</span>
    </span>
  )
}

const WORDS: [number, string][] = [[90, 'Excellent'], [80, 'Very good'], [65, 'Good'], [50, 'Fair'], [0, 'Poor']]
function ScorePicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const shown = value || 70
  return (
    <div className="score-pick">
      <input type="range" min={10} max={100} step={1} value={shown} aria-label="Score out of 100"
        onChange={(e) => onChange(+e.target.value)} onClick={() => !value && onChange(shown)}
        style={{ '--p': `${((shown - 10) / 90) * 100}%` } as React.CSSProperties} className={value ? '' : 'unset'} />
      <span className="score-pick-val">{value ? <><b>{value}</b>/100 · {WORDS.find(([m]) => value >= m)![1]}</> : <span className="muted small">Slide to pick a score out of 100</span>}</span>
    </div>
  )
}
