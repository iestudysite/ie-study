import { useState } from 'react'
import { examCount } from '../content'
import type { Entry } from '../progress'
import type { Question } from '../types'

interface Props {
  q: Question
  entry: Entry | undefined
  arabic: boolean
  onAnswer?: (index: number) => void
  onDone?: (done: boolean) => void
  onReset?: () => void
  onSeeNotes?: () => void
  /** exam results: show the answer, no buttons */
  readOnly?: boolean
}

/** Trusted HTML from content files (never user input). */
export function Html({ html, className, as: Tag = 'div', rtl }: { html: string; className?: string; as?: 'div' | 'span'; rtl?: boolean }) {
  return (
    <Tag
      className={className}
      dir={rtl ? 'rtl' : undefined}
      lang={rtl ? 'ar' : undefined}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

export function Tags({ q, onSeeNotes }: { q: Question; onSeeNotes?: () => void }) {
  const times = examCount(q)
  if (!q.final && !q.flag && !q.basis && !(q.sources ?? []).length) return null
  return (
    <div className="tags">
      {q.final && <span className="tag tag-final">FINAL</span>}
      {times >= 2 && <span className="tag tag-repeat">Came {times}×</span>}
      {q.flag && (
        onSeeNotes
          ? <button type="button" className="tag tag-flag" onClick={onSeeNotes}>See notes</button>
          : <span className="tag tag-flag">See notes</span>
      )}
      {(q.sources ?? []).map((s, i) => <Html key={i} as="span" className="tag" html={s} />)}
      {q.basis && <span className="tag tag-basis">Answer: {q.basis}</span>}
    </div>
  )
}

const noop = () => {}

export default function QuestionCard({ q, entry, arabic, onAnswer = noop, onDone = noop, onReset = noop, onSeeNotes, readOnly }: Props) {
  const choice = q.type === 'tf' || q.type === 'mcq'
  return (
    <article className="qcard">
      <Tags q={q} onSeeNotes={onSeeNotes} />
      {q.topic && <div className="topic">{q.topic}</div>}
      <Html className="qtext content" html={q.question} />
      {q.figure_html && <Html className="content" html={q.figure_html} />}
      {choice ? (
        <Choices q={q} entry={entry} arabic={arabic} onAnswer={onAnswer} onReset={onReset} readOnly={readOnly} />
      ) : (
        <Written q={q} done={entry?.d === 1} onDone={onDone} />
      )}
    </article>
  )
}

function Choices({ q, entry, arabic, onAnswer, onReset, readOnly }: Pick<Props, 'q' | 'entry' | 'arabic' | 'readOnly'> & { onAnswer: (i: number) => void; onReset: () => void }) {
  const picked = entry?.a
  const answered = picked !== undefined || !!readOnly
  const correct = picked !== undefined && picked === q.answer
  return (
    <>
      <div className="options">
        {(q.options ?? []).map((opt, i) => {
          let state = ''
          if (answered && i === q.answer) state = 'right'
          else if (answered && i === picked) state = 'wrong'
          return (
            <button
              key={i}
              type="button"
              className={`option ${state}`}
              disabled={answered}
              aria-pressed={picked === i}
              onClick={() => onAnswer(i)}
            >
              <span className="dot">{q.type === 'tf' ? opt[0] : 'ABCDEFGH'[i]}</span>
              <Html as="span" html={opt} />
            </button>
          )
        })}
      </div>
      {answered && (
        <div className={`feedback ${correct ? 'ok' : 'bad'}`} role="status">
          <b>{correct ? 'Correct.' : picked === undefined ? 'Not answered.' : 'Not quite.'}</b>{' '}
          {q.explain_en && <Html as="span" html={q.explain_en} />}
          {arabic && q.explain_ar && <Html className="arabic" rtl html={q.explain_ar} />}
          {!readOnly && <button type="button" className="link-btn" onClick={onReset}>Try again</button>}
        </div>
      )}
    </>
  )
}

function Written({ q, done, onDone }: { q: Question; done: boolean; onDone: (d: boolean) => void }) {
  const [show, setShow] = useState(false)
  return (
    <>
      <div className="row-btns">
        <button type="button" className="btn btn-outline" aria-expanded={show} onClick={() => setShow(!show)}>
          {show ? 'Hide answer' : 'Show answer'}
        </button>
        <button type="button" className={done ? 'btn btn-done' : 'btn btn-outline'} aria-pressed={done} onClick={() => onDone(!done)}>
          {done ? '✓ Done' : 'Mark as done'}
        </button>
      </div>
      {show && (
        q.answer_html
          ? <Html className="answer content" html={q.answer_html} />
          : <p className="muted">No model answer yet.</p>
      )}
    </>
  )
}
