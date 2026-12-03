import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../supabase'
import { getCourse, splitShort } from '../content'
import { loadArabic, pct, setEntry } from '../progress'
import type { Item } from '../study'
import {
  CH_COLS, challengeItems, dropChallenge, firstName, fmtClock, fmtLeft, initials, limitMs, markSeen, outcome, phase,
  putChallenge, sideDone, sides, sideTime, useChallengeStore, type Challenge, type Side,
} from '../challenge'
import QuestionCard, { Html } from '../components/QuestionCard'
import { BackIcon } from '../components/Icons'
import ConfirmButton from '../components/Confirm'
import { chError } from './Challenges'

const runKey = (id: string) => `ie-study:ch-run:${id}`
interface LocalRun { answers: number[]; skew: number }
function readRun(id: string): LocalRun | null {
  try {
    return JSON.parse(localStorage.getItem(runKey(id)) ?? 'null') as LocalRun | null
  } catch {
    return null
  }
}
function writeRun(id: string, r: LocalRun) {
  try {
    localStorage.setItem(runKey(id), JSON.stringify(r))
  } catch { /* private mode */ }
}

async function fetchOne(id: string): Promise<Challenge | null> {
  if (!supabase) return null
  const { data } = await supabase.from('challenges').select(CH_COLS).eq('id', id).maybeSingle()
  if (data) putChallenge(data as Challenge)
  return (data as Challenge | null) ?? null
}

export default function ChallengePlay() {
  const { id = '' } = useParams()
  const { profile, preview } = useAuth()
  const uid = profile?.id ?? ''
  const { list, error: storeErr } = useChallengeStore()
  const fromStore = list?.find((c) => c.id === id)
  const [missing, setMissing] = useState(false)
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (list && !fromStore) void fetchOne(id).then((c) => setMissing(!c))
  }, [id, list, fromStore])

  if (!fromStore) {
    return (
      <main className="page">
        <Link to="/challenge" className="back-link dark"><BackIcon size={18} />Challenges</Link>
        {storeErr ? <p className="form-error">{chError(storeErr)}</p>
          : missing ? <div className="empty">This challenge does not exist or was withdrawn.</div>
          : <p className="muted">Loading…</p>}
      </main>
    )
  }
  const c = fromStore
  const p = phase(c, uid, now)
  if (p === 'playing') return <Running c={c} uid={uid} />
  if (p === 'over' && sides(c, uid).me.started !== null || p === 'over' && sides(c, uid).them.started !== null)
    return <Results c={c} uid={uid} now={now} />
  return <Lobby c={c} uid={uid} now={now} preview={preview} />
}

// ---------- VS header ----------

function Versus({ c, uid, now, showScores }: { c: Challenge; uid: string; now: number; showScores?: boolean }) {
  const { me, them } = sides(c, uid)
  const o = showScores ? outcome(c, uid) : null
  const card = (s: Side, label: string, win: boolean) => {
    const done = sideDone(c, s, now)
    const time = sideTime(c, s)
    return (
      <div className={`vs-side${win ? ' win' : ''}`}>
        <span className="vs-av" aria-hidden="true">{initials(s.name)}{win && <span className="vs-crown">★</span>}</span>
        <span className="vs-name" dir="auto">{label}</span>
        {showScores ? (
          <>
            <span className="vs-score">{s.started === null ? '–' : `${s.correct}/${c.qids.length}`}</span>
            <span className="vs-time">{s.started === null ? 'did not play' : fmtClock(time ?? 0)}</span>
          </>
        ) : (
          <span className="vs-status">
            {s.started === null ? 'Not started' : done ? `Done · ${s.correct}/${c.qids.length}` : `Playing · ${s.answered}/${c.qids.length}`}
          </span>
        )}
      </div>
    )
  }
  return (
    <section className="vs">
      {card(me, 'You', o === 'win')}
      <span className="vs-mid" aria-hidden="true">VS</span>
      {card(them, firstName(them.name), o === 'lose')}
    </section>
  )
}

