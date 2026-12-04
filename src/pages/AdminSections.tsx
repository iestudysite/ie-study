import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { schedCourses } from '../schedule'
import { fmtWhen, loadLiveSections, mergeRead, useSections, type Change, type ChangeKind, type EdugateRead } from '../sections'
import { friendlyError, supabase } from '../supabase'
import { SECTIONS_UNTIL } from '../term'
import { BackIcon } from '../components/Icons'

const EDUGATE = 'https://edugate.ksu.edu.sa'
const OFFERED = EDUGATE + '/ksu/ui/guest/timetable/index/scheduleTreeCoursesIndex.faces'
const FULL_KEY = 'ie-sections-full'

const KIND_LABEL: Record<ChangeKind, string> = {
  closed: 'Closed',
  opened: 'Opened',
  new: 'New',
  removed: 'Removed from Edugate',
  time: 'Time changed',
  instructor: 'Instructor changed',
}
const KIND_ORDER: ChangeKind[] = ['closed', 'opened', 'new', 'removed', 'time', 'instructor']

type Run =
  | { state: 'idle' }
  | { state: 'waiting' }
  | { state: 'list' }
  | { state: 'details'; done: number; total: number }
  | { state: 'error'; message: string }
  | { state: 'ready'; read: EdugateRead }

