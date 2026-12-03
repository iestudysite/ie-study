import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { courses, EXTRA_GROUP } from '../content'
import { stripHtml } from '../study'
import { friendlyError, supabase } from '../supabase'
import { BackIcon } from '../components/Icons'

interface Stats {
  days: number
  totals: {
    views: number; sessions: number; users: number; seconds: number; exams: number
    challenges: number; groups: number; students: number; pending: number; new_users: number
  }
  daily: { d: string; views: number; users: number; sessions: number }[]
  pages: { path: string; views: number; users: number; seconds: number }[]
  weeks: { w: string; n: number }[]
  courses: { course: string; students: number; answers: number }[]
  picks: { c: string; q: string; a: number; n: number }[]
  users: { name: string; level: number | null; sessions: number; seconds: number; views: number; last: string }[]
}

const RANGES = [7, 30, 90, 365]

/** Readable names for site paths. */
function pageName(path: string): string {
  const fixed: Record<string, string> = {
    '/': 'Home', '/courses': 'My courses', '/schedule': 'Schedule builder', '/calendar': 'Calendar', '/gpa': 'GPA calculator',
    '/plan': 'Study plan', '/news': 'Announcements', '/ratings': 'Ratings', '/settings': 'Settings', '/groups': 'Project groups',
    '/challenge': 'Challenges', '/challenge/new': 'New challenge', '/challenge/:id': 'Playing a challenge', '/search': 'Search',
    '/drive': 'Drive', '/admin': 'Admin', '/admin/stats': 'Dashboard', '/rep': 'Requests',
  }
  if (fixed[path]) return fixed[path]
  const m = path.match(/^\/c\/([^/]+)(?:\/(.+))?$/)
  if (m) {
    const c = courses.find((x) => x.id === m[1])
    const code = c?.code ?? m[1]
    if (!m[2]) return `${code} · course page`
    if (m[2] === 'exam') return `${code} · exam mode`
    if (m[2] === 'weak') return `${code} · weak points`
    if (m[2].startsWith('set/')) return `${code} · ${m[2].slice(4)} list`
    const lec = c?.lectureData[m[2]]
    return `${code} · ${lec?.short ?? m[2]}`
  }
  return path
}