function Meta({ c }: { c: Challenge }) {
  const course = getCourse(c.course)
  return (
    <div className="ch-meta">
      <span className="chip-static">{course?.code ?? c.course}</span>
      <span className="chip-static">{c.scope_label}</span>
      <span className="chip-static">{c.qids.length} questions</span>
      <span className="chip-static">{c.seconds_per_q} s each · {fmtClock(limitMs(c))}</span>
    </div>
  )
}

// ---------- lobby: invite, waiting, your turn ----------

function Lobby({ c, uid, now, preview }: { c: Challenge; uid: string; now: number; preview: boolean }) {
  const nav = useNavigate()
  const p = phase(c, uid, now)
  const { me, them, iSent } = sides(c, uid)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const left = new Date(c.play_by).getTime() - now

  const call = async (fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(true)
    setError('')
    const { error } = await fn()
    if (error) setError(chError(error.message))
    await fetchOne(c.id)
    setBusy(false)
    return !error
  }
  const start = async () => {
    if (!supabase) return
    setBusy(true)
    setError('')
    const before = Date.now()
    const { data, error } = await supabase.rpc('start_challenge', { p_id: c.id })
    if (error) {
      setError(chError(error.message))
      setBusy(false)
      return
    }
    // clock difference between this device and the server, so the timer is right
    const server = new Date(data as string).getTime()
    const mid = (before + Date.now()) / 2
    if (!readRun(c.id)) writeRun(c.id, { answers: c.qids.map(() => -1), skew: server - mid > 5000 || server - mid < -5000 ? server - mid : 0 })
    await fetchOne(c.id)
    setBusy(false)
  }
  const accept = async (yes: boolean) => {
    if (!supabase) return
    const ok = await call(() => supabase!.rpc('answer_challenge', { p_id: c.id, p_accept: yes }))
    if (ok && yes) await start()
  }

  let title = '', sub = ''
  switch (p) {
    case 'invite': title = `${them.name} challenged you`; sub = 'Accept to play now, or decline.'; break
    case 'sent':
      title = me.started ? `Waiting for ${firstName(them.name)}` : `Invite sent to ${firstName(them.name)}`
      sub = me.started ? 'They have not accepted yet. You will get a notification here when they play.' : 'They get a notification on the site. You can play your turn now.'
      break
    case 'play': title = 'Your turn'; sub = them.started !== null && sideDone(c, them, now) ? `${firstName(them.name)} scored ${them.correct}/${c.qids.length}. Can you beat it?` : 'Answer fast: equal scores go to the faster player.'; break
    case 'waiting': title = `Waiting for ${firstName(them.name)}`; sub = 'Your score is in. Results show when they finish.'; break
    case 'declined': title = iSent ? `${firstName(them.name)} declined` : 'You declined this challenge'; break
    case 'expired': title = 'This challenge expired'; sub = 'It was not accepted in time.'; break
    case 'over': title = 'Nobody played'; sub = 'The time to play ran out.'; break
  }

  return (
    <main className="page reading">
      <Link to="/challenge" className="back-link dark"><BackIcon size={18} />Challenges</Link>
      <Versus c={c} uid={uid} now={now} />
      <section className="card ch-lobby">
        <h1 className="ch-title" dir="auto">{title}</h1>
        {sub && <p className="muted" dir="auto">{sub}</p>}
        <Meta c={c} />
        {c.message && <p className="ch-msg" dir="auto"><b dir="auto">{firstName(c.from_name ?? '')}:</b> {c.message}</p>}
        {['invite', 'sent', 'play', 'waiting'].includes(p) && (
          <span className={`ch-deadline${left < 30 * 60000 ? ' soon' : ''}`}>⏱ {fmtLeft(left)} to play</span>
        )}
        {them.started !== null && !sideDone(c, them, now) && (
          <span className="ch-live"><span className="ch-dot" />{firstName(them.name)} is playing now · {them.answered}/{c.qids.length} answered</span>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        {p === 'invite' && (
          <div className="row-btns">
            <button className="btn btn-primary grow" disabled={busy || preview} onClick={() => accept(true)}>Accept and play</button>
            <button className="btn btn-outline" disabled={busy || preview} onClick={() => accept(false)}>Decline</button>
          </div>
        )}
        {(p === 'play' || (p === 'sent' && me.started === null)) && (
          <>
            <p className="muted small">The clock starts when you press Start and keeps running if you leave the page. You get {fmtClock(limitMs(c))} for {c.qids.length} questions.</p>
            <button className="btn btn-primary ch-go" disabled={busy || preview} onClick={start}>Start</button>
          </>
        )}
        {iSent && them.started === null && p !== 'over' && (
          <ConfirmButton
            label="Withdraw challenge"
            question="Withdraw this challenge? It is removed for both of you."
            yes="Yes, withdraw"
            disabled={preview}
            className="link-btn"
            onConfirm={async () => {
              const { error } = await supabase!.from('challenges').delete().eq('id', c.id)
              if (error) setError(chError(error.message))
              else {
                dropChallenge(c.id)
                nav('/challenge', { replace: true })
              }
            }}
          />
        )}
      </section>
    </main>
  )
}

// ---------- running ----------

function Running({ c, uid }: { c: Challenge; uid: string }) {
  const items = challengeItems(c)
  const { me, them } = sides(c, uid)
  const [local] = useState(() => readRun(c.id))
  const skew = local?.skew ?? 0
  const [answers, setAnswers] = useState<number[]>(() => local?.answers?.length === c.qids.length ? local.answers : c.qids.map(() => -1))
  const [idx, setIdx] = useState(() => Math.max(0, answers.findIndex((a) => a < 0)))
  const [now, setNow] = useState(Date.now)
  const [error, setError] = useState('')
  const finishing = useRef(false)
  const saveTimer = useRef(0)
  const ansRef = useRef(answers)
  ansRef.current = answers

  // another device may have saved picks: take them when this device has none
  useEffect(() => {
    if (!supabase || local) return
    void supabase.rpc('challenge_review', { p_id: c.id }).then(({ data }) => {
      const mine = (data as { user_id: string; answers: number[] }[] | null)?.find((r) => r.user_id === uid)
      if (mine && mine.answers.length === c.qids.length) setAnswers(mine.answers)
    })
  }, [c.id, c.qids.length, local, uid])

  const save = useCallback(async (finish: boolean) => {
    if (!supabase) return false
    window.clearTimeout(saveTimer.current)
    const { error } = await supabase.rpc('save_challenge', { p_id: c.id, p_answers: ansRef.current, p_finish: finish })
    setError(error ? chError(error.message) : '')
    return !error
  }, [c.id])

  const finish = useCallback(async () => {
    if (finishing.current) return
    finishing.current = true
    const ok = await save(true)
    await fetchOne(c.id)
    if (!ok) window.setTimeout(() => { finishing.current = false }, 3000)
  }, [c.id, save])

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(t)
  }, [])
  const ends = (me.started ?? 0) + limitMs(c)
  const left = ends - (now + skew)
  useEffect(() => {
    if (left <= 0) void finish()
  }, [left, finish])

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [])

  const pick = (i: number) => {
    const next = [...answers]
    next[idx] = i
    setAnswers(next)
    ansRef.current = next
    writeRun(c.id, { answers: next, skew })
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => void save(false), 400)
    // move on to the next unanswered question
    const after = next.findIndex((a, j) => a < 0 && j > idx)
    const any = after >= 0 ? after : next.findIndex((a) => a < 0)
    if (any >= 0) window.setTimeout(() => setIdx(any), 280)
  }

  if (!items.length) return <main className="page"><p className="form-error">The questions of this challenge are no longer in the bank.</p></main>
  const item = items[idx]
  const course = getCourse(c.course)!
  const lec = course.lectureData[item.lectureId]
  const answered = answers.filter((a) => a >= 0).length
  const total = limitMs(c)

  return (
    <main className="page flush reading">
      <header className="lec-head ch-run-head">
        <div className="lec-bar">
          <div className="grow">
            <div className="lec-crumb">{course.code} · vs {firstName(them.name)}</div>
            <h1 className="lec-title">Question {idx + 1} of {items.length}</h1>
          </div>
          <span className={`timer${left < 30000 ? ' low' : ''}`} role="timer" aria-live="off">{fmtClock(left)}</span>
        </div>
        <div className="ch-clock" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, (left / total) * 100))}%` }} /></div>
        <div className="ch-race">
          <span><b>You</b> {answered}/{items.length}</span>
          <span className="ch-race-them">
            {them.started !== null && !sideDone(c, them, now) && <span className="ch-dot" />}
            <b dir="auto">{firstName(them.name)}</b>{' '}
            {them.started === null ? 'not started' : sideDone(c, them, now) ? `done · ${them.correct} correct` : `${them.answered}/${items.length}`}
          </span>
        </div>
      </header>

      <div className="pad">
        {error && <p className="form-error" role="alert">{error}</p>}
        <nav className="jump" aria-label="Questions">
          {items.map((x, i) => (
            <button key={x.q.id} className={`${answers[i] >= 0 ? 'done' : ''}${i === idx ? ' cur' : ''}`} aria-current={i === idx} onClick={() => setIdx(i)}>
              {i + 1}
            </button>
          ))}
        </nav>
        <article className="qcard" key={item.q.id}>
          <div className="topic">{item.q.type === 'tf' ? 'True/False' : 'MCQ'} · {splitShort(lec.short).name}</div>
          <Html className="qtext content" html={item.q.question} />
          {item.q.figure_html && <Html className="content" html={item.q.figure_html} />}
          <div className="options">
            {(item.q.options ?? []).map((opt, i) => (
              <button key={i} type="button" className={`option${answers[idx] === i ? ' picked' : ''}`} aria-pressed={answers[idx] === i} onClick={() => pick(i)}>
                <span className="dot">{item.q.type === 'tf' ? opt[0] : 'ABCDEFGH'[i]}</span>
                <Html as="span" html={opt} />
              </button>
            ))}
          </div>
        </article>
        <div className="row-btns">
          <button className="btn btn-outline grow" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>Previous</button>
          {idx < items.length - 1
            ? <button className="btn btn-outline grow" onClick={() => setIdx(idx + 1)}>Next</button>
            : <button className="btn btn-primary grow" onClick={finish}>Finish</button>}
        </div>
        {answered === items.length && idx < items.length - 1 && (
          <button className="btn btn-primary" onClick={finish}>All answered · Finish</button>
        )}
        {answered < items.length && (
          <button className="link-btn center" onClick={finish}>Finish now ({items.length - answered} unanswered)</button>
        )}
      </div>
    </main>
  )
}

// ---------- results ----------

function Results({ c, uid, now }: { c: Challenge; uid: string; now: number }) {
  const { me, them } = sides(c, uid)
  const items = useMemo(() => challengeItems(c), [c])
  const o = outcome(c, uid)
  const [arabic] = useState(loadArabic)
  const [picks, setPicks] = useState<{ mine: number[]; theirs: number[] } | null>(null)
  const [show, setShow] = useState<'diff' | 'all'>('all')

  useEffect(() => {
    if (!supabase) return
    void supabase.rpc('challenge_review', { p_id: c.id }).then(({ data }) => {
      const rows = (data as { user_id: string; answers: number[] }[] | null) ?? []
      const blank = c.qids.map(() => -1)
      setPicks({
        mine: rows.find((r) => r.user_id === me.id)?.answers ?? blank,
        theirs: rows.find((r) => r.user_id === them.id)?.answers ?? blank,
      })
    })
  }, [c.id, c.qids, me.id, them.id])

  // first time this device sees the result: count the answers in the course progress
  useEffect(() => {
    if (!picks) return
    const key = `ie-study:ch-saved:${c.id}`
    try {
      if (localStorage.getItem(key)) return markSeen(c.id)
      localStorage.setItem(key, '1')
      localStorage.removeItem(runKey(c.id))
    } catch { /* private mode */ }
    items.forEach((it, i) => {
      const a = picks.mine[i]
      if (a !== undefined && a >= 0) setEntry(c.course, it.q.id, { a })
    })
    markSeen(c.id)
  }, [picks, c.id, c.course, items])

  const banner = c.status !== 'accepted'
    ? { cls: 'none', text: `${firstName(them.name)} did not accept in time`, sub: `Your score: ${me.correct}/${c.qids.length}` }
    : o === 'win' ? { cls: 'win', text: 'You won!', sub: them.started === null ? `${firstName(them.name)} did not play in time.` : me.correct === them.correct ? 'Same score, but you were faster.' : 'More correct answers.' }
    : o === 'lose' ? { cls: 'lose', text: `${firstName(them.name)} won`, sub: me.started === null ? 'You did not play in time.' : me.correct === them.correct ? 'Same score, but they were faster.' : 'Try a rematch.' }
    : { cls: 'draw', text: 'Draw', sub: 'Same score and the same time.' }

  const mark = (q: Item['q'], a: number | undefined) => (a === undefined || a < 0 ? 'skip' : a === q.answer ? 'ok' : 'bad')
  const list = items
    .map((it, i) => ({ it, i, a: picks?.mine[i], b: picks?.theirs[i] }))
    .filter((x) => show === 'all' || mark(x.it.q, x.a) !== mark(x.it.q, x.b))
  const rematch = `/challenge/new?to=${them.id}&name=${encodeURIComponent(them.name)}&course=${c.course}&n=${c.qids.length}&s=${c.seconds_per_q}`
  const letter = (q: Item['q'], a: number | undefined) =>
    a === undefined || a < 0 ? 'no answer' : q.type === 'tf' ? (q.options?.[a] ?? '') : `${'ABCDEFGH'[a]}`

  return (
    <main className="page reading">
      <Link to="/challenge" className="back-link dark"><BackIcon size={18} />Challenges</Link>
      <section className={`ch-banner ${banner.cls}`}>
        <span className="ch-banner-text">{banner.text}</span>
        <span className="ch-banner-sub">{banner.sub}</span>
      </section>
      <Versus c={c} uid={uid} now={now} showScores />
      <Meta c={c} />

      {picks && items.length > 0 && (
        <section className="card ch-grid" aria-label="Question by question">
          <div className="ch-grid-row head">
            <span>Q</span><span>You</span><span dir="auto">{firstName(them.name)}</span>
          </div>
          <div className="ch-grid-body">
            {items.map((it, i) => (
              <div key={it.q.id} className="ch-grid-row">
                <span>{i + 1}</span>
                <span className={`ch-mark ${mark(it.q, picks.mine[i])}`} />
                <span className={`ch-mark ${mark(it.q, picks.theirs[i])}`} />
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="row-btns">
        <Link className="btn btn-primary grow" to={rematch}>Rematch</Link>
        <Link className="btn btn-outline grow" to="/challenge">All challenges</Link>
      </div>

      {picks && (
        <>
          <div className="seg small">
            <button className={show === 'all' ? 'on' : ''} aria-pressed={show === 'all'} onClick={() => setShow('all')}>All ({items.length})</button>
            <button className={show === 'diff' ? 'on' : ''} aria-pressed={show === 'diff'} onClick={() => setShow('diff')}>Where you differ</button>
          </div>
          {list.length === 0 && <div className="empty">You both got the same questions right and wrong.</div>}
          {list.map(({ it, i, a, b }) => (
            <div key={it.q.id} className="stack">
              <div className="muted small ch-picks">
                <span>Question {i + 1}</span>
                <span className={`ch-pick ${mark(it.q, a)}`}>You: {letter(it.q, a)}</span>
                <span className={`ch-pick ${mark(it.q, b)}`} dir="auto">{firstName(them.name)}: {letter(it.q, b)}</span>
              </div>
              <QuestionCard q={it.q} entry={a === undefined || a < 0 ? undefined : { a }} arabic={arabic} readOnly />
            </div>
          ))}
        </>
      )}
      {!picks && <p className="muted center">Loading answers…</p>}
      <p className="muted small center">{pct(me.correct, c.qids.length)}% correct · {me.started !== null ? fmtClock(sideTime(c, me) ?? 0) : '–'}</p>
    </main>
  )
}