/** Admins and reps: refresh sections from Edugate (via the bookmark), review the changes, save. */
export default function AdminSections() {
  const { preview, profile } = useAuth()
  const live = useSections()
  const stopped = Date.now() >= SECTIONS_UNTIL
  const fromEdugate = new URLSearchParams(location.search).get('from') === 'edugate' && !!window.opener
  const [run, setRun] = useState<Run>(fromEdugate ? { state: 'waiting' } : { state: 'idle' })
  const [full, setFull] = useState(() => localStorage.getItem(FULL_KEY) === '1')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const linkRef = useRef<HTMLAnchorElement>(null)

  const bookmark = useMemo(() => {
    const S = location.origin
    return (
      `javascript:(function(){if(location.hostname!='edugate.ksu.edu.sa'){alert('افتح موقع Edugate أولاً ثم اضغط الزر');return}` +
      `var S='${S}';window.__iesSite=S;window.__iesWin=window.open(S+'/admin/sections?from=edugate','iesections');` +
      `var s=document.createElement('script');s.src=S+'/edugate-sync.js?v='+Date.now();document.body.appendChild(s)})()`
    )
  }, [])

  // React refuses javascript: links, so the bookmark's address is set on the element directly.
  useEffect(() => {
    linkRef.current?.setAttribute('href', bookmark)
  }, [bookmark])

  useEffect(() => {
    if (!fromEdugate) return
    const opener = window.opener as Window
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== EDUGATE || e.source !== opener || !e.data || typeof e.data !== 'object') return
      const m = e.data as { type: string; stage?: string; done?: number; total?: number; message?: string; read?: EdugateRead }
      if (m.type === 'ies-ready') {
        opener.postMessage(
          {
            type: 'ies-hello',
            codes: schedCourses.map((c) => c.codeAr),
            known: schedCourses.flatMap((c) => c.groups.flatMap((g) => [g.lecture, ...g.tutorials, ...g.labs].map((s) => s.section))),
            always: ['صنع'],
            full: localStorage.getItem(FULL_KEY) === '1',
          },
          EDUGATE,
        )
        setRun((r) => (r.state === 'waiting' ? { state: 'list' } : r))
      } else if (m.type === 'ies-progress') {
        setRun(m.stage === 'details' ? { state: 'details', done: m.done ?? 0, total: m.total ?? 0 } : { state: 'list' })
      } else if (m.type === 'ies-error') {
        setRun({ state: 'error', message: m.message ?? 'Something went wrong on Edugate.' })
      } else if (m.type === 'ies-data' && m.read && Array.isArray(m.read.rows)) {
        setRun({ state: 'ready', read: m.read })
      }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [fromEdugate])

  const result = useMemo(() => (run.state === 'ready' ? mergeRead(run.read) : null), [run])
  const known = useMemo(
    () => schedCourses.reduce((n, c) => n + c.groups.reduce((m, g) => m + 1 + g.tutorials.length + g.labs.length, 0), 0),
    [live.updatedAt], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const suspicious = result && result.seen < known * 0.5

  const save = async () => {
    if (!supabase || !result || run.state !== 'ready') return
    setSaving(true)
    setError('')
    const { error } = await supabase.rpc('save_sections', {
      p_term: run.read.term || live.term,
      p_data: result.data,
      p_changes: result.changes.map(({ course, section, kind, old, new: n }) => ({ course, section, kind, old, new: n })),
    })
    setSaving(false)
    if (error) return setError(friendlyError(error.message))
    await loadLiveSections(true)
    setRun({ state: 'idle' })
    setNotice(`Saved. Students now see the new sections (${result.changes.length} change${result.changes.length === 1 ? '' : 's'}).`)
  }

  const byKind = (k: ChangeKind) => result?.changes.filter((c) => c.kind === k) ?? []

  return (
    <main className="page flush">
      <header className="admin-head">
        <Link to={profile?.role === 'rep' ? '/rep' : '/admin'} className="back-link"><BackIcon size={18} />Back</Link>
        <h1 className="admin-title">Update sections</h1>
        <p className="small" style={{ margin: 0, color: '#cbd5e1' }}>
          {live.term} · last update {live.updatedAt ? fmtWhen(live.updatedAt) : 'none yet (data copied 2 Dec)'}
        </p>
      </header>
      <div className="page" style={{ paddingTop: 16 }}>
        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p className="form-ok" role="status">{notice}</p>}
        {stopped && (
          <p className="form-error">Updates stopped on 17 Jan 2027 (week 2 of the term). Sections stay as they were last saved.</p>
        )}

        {run.state === 'waiting' && <p className="card sec-run">Connecting to Edugate…</p>}
        {run.state === 'list' && <p className="card sec-run">Reading the section list from Edugate…</p>}
        {run.state === 'details' && (
          <div className="card sec-run">
            <p style={{ margin: 0 }}>Reading section details: {run.done} / {run.total}</p>
            <progress max={run.total || 1} value={run.done} style={{ width: '100%' }} />
          </div>
        )}
        {run.state === 'error' && (
          <p className="form-error" role="alert">Edugate: {run.message} Nothing was saved. Close this tab and try the bookmark again later.</p>
        )}

        {result && (
          <section className="stack">
            <h2 className="h2">What changed</h2>
            <p className="muted small" style={{ margin: 0 }}>
              {result.seen} sections read from Edugate ({run.state === 'ready' && run.read.term}). {result.changes.length ? `${result.changes.length} changes:` : 'Nothing changed since the last update.'}
            </p>
            {suspicious && (
              <p className="form-error">Edugate returned far fewer sections than we have ({result.seen} of {known}). Check Edugate before saving.</p>
            )}
            {KIND_ORDER.filter((k) => byKind(k).length).map((k) => (
              <details key={k} className="card sec-diff" open={byKind(k).length <= 30}>
                <summary><b>{KIND_LABEL[k]}</b> <span className="muted">({byKind(k).length})</span></summary>
                <ul>
                  {byKind(k).map((c: Change) => (
                    <li key={c.course + c.section + c.kind}>
                      <b>{c.course}</b> {c.part} {c.section}
                      {c.kind === 'time' || c.kind === 'instructor' ? (
                        <span className="muted"> · {c.old || 'not set'} → <span dir="auto">{c.new || 'not set'}</span></span>
                      ) : c.kind === 'new' && c.new ? (
                        <span className="muted"> · {c.new}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
            <div className="row" style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-primary" disabled={saving || preview || stopped || result.seen === 0} onClick={() => void save()}>
                {saving ? 'Saving…' : result.changes.length ? 'Save for all students' : 'Save (marks the time as updated)'}
              </button>
              <button className="btn btn-outline" onClick={() => setRun({ state: 'idle' })}>Discard</button>
            </div>
            {preview && <p className="muted small">The preview account cannot save.</p>}
          </section>
        )}

        {!stopped && (
          <section className="card sec-how">
            <h2 className="h2">How to update</h2>
            <ol>
              <li>
                Add this button to your bookmarks once (drag it to the bookmarks bar, or on a phone use “Copy” and save a
                bookmark with it as the address):{' '}
                <a ref={linkRef} className="btn-small" onClick={(e) => e.preventDefault()}>Update IE sections</a>{' '}
                <button className="btn-small" onClick={() => void navigator.clipboard.writeText(bookmark).then(() => setNotice('Copied the bookmark address.'))}>
                  Copy
                </button>
              </li>
              <li>
                Open <a href={OFFERED} target="_blank" rel="noreferrer">Edugate “المقررات المطروحة”</a> (any Edugate page works). Edugate only answers
                from inside Saudi Arabia.
              </li>
              <li>Press the bookmark. A new IE Study tab opens, reads the sections (about a minute), and shows what changed here.</li>
              <li>Check the list and press Save. Students see the new sections and the update time on the schedule page.</li>
            </ol>
            <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="checkbox"
                checked={full}
                onChange={(e) => {
                  setFull(e.target.checked)
                  localStorage.setItem(FULL_KEY, e.target.checked ? '1' : '0')
                }}
              />
              Also re-read times and instructors of non-IE courses (about 770 requests, 3–4 minutes). Without it, open/closed is
              updated for every course, and times/instructors for IE courses and new sections.
            </label>
            <p className="muted small" style={{ margin: 0 }}>Updates stop automatically on 17 Jan 2027, when week 2 of the term starts.</p>
          </section>
        )}
      </div>
    </main>
  )
}
