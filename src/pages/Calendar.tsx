import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BackIcon, ChevronIcon, TrashIcon } from '../components/Icons'
import { useProgress } from '../progress'
import { byCode, countdown, examTime, readSaved, SAVED_ID } from '../schedule'
import {
  CAL_ID, KINDS, MAX_TASKS, MAX_TITLE, cleanTask, examItems, fmtTime, keyOf, parseKey, readTasks, saveTasks, taskItems, todayKey,
  type CalItem, type Task, type TaskKind,
} from '../calendar'

const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const KIND_LABEL: Record<CalItem['kind'], string> = {
  exam: 'Final exam', assignment: 'Assignment', quiz: 'Quiz', project: 'Project', other: 'Other',
}

interface Draft { id?: string; title: string; date: string; time: string; course: string; kind: TaskKind; done?: 1 }

export default function Calendar() {
  const tasks = readTasks(useProgress(CAL_ID) as Record<string, unknown>)
  const saved = readSaved(useProgress(SAVED_ID) as Record<string, unknown>)
  const now = useNow()
  const today = todayKey()

  // examItems reads the saved schedule; `saved` above re-renders this page when it changes.
  const [only, setOnly] = useState<CalItem['kind'][]>(loadFilter)
  const setFilter = (next: CalItem['kind'][]) => {
    setOnly(next)
    try {
      localStorage.setItem(FILTER_KEY, JSON.stringify(next))
    } catch {
      /* ignore */
    }
  }
  const toggleKind = (k: CalItem['kind']) => setFilter(only.includes(k) ? only.filter((x) => x !== k) : [...only, k])
  const [undo, setUndo] = useState<Task | null>(null)
  useEffect(() => {
    if (!undo) return
    const t = window.setTimeout(() => setUndo(null), 6000)
    return () => window.clearTimeout(t)
  }, [undo])

  const items = [...examItems(), ...taskItems(tasks)]
    .filter((it) => !only.length || only.includes(it.kind))
    .sort((a, b) => a.at - b.at)
  const byDay = new Map<string, CalItem[]>()
  for (const it of items) byDay.set(it.date, [...(byDay.get(it.date) ?? []), it])

  const [month, setMonth] = useState(() => {
    const d = new Date()
    return { y: d.getFullYear(), m: d.getMonth() }
  })
  const [sel, setSel] = useState(today)
  const [draft, setDraft] = useState<Draft | null>(null)

  useEffect(() => {
    if (draft) document.getElementById('cal-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [draft === null, draft?.id])

  const shift = (n: number) => setMonth(({ y, m }) => ({ y: y + Math.floor((m + n) / 12), m: (((m + n) % 12) + 12) % 12 }))
  const goToday = () => {
    const d = new Date()
    setMonth({ y: d.getFullYear(), m: d.getMonth() })
    setSel(today)
  }
  const pick = (k: string) => {
    setSel(k)
    const d = parseKey(k)
    if (d.getMonth() !== month.m) setMonth({ y: d.getFullYear(), m: d.getMonth() })
  }

  // 6-week grid starting on the Sunday on or before the 1st.
  const first = new Date(month.y, month.m, 1)
  const start = new Date(month.y, month.m, 1 - first.getDay())
  const cells = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
  const rows = cells[35].getMonth() !== month.m ? cells.slice(0, 35) : cells

  const courses = saved ? Object.keys(saved.picks) : []
  const upcoming = items.filter((it) => it.at > now && !it.task?.done).slice(0, 8)
  const dayItems = byDay.get(sel) ?? []

  const save = (d: Draft) => {
    const t = cleanTask({ id: d.id, title: d.title, date: d.date, time: d.time || undefined, course: d.course || undefined, kind: d.kind, done: d.done })
    const rest = tasks.filter((x) => x.id !== t.id)
    saveTasks([...rest, t])
    setDraft(null)
    pick(t.date)
  }
  const remove = (id: string) => {
    const gone = tasks.find((x) => x.id === id)
    saveTasks(tasks.filter((x) => x.id !== id))
    if (draft?.id === id) setDraft(null)
    if (gone) setUndo(gone)
  }
  const restore = () => {
    if (undo) saveTasks([...tasks.filter((x) => x.id !== undo.id), undo])
    setUndo(null)
  }
  const toggle = (t: Task) => saveTasks(tasks.map((x) => (x.id === t.id ? cleanTask({ ...x, done: x.done ? undefined : 1 }) : x)))
  const edit = (t: Task) => setDraft({ id: t.id, title: t.title, date: t.date, time: t.time ?? '', course: t.course ?? '', kind: t.kind, done: t.done })
  const add = (date: string) => setDraft({ title: '', date, time: '', course: '', kind: 'assignment' })

  return (
    <main className="page cal">
      <Link to="/" className="back-link dark"><BackIcon size={18} />My courses</Link>
      <div className="sched-title">
        <div className="grow">
          <h1 className="h1">Calendar</h1>
          <p className="muted small sched-sub">Your final exams and your own tasks</p>
        </div>
        <button className="btn btn-primary" onClick={() => add(sel)} disabled={tasks.length >= MAX_TASKS}>Add task</button>
      </div>

      {!saved && (
        <div className="cal-note">
          Save your timetable in <Link to="/schedule">My schedule</Link> and your final exams will show here.
        </div>
      )}

      <div className="cal-filter" role="group" aria-label="Show">
        <button className={`chip${only.length ? '' : ' on'}`} onClick={() => setFilter([])} aria-pressed={!only.length}>All</button>
        {FILTERS.map((f) => (
          <button key={f.id} className={`chip k-${f.id}${only.includes(f.id) ? ' on' : ''}`} onClick={() => toggleKind(f.id)} aria-pressed={only.includes(f.id)}>
            <i className={`dot k-${f.id}`} />{f.label}
          </button>
        ))}
      </div>
      <div className="cal-main">
        <section className="card cal-month" aria-label="Month">
          <div className="cal-head">
            <button className="cal-nav prev" onClick={() => shift(-1)} aria-label="Previous month"><ChevronIcon /></button>
            <b className="grow">{first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b>
            <button className="chip" onClick={goToday}>Today</button>
            <button className="cal-nav" onClick={() => shift(1)} aria-label="Next month"><ChevronIcon /></button>
          </div>
          <div className="cal-grid">
            {WEEK.map((w) => <span key={w} className="cal-wd">{w}</span>)}
            {rows.map((d) => {
              const k = keyOf(d)
              const its = byDay.get(k) ?? []
              const cls = ['cal-day', d.getMonth() !== month.m && 'out', k === today && 'today', k === sel && 'sel'].filter(Boolean).join(' ')
              return (
                <button key={k} className={cls} onClick={() => pick(k)} aria-label={`${d.toDateString()}, ${its.length} items`}>
                  <span className="cal-num">{d.getDate()}</span>
                  <span className="cal-dots">
                    {its.slice(0, 3).map((it) => <i key={it.key} className={`dot k-${it.kind}${it.task?.done ? ' done' : ''}`} />)}
                  </span>
                  <span className="cal-pills">
                    {its.slice(0, 2).map((it) => (
                      <span key={it.key} className={`cal-pill k-${it.kind}${it.task?.done ? ' done' : ''}`}>{it.course && it.kind === 'exam' ? it.course : it.title}</span>
                    ))}
                    {its.length > 2 && <span className="cal-more">+{its.length - 2} more</span>}
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        <div className="cal-side">
          {draft && (
            <TaskForm
              draft={draft}
              courses={courses}
              onChange={setDraft}
              onSave={save}
              onCancel={() => setDraft(null)}
              onDelete={draft.id ? () => remove(draft.id!) : undefined}
            />
          )}

          <section className="stack">
            <div className="cal-sec-head">
              <h2 className="h2 grow">{parseKey(sel).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
              {!draft && <button className="chip" onClick={() => add(sel)}>+ Add on this day</button>}
            </div>
            {dayItems.length === 0 && <p className="muted small">{only.length ? 'Nothing of the chosen types on this day.' : 'Nothing on this day.'}</p>}
            {dayItems.map((it) => <Item key={it.key} it={it} now={now} onToggle={toggle} onEdit={edit} onDelete={remove} />)}
          </section>

          <section className="stack">
            <h2 className="h2">Coming up</h2>
            {upcoming.length === 0 && <p className="muted small">{only.length ? 'Nothing of the chosen types coming up.' : 'Nothing coming up. Add a task with the button above.'}</p>}
            {upcoming.map((it) => <Item key={it.key} it={it} now={now} onToggle={toggle} onEdit={edit} onDelete={remove} onOpen={() => pick(it.date)} showDate />)}
          </section>
        </div>
      </div>

      {undo && (
        <div className="cal-toast" role="status">
          <span className="grow">Task deleted</span>
          <button onClick={restore}>Undo</button>
        </div>
      )}
    </main>
  )
}

const FILTER_KEY = 'ie-calendar-filter'
const FILTERS: { id: CalItem['kind']; label: string }[] = [
  { id: 'exam', label: 'Final exams' },
  { id: 'assignment', label: 'Assignments' },
  { id: 'quiz', label: 'Quizzes' },
  { id: 'project', label: 'Projects' },
  { id: 'other', label: 'Other' },
]
function loadFilter(): CalItem['kind'][] {
  try {
    const v = JSON.parse(localStorage.getItem(FILTER_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((k) => FILTERS.some((f) => f.id === k)) : []
  } catch {
    return []
  }
}

function Item({ it, now, onToggle, onEdit, onDelete, onOpen, showDate }: {
  it: CalItem; now: number; onToggle: (t: Task) => void; onEdit: (t: Task) => void; onDelete: (id: string) => void; onOpen?: () => void; showDate?: boolean
}) {
  const ms = it.at - now
  const course = it.course ? byCode.get(it.course) : undefined
  const when = [
    showDate && parseKey(it.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }),
    it.kind === 'exam' ? (it.time ? examTime(it.time) : null) : it.time ? fmtTime(it.time) : null,
  ].filter(Boolean).join(' · ')
  return (
    <div className={`card cal-item k-${it.kind}${it.task?.done ? ' done' : ''}`}>
      {it.task ? (
        <input type="checkbox" className="cal-check" checked={!!it.task.done} onChange={() => onToggle(it.task!)} aria-label="Done" />
      ) : (
        <span className="cal-bar" />
      )}
      <button className="cal-item-body grow" onClick={() => (it.task ? onEdit(it.task) : onOpen?.())}>
        <span className="cal-item-top">
          <span className={`cal-tag k-${it.kind}`}>{KIND_LABEL[it.kind]}</span>
          {it.course && it.kind !== 'exam' && <span className="lvl">{it.course}</span>}
        </span>
        <span className="cal-item-title">{it.title}</span>
        {course && it.kind === 'exam' && <span className="muted small ar-inline" dir="rtl">{course.name}</span>}
        {when && <span className="muted small">{when}</span>}
      </button>
      {!it.task?.done && (
        <span className={`cal-left ${ms <= 0 ? 'muted' : ms < 3 * 86400000 ? 'amber' : 'teal'}`}>{ms <= 0 ? 'past' : countdown(ms)}</span>
      )}
      {it.task && (
        <button className="cal-del" onClick={() => onDelete(it.task!.id)} aria-label={`Delete ${it.task.title}`} title="Delete">
          <TrashIcon />
        </button>
      )}
    </div>
  )
}

function TaskForm({ draft, courses, onChange, onSave, onCancel, onDelete }: {
  draft: Draft; courses: string[]; onChange: (d: Draft) => void; onSave: (d: Draft) => void; onCancel: () => void; onDelete?: () => void
}) {
  const set = (p: Partial<Draft>) => onChange({ ...draft, ...p })
  const ok = draft.title.trim().length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(draft.date)
  const extra = draft.course && !courses.includes(draft.course) ? [draft.course] : []
  return (
    <form
      id="cal-form"
      className="card cal-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (ok) onSave(draft)
      }}
    >
      <b>{draft.id ? 'Edit task' : 'New task'}</b>
      <label className="label" htmlFor="cal-title">What is it?</label>
      <input id="cal-title" className="input" value={draft.title} maxLength={MAX_TITLE} autoFocus placeholder="e.g. Homework 3" onChange={(e) => set({ title: e.target.value })} />
      <div className="chips wrap">
        {KINDS.map((k) => (
          <button type="button" key={k.id} className={`chip${draft.kind === k.id ? ' on' : ''}`} onClick={() => set({ kind: k.id })}>{k.label}</button>
        ))}
      </div>
      <div className="cal-form-row">
        <div className="grow">
          <label className="label" htmlFor="cal-date">Date</label>
          <input id="cal-date" type="date" className="input" value={draft.date} required onChange={(e) => set({ date: e.target.value })} />
        </div>
        <div className="grow">
          <label className="label" htmlFor="cal-time">Time (optional)</label>
          <input id="cal-time" type="time" className="input" value={draft.time} onChange={(e) => set({ time: e.target.value })} />
        </div>
      </div>
      <label className="label" htmlFor="cal-course">Course (optional)</label>
      <select id="cal-course" className="input" value={draft.course} onChange={(e) => set({ course: e.target.value })}>
        <option value="">None</option>
        {[...courses, ...extra].map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
      <div className="cal-form-btns">
        <button type="submit" className="btn btn-primary grow" disabled={!ok}>{draft.id ? 'Save changes' : 'Add to calendar'}</button>
        <button type="button" className="btn btn-outline" onClick={onCancel}>Cancel</button>
      </div>
      {onDelete && <button type="button" className="cal-delete" onClick={onDelete}>Delete this task</button>}
    </form>
  )
}

function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30000)
    return () => window.clearInterval(t)
  }, [])
  return now
}