export function fmtTime(sec: number): string {
  sec = Math.round(sec)
  if (sec < 60) return `${sec}s`
  const m = Math.round(sec / 60)
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)} h ${m % 60} min`
}

/** Admin dashboard: visits, time on site, quizzes, challenges, what students study and miss. */
export default function AdminStats() {
  const { preview } = useAuth()
  const [days, setDays] = useState(30)
  const [stats, setStats] = useState<Stats | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!supabase) return
    setLoading(true)
    setError('')
    const { data, error } = await supabase.rpc('admin_stats', { p_days: days })
    if (error) {
      setError(/admin_stats|schema cache|function/i.test(error.message)
        ? 'The dashboard needs one step in Supabase: run supabase/upgrade-analytics.sql in the SQL editor.'
        : friendlyError(error.message))
      setStats(null)
    } else setStats(data as Stats)
    setLoading(false)
  }, [days])

  useEffect(() => {
    void load()
  }, [load])

  const missed = useMemo(() => (stats ? mostMissed(stats.picks) : []), [stats])

  const t = stats?.totals
  return (
    <main className="page flush">
      <header className="admin-head">
        <Link to="/admin" className="back-link"><BackIcon size={18} />Admin</Link>
        <h1 className="admin-title">Dashboard</h1>
        <div className="chips wrap dash-range" role="group" aria-label="Period">
          {RANGES.map((r) => (
            <button key={r} className={days === r ? 'chip on' : 'chip'} onClick={() => setDays(r)}>
              {r === 365 ? 'Year' : `${r} days`}
            </button>
          ))}
        </div>
      </header>

      <div className="pad dash">
        {preview && <p className="admin-note">Preview: names are shortened.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {loading && !stats && <p className="muted">Loading…</p>}

        {stats && t && (
          <>
            <section className="dash-kpis">
              <Kpi label="Visits" value={t.sessions} hint="browser sessions" />
              <Kpi label="Students active" value={t.users} hint={`of ${t.students} approved`} />
              <Kpi label="Avg visit" value={fmtTime(t.sessions ? t.seconds / t.sessions : 0)} hint="time per session" />
              <Kpi label="Avg per student" value={fmtTime(t.users ? t.seconds / t.users : 0)} hint={`in ${stats.days} days`} />
              <Kpi label="Page views" value={t.views} />
              <Kpi label="Exams started" value={t.exams} hint="exam mode" />
              <Kpi label="Challenges" value={t.challenges} hint="created" />
              <Kpi label="Project groups" value={t.groups} hint="opened" />
              <Kpi label="New sign-ups" value={t.new_users} hint={t.pending ? `${t.pending} waiting approval` : 'all handled'} />
            </section>

            <section className="card dash-card">
              <h2 className="h2">Daily visits</h2>
              <Bars rows={fillDays(stats.daily, stats.days).map((d) => ({ label: d.d.slice(5), value: d.sessions, tip: `${d.d}: ${d.sessions} visits, ${d.users} students, ${d.views} pages` }))} />
            </section>

            <section className="card dash-card">
              <h2 className="h2">New users per week</h2>
              <Bars rows={stats.weeks.map((w) => ({ label: w.w.slice(5), value: w.n, tip: `Week of ${w.w}: ${w.n} sign-ups` }))} />
              {stats.weeks.length === 0 && <p className="muted small">No sign-ups in the last 12 weeks.</p>}
            </section>

            <section className="card dash-card">
              <h2 className="h2">Most-used pages</h2>
              <HBars rows={stats.pages.slice(0, 12).map((p) => ({ label: pageName(p.path), value: p.views, note: `${p.views} views · ${p.users} students · ${fmtTime(p.seconds)}` }))} />
              {stats.pages.length === 0 && <p className="muted small">No visits recorded yet. Visits are counted from when the SQL step was run.</p>}
            </section>

            <section className="card dash-card">
              <h2 className="h2">Most-studied courses</h2>
              <HBars rows={stats.courses.map((c) => ({ label: courses.find((x) => x.id === c.course)?.code ?? c.course, value: c.answers, note: `${c.answers} answers · ${c.students} students` }))} />
              {stats.courses.length === 0 && <p className="muted small">No answers saved yet.</p>}
            </section>

            <section className="card dash-card">
              <h2 className="h2">Questions students get wrong most</h2>
              <p className="muted small">True/False and MCQ answered by at least 3 students, all time.</p>
              {missed.length === 0 && <p className="muted small">Not enough answers yet.</p>}
              <ol className="dash-missed">
                {missed.slice(0, 15).map((m) => (
                  <li key={m.key}>
                    <Link to={`/c/${m.course}/${m.lecture}`} className="dash-q">{m.text}</Link>
                    <span className="dash-q-meta">
                      <b className="dash-bad">{m.wrongPct}% wrong</b> · {m.n} answers · {m.where}
                    </span>
                  </li>
                ))}
              </ol>
            </section>

            <section className="card dash-card">
              <h2 className="h2">Time per student</h2>
              <div className="dash-table-wrap">
                <table className="dash-table">
                  <thead><tr><th>Student</th><th>Level</th><th>Visits</th><th>Time</th><th>Last seen</th></tr></thead>
                  <tbody>
                    {stats.users.slice(0, 50).map((u, i) => (
                      <tr key={i}>
                        <td>{u.name}</td>
                        <td>{u.level ?? '–'}</td>
                        <td>{u.sessions}</td>
                        <td>{fmtTime(u.seconds)}</td>
                        <td>{new Date(u.last).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {stats.users.length === 0 && <p className="muted small">No visits yet.</p>}
            </section>

            <button className="btn btn-primary" onClick={() => downloadCsv(stats, missed)}>Download for Excel (CSV)</button>
            <p className="muted small">
              Counted only for approved students (not the preview account). Time counts while the page is open on screen,
              up to 30 minutes per page.
            </p>
          </>
        )}
      </div>
    </main>
  )
}

function Kpi({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="dash-kpi">
      <span className="dash-kpi-label">{label}</span>
      <b className="dash-kpi-value">{value}</b>
      {hint && <span className="dash-kpi-hint">{hint}</span>}
    </div>
  )
}

/** Vertical bars, one series (a single hue; hover or focus a bar for its numbers). */
function Bars({ rows }: { rows: { label: string; value: number; tip: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  const every = Math.ceil(rows.length / 8)
  return (
    <div className="dash-bars" role="list">
      {rows.map((r, i) => (
        <div key={i} className="dash-bar" role="listitem" tabIndex={0} title={r.tip} aria-label={r.tip}>
          <span className="dash-bar-fill" style={{ height: `${(r.value / max) * 100}%` }} />
          <span className="dash-bar-tip">{r.tip}</span>
          <span className="dash-bar-label">{i % every === 0 ? r.label : ''}</span>
        </div>
      ))}
    </div>
  )
}

function HBars({ rows }: { rows: { label: string; value: number; note: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="dash-hbars">
      {rows.map((r) => (
        <li key={r.label} title={r.note}>
          <span className="dash-hbar-top"><b>{r.label}</b><span className="muted small">{r.note}</span></span>
          <span className="dash-hbar"><span style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} /></span>
        </li>
      ))}
    </ul>
  )
}

function fillDays(daily: Stats['daily'], days: number): Stats['daily'] {
  const n = Math.min(days, 90)
  const map = new Map(daily.map((d) => [d.d, d]))
  const out: Stats['daily'] = []
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.now() + 3 * 3600000 - i * 86400000).toISOString().slice(0, 10)
    out.push(map.get(d) ?? { d, views: 0, users: 0, sessions: 0 })
  }
  return out
}

interface Missed { key: string; course: string; lecture: string; text: string; where: string; n: number; wrongPct: number }

function mostMissed(picks: Stats['picks']): Missed[] {
  const qs = new Map<string, { course: string; lecture: string; short: string; code: string; text: string; answer: number; group: string }>()
  for (const c of courses) {
    for (const lec of Object.values(c.lectureData)) {
      for (const q of lec.questions) {
        if ((q.type === 'tf' || q.type === 'mcq') && q.answer !== undefined) {
          qs.set(`${c.id}|${q.id}`, { course: c.id, lecture: lec.id, short: lec.short, code: c.code, text: stripHtml(q.question), answer: q.answer, group: lec.group })
        }
      }
    }
  }
  const agg = new Map<string, { n: number; wrong: number }>()
  for (const p of picks) {
    const q = qs.get(`${p.c}|${p.q}`)
    if (!q || q.group === EXTRA_GROUP) continue
    const a = agg.get(`${p.c}|${p.q}`) ?? { n: 0, wrong: 0 }
    a.n += p.n
    if (p.a !== q.answer) a.wrong += p.n
    agg.set(`${p.c}|${p.q}`, a)
  }
  return [...agg.entries()]
    .filter(([, a]) => a.n >= 3 && a.wrong > 0)
    .map(([key, a]) => {
      const q = qs.get(key)!
      return {
        key, course: q.course, lecture: q.lecture, n: a.n, wrongPct: Math.round((a.wrong / a.n) * 100),
        text: q.text.length > 140 ? q.text.slice(0, 137) + '…' : q.text, where: `${q.code} ${q.short}`,
      }
    })
    .sort((x, y) => y.wrongPct - x.wrongPct || y.n - x.n)
}

function downloadCsv(s: Stats, missed: Missed[]) {
  const cell = (v: unknown) => {
    const t = String(v ?? '')
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
  }
  const lines: string[] = []
  const add = (...row: unknown[]) => lines.push(row.map(cell).join(','))
  const t = s.totals
  add(`IE Study dashboard, last ${s.days} days`, new Date().toISOString().slice(0, 10))
  add()
  add('Summary')
  add('Visits', t.sessions); add('Students active', t.users); add('Approved students', t.students)
  add('Page views', t.views); add('Total minutes', Math.round(t.seconds / 60))
  add('Avg minutes per visit', t.sessions ? (t.seconds / t.sessions / 60).toFixed(1) : 0)
  add('Avg minutes per student', t.users ? (t.seconds / t.users / 60).toFixed(1) : 0)
  add('Exams started', t.exams); add('Challenges created', t.challenges); add('Project groups', t.groups)
  add('New sign-ups', t.new_users); add('Waiting approval', t.pending)
  add()
  add('Daily'); add('Date', 'Visits', 'Students', 'Page views')
  s.daily.forEach((d) => add(d.d, d.sessions, d.users, d.views))
  add()
  add('Pages'); add('Page', 'Path', 'Views', 'Students', 'Minutes')
  s.pages.forEach((p) => add(pageName(p.path), p.path, p.views, p.users, Math.round(p.seconds / 60)))
  add()
  add('New users per week'); add('Week of', 'Sign-ups')
  s.weeks.forEach((w) => add(w.w, w.n))
  add()
  add('Courses'); add('Course', 'Students', 'Answers')
  s.courses.forEach((c) => add(courses.find((x) => x.id === c.course)?.code ?? c.course, c.students, c.answers))
  add()
  add('Most-missed questions'); add('Where', 'Question', 'Answers', '% wrong')
  missed.forEach((m) => add(m.where, m.text, m.n, m.wrongPct))
  add()
  add('Students'); add('Name', 'Level', 'Visits', 'Page views', 'Minutes', 'Last seen')
  s.users.forEach((u) => add(u.name, u.level ?? '', u.sessions, u.views, Math.round(u.seconds / 60), u.last.slice(0, 10)))

  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `ie-study-dashboard-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
