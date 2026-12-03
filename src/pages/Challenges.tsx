import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { ago, friendlyError, supabase } from '../supabase'
import { setupMissing } from '../announce'
import { courses, EXTRA_GROUP, getCourse } from '../content'
import { examPool, pickExam, type ExamScope } from '../study'
import {
  COUNTS, MAX_MESSAGE, SECONDS, WINDOWS, firstName, fmtClock, fmtLeft, initials, outcome, phase, putChallenge, sides,
  useChallengeStore, CH_COLS, type Challenge, type Phase,
} from '../challenge'
import { BackIcon } from '../components/Icons'
import { ChallengeArt } from '../components/Art'

export const SETUP_MSG = 'Challenges are not set up yet. The site admin needs to run one database step.'
export const chError = (m: string) => (setupMissing(m) ? SETUP_MSG : friendlyError(m))

function useNow(ms = 15000) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

// ---------- list ----------

export default function Challenges() {
  const { profile } = useAuth()
  const uid = profile?.id ?? ''
  const { list, error } = useChallengeStore()
  const now = useNow()

  const groups = useMemo(() => {
    const yours: Challenge[] = [], going: Challenge[] = [], done: Challenge[] = []
    for (const c of list ?? []) {
      const p = phase(c, uid, now)
      if (p === 'invite' || p === 'play' || p === 'playing') yours.push(c)
      else if (p === 'sent' || p === 'waiting') going.push(c)
      else done.push(c)
    }
    return { yours, going, done }
  }, [list, uid, now])

  const record = useMemo(() => {
    let w = 0, l = 0, d = 0
    for (const c of groups.done) {
      if (c.status !== 'accepted') continue
      const o = outcome(c, uid)
      if (o === 'win') w++
      else if (o === 'lose') l++
      else if (o === 'draw') d++
    }
    return { w, l, d }
  }, [groups.done, uid])

  return (
    <main className="page">
      <Link to="/" className="back-link dark"><BackIcon size={18} />Home</Link>
      <section className="ch-hero">
        <div className="grow">
          <h1 className="ch-hero-title">Challenges</h1>
          <p className="ch-hero-sub">Pick questions from the bank, invite a classmate, and see who answers more, faster.</p>
          <div className="ch-record" aria-label="Your record">
            <span><b>{record.w}</b>wins</span>
            <span><b>{record.l}</b>losses</span>
            <span><b>{record.d}</b>draws</span>
          </div>
        </div>
        <ChallengeArt />
      </section>
      <Link to="/challenge/new" className="btn btn-primary ch-new">+ New challenge</Link>

      {error && <p className="form-error" role="alert">{chError(error)}</p>}
      {list === null && !error && <p className="muted">Loading…</p>}

      {groups.yours.length > 0 && (
        <section className="stack">
          <h2 className="h2">Your move</h2>
          {groups.yours.map((c) => <ChallengeRow key={c.id} c={c} uid={uid} now={now} />)}
        </section>
      )}
      {groups.going.length > 0 && (
        <section className="stack">
          <h2 className="h2">Waiting for the other student</h2>
          {groups.going.map((c) => <ChallengeRow key={c.id} c={c} uid={uid} now={now} />)}
        </section>
      )}
      {groups.done.length > 0 && (
        <section className="stack">
          <h2 className="h2">Finished</h2>
          {groups.done.map((c) => <ChallengeRow key={c.id} c={c} uid={uid} now={now} />)}
        </section>
      )}
      {list && list.length === 0 && (
        <div className="empty">No challenges yet. Start one and your classmate gets a notification on the site.</div>
      )}
    </main>
  )
}

const PHASE_TEXT: Record<Phase, string> = {
  invite: 'Challenged you',
  sent: 'Invite sent',
  declined: 'Declined',
  expired: 'Expired',
  play: 'Your turn',
  playing: 'In progress',
  waiting: 'Their turn',
  over: 'Finished',
}

