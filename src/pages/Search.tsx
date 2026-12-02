import { useDeferredValue } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { splitShort, TYPE_LABELS } from '../content'
import { search } from '../study'
import { BackIcon } from '../components/Icons'

/** Search every question, option, answer and explanation in all courses. */
export default function Search() {
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const deferred = useDeferredValue(query)
  const hits = search(deferred)

  return (
    <main className="page reading">
      <Link to="/" className="back-link dark"><BackIcon size={18} />My courses</Link>
      <h1 className="h1">Search</h1>
      <input
        className="input"
        type="search"
        placeholder="Search questions and answers"
        aria-label="Search questions and answers"
        autoFocus
        value={query}
        onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}
      />
      {deferred.trim().length >= 2 && (
        <p className="muted small">{hits.length === 60 ? 'First 60 results' : `${hits.length} result${hits.length === 1 ? '' : 's'}`}</p>
      )}
      <div className="stack">
        {hits.map((h) => {
          const lec = h.course.lectureData[h.lectureId]
          const { num, name } = splitShort(lec.short)
          return (
            <Link key={h.q.id} to={`/c/${h.course.id}/${lec.id}?t=${h.q.type}&q=${h.index}`} className="card hit">
              <span className="row-meta">
                {h.course.code} · {num} {name} · {TYPE_LABELS[h.q.type]} {h.index}
                {h.q.final && <span className="tag tag-final">FINAL</span>}
              </span>
              <span className="hit-text">{h.text.length > 180 ? h.text.slice(0, 180) + '…' : h.text}</span>
              {h.snippet && <span className="hit-snippet">Answer: {h.snippet}</span>}
            </Link>
          )
        })}
      </div>
    </main>
  )
}
