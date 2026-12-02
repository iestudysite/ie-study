import { useEffect, useState } from 'react'
import { useAuth } from '../auth'
import { friendlyError, supabase } from '../supabase'
import { useLevels } from '../pages/auth/Complete'

/** Start of a term: ask the student to update (or confirm) their level. No new approval needed. */
export default function LevelPrompt() {
  const { profile, refresh, preview } = useAuth()
  const levels = useLevels()
  const [term, setTerm] = useState<string | null>(null)
  const [level, setLevel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    supabase
      ?.from('settings')
      .select('term_started_at')
      .maybeSingle()
      .then(({ data }) => setTerm((data as { term_started_at: string | null } | null)?.term_started_at ?? null))
  }, [])

  useEffect(() => {
    if (profile?.level_id) setLevel(String(profile.level_id))
  }, [profile?.level_id])

  if (!supabase || !profile || !term || preview) return null
  const termStart = new Date(term + 'T00:00:00')
  if (profile.level_updated_at && new Date(profile.level_updated_at) >= termStart) return null

  const save = async () => {
    if (!supabase || !level) return
    setBusy(true)
    setError('')
    const { error } = await supabase
      .from('profiles')
      .update({ level_id: Number(level), level_updated_at: new Date().toISOString() })
      .eq('id', profile.id)
    if (error) setError(friendlyError(error.message))
    await refresh()
    setBusy(false)
  }

  return (
    <section className="card form level-prompt" aria-labelledby="lp-title">
      <h2 className="h2" id="lp-title">New term: what is your level now?</h2>
      <div className="row-btns">
        <select className="input grow" aria-label="Your level" value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="" disabled>Choose…</option>
          {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <button className="btn btn-primary" disabled={busy || !level} onClick={save}>Save</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  )
}