function ChallengeRow({ c, uid, now }: { c: Challenge; uid: string; now: number }) {
  const p = phase(c, uid, now)
  const { me, them, iSent } = sides(c, uid)
  const o = p === 'over' && c.status === 'accepted' ? outcome(c, uid) : null
  const course = getCourse(c.course)
  const left = new Date(c.play_by).getTime() - now
  return (
    <Link to={`/challenge/${c.id}`} className={`card ch-row ph-${p}`}>
      <span className="ch-av" aria-hidden="true">{initials(them.name)}</span>
      <span className="grow">
        <span className="row-title" dir="auto">{iSent ? 'You vs ' : ''}{them.name}{iSent ? '' : ' vs you'}</span>
        <span className="row-meta">
          {course?.code ?? c.course} · {c.qids.length} questions · {c.scope_label}
        </span>
        <span className="row-meta">
          {p === 'over' || p === 'declined' || p === 'expired'
            ? ago(c.created_at)
            : fmtLeft(left)}
        </span>
      </span>
      {o ? (
        <span className={`ch-result ${o}`}>
          <b>{me.correct}–{them.correct}</b>
          <span>{o === 'win' ? 'Won' : o === 'lose' ? 'Lost' : o === 'draw' ? 'Draw' : '–'}</span>
        </span>
      ) : (
        <span className={`ch-state ph-${p}`}>{PHASE_TEXT[p]}</span>
      )}
    </Link>
  )
}

// ---------- new challenge ----------

interface Person { id: string; full_name: string; level_name: string | null }

