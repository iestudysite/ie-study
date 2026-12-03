import { useState } from 'react'
import { Link } from 'react-router-dom'
import { courses } from '../content'
import { getProgress, localCourses, useProgressVersion } from '../progress'
import { SAVED_ID } from '../schedule'
import { CAL_ID } from '../calendar'
import { GPA_ID } from '../gpa'
import { PLAN_ID } from '../plan'
import { deleteRows } from '../sync'
import { setTheme, useTheme, type ThemePref } from '../theme'
import { setMotion, useMotion } from '../motion'
import { BackIcon } from '../components/Icons'
import ConfirmButton from '../components/Confirm'

export const FEEDBACK_PHONE = '0550675103'
const PHONE_INTL = '966550675103'

const THEMES: { id: ThemePref; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'Same as my device' },
]

export default function Settings() {
  const theme = useTheme()
  const motion = useMotion()
  useProgressVersion()
  const [msg, setMsg] = useState('')

  // question progress = every course row except the special ones
  const special = new Set([SAVED_ID, CAL_ID, GPA_ID, PLAN_ID])
  const studyIds = [...new Set([...courses.map((c) => c.id), ...localCourses()])].filter((c) => !special.has(c))
  const has = (id: string) => Object.keys(getProgress(id)).length > 0
  const hasStudy = studyIds.some(has)

  const reset = async (ids: string[], done: string) => {
    const err = await deleteRows(ids)
    setMsg(err ?? done)
  }

  const RESETS = [
    {
      title: 'My schedule',
      sub: 'Removes your saved timetable. Final exams leave the calendar too.',
      ids: [SAVED_ID],
      has: has(SAVED_ID),
      done: 'Your schedule was reset.',
    },
    {
      title: 'Calendar tasks',
      sub: 'Deletes every assignment, quiz and task you added.',
      ids: [CAL_ID],
      has: has(CAL_ID),
      done: 'Your calendar tasks were deleted.',
    },
    {
      title: 'Study progress',
      sub: 'Clears your answers and marks in every course, so you can start again.',
      ids: studyIds,
      has: hasStudy,
      done: 'Your study progress was reset.',
    },
    {
      title: 'Study plan ticks',
      sub: 'Clears the courses you marked as passed.',
      ids: [PLAN_ID],
      has: has(PLAN_ID),
      done: 'Your study plan ticks were cleared.',
    },
    {
      title: 'GPA data',
      sub: 'Deletes the courses, grades and previous GPA you entered.',
      ids: [GPA_ID],
      has: has(GPA_ID),
      done: 'Your GPA data was deleted.',
    },
  ]

  return (
    <main className="page">
      <Link to="/" className="back-link dark"><BackIcon size={18} />Home</Link>
      <h1 className="h1">Settings</h1>

      <section className="card set-section">
        <h2 className="h2">Appearance</h2>
        <div className="seg small" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => (
            <button key={t.id} role="radio" aria-checked={theme === t.id} className={theme === t.id ? 'on' : ''} onClick={() => setTheme(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="seg small" role="radiogroup" aria-label="Animations">
          <button role="radio" aria-checked={motion} className={motion ? 'on' : ''} onClick={() => setMotion(true)}>Animations on</button>
          <button role="radio" aria-checked={!motion} className={!motion ? 'on' : ''} onClick={() => setMotion(false)}>Animations off</button>
        </div>
      </section>

      <section className="card set-section">
        <h2 className="h2">Start again</h2>
        <p className="muted small" style={{ margin: 0 }}>Each button asks you first. A reset cannot be undone.</p>
        {msg && <p className="form-ok">{msg}</p>}
        {RESETS.map((r) => (
          <div key={r.title} className="set-row">
            <div className="grow">
              <b>{r.title}</b>
              <span className="muted small">{r.has ? r.sub : 'Nothing saved yet.'}</span>
            </div>
            <ConfirmButton
              className="btn btn-danger"
              label="Reset"
              question={`Reset ${r.title.toLowerCase()}? This cannot be undone.`}
              yes="Yes, reset"
              disabled={!r.has}
              onConfirm={() => reset(r.ids, r.done)}
            />
          </div>
        ))}
      </section>

      <FeedbackCard />
    </main>
  )
}

export function FeedbackCard() {
  return (
    <section className="card set-section">
      <h2 className="h2">Notes and ideas</h2>
      <p className="muted small" style={{ margin: 0 }}>Found a mistake or have an idea for the site? Send it to me:</p>
      <a className="phone" href={`tel:${FEEDBACK_PHONE}`} dir="ltr">{FEEDBACK_PHONE}</a>
      <div className="row-btns">
        <a className="btn btn-primary" href={`https://wa.me/${PHONE_INTL}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <a className="btn btn-outline" href={`tel:${FEEDBACK_PHONE}`}>Call</a>
      </div>
    </section>
  )
}