export function NewChallenge() {
  const { profile, preview } = useAuth()
  const uid = profile?.id ?? ''
  const nav = useNavigate()
  const [params] = useSearchParams()
  const { list } = useChallengeStore()

  const [rival, setRival] = useState<Person | null>(() => {
    const to = params.get('to'), name = params.get('name')
    return to && name ? { id: to, full_name: name, level_name: null } : null
  })
  const [q, setQ] = useState('')
  const [people, setPeople] = useState<Person[] | null>(null)
  const [searchErr, setSearchErr] = useState('')

  const [courseId, setCourseId] = useState(() => (getCourse(params.get('course') ?? '') ? params.get('course')! : courses[0]?.id ?? ''))
  const course = getCourse(courseId)
  const [scope, setScope] = useState('all')
  const [finalsOnly, setFinalsOnly] = useState(false)
  const num = (k: string, opts: number[], d: number) => { const v = Number(params.get(k)); return opts.includes(v) ? v : d }
  const [count, setCount] = useState(() => num('n', COUNTS, 10))
  const [secs, setSecs] = useState(() => num('s', SECONDS, 30))
  const [win, setWin] = useState(24)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // recent rivals from past challenges
  const recent = useMemo(() => {
    const m = new Map<string, Person>()
    for (const c of list ?? []) {
      const { them } = sides(c, uid)
      if (!m.has(them.id)) m.set(them.id, { id: them.id, full_name: them.name, level_name: null })
    }
    return [...m.values()].slice(0, 6)
  }, [list, uid])

  // search classmates (empty search = your level)
  useEffect(() => {
    if (!supabase || rival) return
    let live = true
    const t = setTimeout(async () => {
      const { data, error } = await supabase!.rpc('challenge_people', { p_q: q })
      if (!live) return
      setSearchErr(error ? chError(error.message) : '')
      setPeople((data as Person[] | null) ?? [])
    }, q ? 300 : 0)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q, rival])

  if (!course) return <main className="page"><p className="muted">No courses yet.</p></main>

  const groups = course.groups.filter((g) => g.id !== EXTRA_GROUP)
  const lectures = course.lectures.filter((l) => l.group !== EXTRA_GROUP)
  const sc: ExamScope = {
    finalsOnly,
    group: scope.startsWith('g:') ? scope.slice(2) : undefined,
    lecture: scope.startsWith('l:') ? scope.slice(2) : undefined,
  }
  const pool = examPool(course, sc)
  const n = Math.min(count, pool.length)
  const scopeLabel =
    (scope === 'all' ? 'Whole course'
      : scope.startsWith('g:') ? groups.find((g) => g.id === scope.slice(2))?.name ?? ''
      : lectures.find((l) => l.id === scope.slice(2))?.short ?? '') + (finalsOnly ? ' · finals only' : '')

  const send = async () => {
    if (!supabase || !rival || n < 3) return
    setBusy(true)
    setError('')
    const items = pickExam(pool, n)
    const { data, error } = await supabase.rpc('create_challenge', {
      p_to: rival.id,
      p_course: course.id,
      p_scope: scopeLabel,
      p_qids: items.map((x) => x.q.id),
      p_key: items.map((x) => x.q.answer ?? 0),
      p_seconds: secs,
      p_hours: win,
      p_message: message.trim(),
    })
    if (error) {
      setBusy(false)
      setError(chError(error.message))
      return
    }
    const id = data as string
    const row = await supabase.from('challenges').select(CH_COLS).eq('id', id).maybeSingle()
    if (row.data) putChallenge(row.data as Challenge)
    nav(`/challenge/${id}`, { replace: true })
  }

  return (
    <main className="page">
      <Link to="/challenge" className="back-link dark"><BackIcon size={18} />Challenges</Link>
      <h1 className="h1">New challenge</h1>
      {preview && <p className="admin-note">Preview: you can look around, but sending challenges is off.</p>}

      <section className="card form">
        <span className="label">Who do you want to challenge?</span>
        {rival ? (
          <div className="ch-picked">
            <span className="ch-av" aria-hidden="true">{initials(rival.full_name)}</span>
            <span className="grow row-title" dir="auto">{rival.full_name}</span>
            <button type="button" className="btn-small" onClick={() => setRival(null)}>Change</button>
          </div>
        ) : (
          <>
            {recent.length > 0 && (
              <div className="chips wrap" aria-label="Recent">
                {recent.map((p) => (
                  <button key={p.id} type="button" className="chip" onClick={() => setRival(p)} dir="auto">{firstName(p.full_name)}</button>
                ))}
              </div>
            )}
            <input className="input" type="search" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search students" />
            {searchErr && <p className="form-error">{searchErr}</p>}
            <div className="ch-people">
              {people === null && <span className="muted small">Loading…</span>}
              {people && people.length === 0 && <span className="muted small">{q ? 'No student with that name.' : 'No classmates found in your level. Search by name.'}</span>}
              {people?.map((p) => (
                <button key={p.id} type="button" className="ch-person" onClick={() => setRival(p)}>
                  <span className="ch-av" aria-hidden="true">{initials(p.full_name)}</span>
                  <span className="grow">
                    <span className="row-title" dir="auto">{p.full_name}</span>
                    {p.level_name && <span className="row-meta">{p.level_name}</span>}
                  </span>
                </button>
              ))}
            </div>
            {!q && people && people.length > 0 && <span className="muted small">Showing your level. Search to find anyone.</span>}
          </>
        )}
      </section>

      <section className="card form">
        {courses.length > 1 && (
          <>
            <label className="label" htmlFor="ch-course">Course</label>
            <select id="ch-course" className="input" value={courseId} onChange={(e) => { setCourseId(e.target.value); setScope('all') }}>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}
            </select>
          </>
        )}
        <label className="label" htmlFor="ch-scope">Questions from{courses.length > 1 ? '' : ` ${course.code}`}</label>
        <select id="ch-scope" className="input" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">Whole course</option>
          <optgroup label="Exam">
            {groups.map((g) => <option key={g.id} value={`g:${g.id}`}>{g.name}</option>)}
          </optgroup>
          <optgroup label="Lecture">
            {lectures.map((l) => <option key={l.id} value={`l:${l.id}`}>{l.short}</option>)}
          </optgroup>
        </select>
        <label className="check">
          <input type="checkbox" checked={finalsOnly} onChange={(e) => setFinalsOnly(e.target.checked)} />
          <span>Finals only <span className="muted">(questions that came in a final)</span></span>
        </label>

        <span className="label">Number of questions</span>
        <div className="seg small">
          {COUNTS.map((c) => (
            <button key={c} type="button" className={count === c ? 'on' : ''} aria-pressed={count === c} onClick={() => setCount(c)}>{c}</button>
          ))}
        </div>

        <span className="label">Time per question</span>
        <div className="seg small">
          {SECONDS.map((s) => (
            <button key={s} type="button" className={secs === s ? 'on' : ''} aria-pressed={secs === s} onClick={() => setSecs(s)}>{s} s</button>
          ))}
        </div>

        <span className="label">Open for</span>
        <div className="seg small ch-wins">
          {WINDOWS.map((w) => (
            <button key={w.h} type="button" className={win === w.h ? 'on' : ''} aria-pressed={win === w.h} onClick={() => setWin(w.h)}>{w.label}</button>
          ))}
        </div>
        <span className="muted small">Both of you play before this runs out, each whenever you like. Pick “Now” to play at the same time.</span>

        <label className="label" htmlFor="ch-msg">Message <span className="muted">(optional)</span></label>
        <input id="ch-msg" className="input" maxLength={MAX_MESSAGE} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Ready to lose? 😄" dir="auto" />
      </section>

      <p className="muted small center">
        {pool.length >= 3
          ? <>{n} questions from {pool.length} · {fmtClock(n * secs * 1000)} total · more correct wins, then the faster</>
          : 'Fewer than 3 True/False or MCQ questions in this choice. Pick a wider part.'}
      </p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="btn btn-primary" disabled={!rival || n < 3 || busy || preview} onClick={send}>
        {busy ? 'Sending…' : rival ? `Challenge ${firstName(rival.full_name)}` : 'Pick a student first'}
      </button>
    </main>
  )
}
