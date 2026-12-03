import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { ago, friendlyError, supabase } from '../supabase'
import { setupMissing } from '../announce'
import { readSaved, SAVED_ID } from '../schedule'
import { useProgress } from '../progress'
import {
  courseName, GROUP_COLS, GROUP_COURSES, MAX_GROUP_DESC, MAX_GROUP_TITLE, MAX_NOTE,
  type Group, type Member, type Request, type Seeker,
} from '../groups'
import { BackIcon } from '../components/Icons'
import ConfirmButton from '../components/Confirm'

type Tab = 'groups' | 'looking'
const SETUP_MSG = 'Project groups are not set up yet. The site admin needs to run one database step.'
const errText = (m: string) => (setupMissing(m) ? SETUP_MSG : friendlyError(m))
/** Only https links become clickable; anything else is shown as text. */
const safeUrl = (s: string) => (/^https:\/\/[^\s"<>]+$/i.test(s.trim()) ? s.trim() : null)

interface Data {
  groups: Group[]
  members: Member[]
  requests: Request[]
  seekers: Seeker[]
  links: Map<string, string>
}

export default function Groups() {
  const { profile: me, preview } = useAuth()
  const uid = me?.id ?? ''
  const [tab, setTab] = useState<Tab>('groups')
  const [course, setCourse] = useState('all')
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState<'group' | 'seek' | null>(null)

  const saved = readSaved(useProgress(SAVED_ID) as Record<string, unknown>)
  const myCourses = useMemo(() => (saved ? Object.keys(saved.picks).filter((c) => GROUP_COURSES.some((x) => x.code === c)) : []), [saved])

  const load = useCallback(async () => {
    if (!supabase || !uid) return
    const [g, m, r, s] = await Promise.all([
      supabase.from('project_groups').select(GROUP_COLS).order('created_at', { ascending: false }).limit(500),
      supabase.from('project_group_members').select('group_id, user_id, name, course').order('joined_at'),
      supabase.from('project_group_requests').select('id, group_id, user_id, user_name, kind, message, created_at').order('created_at', { ascending: false }),
      supabase.from('group_seekers').select('id, user_id, user_name, course, note, created_at').order('created_at', { ascending: false }).limit(500),
    ])
    const err = g.error ?? m.error ?? r.error ?? s.error
    setError(err ? errText(err.message) : '')
    const members = (m.data as Member[] | null) ?? []
    const mineIds = members.filter((x) => x.user_id === uid).map((x) => x.group_id)
    let links = new Map<string, string>()
    if (mineIds.length) {
      const l = await supabase.from('project_group_links').select('group_id, link').in('group_id', mineIds)
      links = new Map(((l.data as { group_id: string; link: string }[] | null) ?? []).map((x) => [x.group_id, x.link]))
    }
    setData({
      groups: (g.data as Group[] | null) ?? [],
      members,
      requests: (r.data as Request[] | null) ?? [],
      seekers: (s.data as Seeker[] | null) ?? [],
      links,
    })
  }, [uid])

  useEffect(() => {
    void load()
  }, [load])

  /** Runs a write, shows its error, reloads. Returns true on success. */
  const run = useCallback(async (fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await fn()
    if (error) setError(errText(error.message))
    else setError('')
    await load()
    return !error
  }, [load])

  const membersOf = useCallback((gid: string) => data?.members.filter((x) => x.group_id === gid) ?? [], [data])
  const myGroupIds = new Set(data?.members.filter((x) => x.user_id === uid).map((x) => x.group_id) ?? [])
  const myGroups = data?.groups.filter((g) => myGroupIds.has(g.id)) ?? []
  const inCourse = new Set(myGroups.map((g) => g.course))
  const owned = data?.groups.filter((g) => g.owner_id === uid) ?? []
  const groupById = new Map(data?.groups.map((g) => [g.id, g]) ?? [])

  const invitesToMe = data?.requests.filter((r) => r.kind === 'invite' && r.user_id === uid) ?? []
  const joinsToMe = data?.requests.filter((r) => r.kind === 'join' && owned.some((g) => g.id === r.group_id)) ?? []

  const shownGroups = (data?.groups ?? []).filter((g) => !myGroupIds.has(g.id) && (course === 'all' || g.course === course))
  const shownSeekers = (data?.seekers ?? []).filter((s) => course === 'all' || s.course === course)
  const mySeeks = (data?.seekers ?? []).filter((s) => s.user_id === uid)

  const accept = (r: Request) => run(() => supabase!.rpc('accept_group_request', { p_id: r.id }))
  const removeRequest = (r: Request) => run(() => supabase!.from('project_group_requests').delete().eq('id', r.id))

  return (
    <main className="page">
      <Link to="/" className="back-link dark"><BackIcon size={18} />Home</Link>
      <div>
        <h1 className="h1">Project groups</h1>
        <p className="muted small sched-sub">Find teammates for a course project: open a group, ask to join one, or say you are looking and let group owners invite you.</p>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {preview && <p className="admin-note">Preview: you can look around, but creating groups and requests is off.</p>}
      {data === null && !error && <p className="muted">Loading…</p>}

      {(invitesToMe.length > 0 || joinsToMe.length > 0) && (
        <section className="stack">
          <h2 className="h2">Waiting for your answer</h2>
          {invitesToMe.map((r) => {
            const g = groupById.get(r.group_id)
            return (
              <article key={r.id} className="card grp-req">
                <span className="grp-kind invite">Invite</span>
                <span className="row-title" dir="auto">{g ? `${g.owner_name ?? 'A student'} invites you to “${g.title}”` : 'Group invite'}</span>
                <span className="row-meta">{g?.course} · {g ? `${membersOf(g.id).length} of ${g.size} members` : ''} · {ago(r.created_at)}</span>
                {r.message && <p className="ann-body" dir="auto">{r.message}</p>}
                <div className="row-btns">
                  <button className="btn-small primary" disabled={preview} onClick={() => accept(r)}>Join group</button>
                  <button className="btn-small" disabled={preview} onClick={() => removeRequest(r)}>Decline</button>
                </div>
              </article>
            )
          })}
          {joinsToMe.map((r) => {
            const g = groupById.get(r.group_id)
            return (
              <article key={r.id} className="card grp-req">
                <span className="grp-kind join">Join request</span>
                <span className="row-title" dir="auto">{r.user_name ?? 'A student'} wants to join “{g?.title}”</span>
                <span className="row-meta">{g?.course} · {ago(r.created_at)}</span>
                {r.message && <p className="ann-body" dir="auto">{r.message}</p>}
                <div className="row-btns">
                  <button className="btn-small primary" disabled={preview} onClick={() => accept(r)}>Accept</button>
                  <button className="btn-small" disabled={preview} onClick={() => removeRequest(r)}>Decline</button>
                </div>
              </article>
            )
          })}
        </section>
      )}

      {myGroups.length > 0 && (
        <section className="stack">
          <h2 className="h2">Your groups</h2>
          {myGroups.map((g) => (
            <MyGroup key={g.id} g={g} uid={uid} preview={preview} members={membersOf(g.id)} link={data?.links.get(g.id) ?? ''}
              pending={data?.requests.filter((r) => r.group_id === g.id && r.kind === 'invite') ?? []} run={run} onCancel={removeRequest} />
          ))}
        </section>
      )}

      <div className="seg small" role="group" aria-label="Show">
        <button className={tab === 'groups' ? 'on' : ''} onClick={() => setTab('groups')}>Open groups</button>
        <button className={tab === 'looking' ? 'on' : ''} onClick={() => setTab('looking')}>Looking for a group</button>
      </div>

      <div className="grp-bar">
        <select className="input grow" value={course} onChange={(e) => setCourse(e.target.value)} aria-label="Course">
          <option value="all">All courses</option>
          <CourseOptions mine={myCourses} />
        </select>
        {tab === 'groups'
          ? <button className="btn btn-primary" onClick={() => setForm(form === 'group' ? null : 'group')}>{form === 'group' ? 'Close' : '+ New group'}</button>
          : <button className="btn btn-primary" onClick={() => setForm(form === 'seek' ? null : 'seek')}>{form === 'seek' ? 'Close' : "+ I'm looking"}</button>}
      </div>

      {tab === 'groups' && form === 'group' && (
        <NewGroup preview={preview} mine={myCourses} start={course !== 'all' ? course : myCourses[0] ?? ''} taken={inCourse}
          onDone={async (ok) => { if (ok) setForm(null) }} run={run} />
      )}
      {tab === 'looking' && form === 'seek' && (
        <NewSeek preview={preview} mine={myCourses} start={course !== 'all' ? course : myCourses[0] ?? ''} taken={inCourse}
          onDone={(ok) => { if (ok) setForm(null) }} run={run} />
      )}

      {tab === 'groups' && data && (
        <div className="stack">
          {shownGroups.map((g) => {
            const ms = membersOf(g.id)
            const full = ms.length >= g.size
            const myReq = data.requests.find((r) => r.group_id === g.id && r.user_id === uid)
            return (
              <article key={g.id} className="card grp">
                <GroupHead g={g} count={ms.length} />
                {g.description && <p className="ann-body" dir="auto">{g.description}</p>}
                <MemberList members={ms} ownerId={g.owner_id} />
                {inCourse.has(g.course) ? (
                  <span className="muted small">You are already in a group for {g.course}.</span>
                ) : myReq?.kind === 'invite' ? (
                  <span className="muted small">You have an invite to this group above.</span>
                ) : myReq ? (
                  <div className="row-btns">
                    <span className="grp-sent">Request sent</span>
                    <button className="btn-small" disabled={preview} onClick={() => removeRequest(myReq)}>Cancel</button>
                  </div>
                ) : full || !g.is_open ? (
                  <span className="muted small">{full ? 'This group is full.' : 'The owner closed this group.'}</span>
                ) : (
                  <AskToJoin g={g} preview={preview} run={run} />
                )}
              </article>
            )
          })}
          {shownGroups.length === 0 && (
            <div className="empty">{course === 'all' ? 'No open groups yet. Start one, or post that you are looking.' : `No groups for ${course} yet. Start one!`}</div>
          )}
        </div>
      )}

      {tab === 'looking' && data && (
        <div className="stack">
          {shownSeekers.map((s) => {
            const mine = s.user_id === uid
            const myGroup = owned.find((g) => g.course === s.course)
            const room = myGroup && myGroup.is_open && membersOf(myGroup.id).length < myGroup.size
            const invited = myGroup && data.requests.find((r) => r.group_id === myGroup.id && r.user_id === s.user_id)
            return (
              <article key={s.id} className="card grp">
                <div className="ann-top">
                  <span className="grp-course">{s.course}</span>
                  <span className="muted small">{ago(s.created_at)}</span>
                </div>
                <span className="row-title" dir="auto">{mine ? 'You' : s.user_name ?? 'A student'} <span className="muted small">is looking for a group</span></span>
                <span className="row-meta">{courseName(s.course)}</span>
                {s.note && <p className="ann-body" dir="auto">{s.note}</p>}
                {mine ? (
                  <ConfirmButton className="cal-delete" label="Remove my post" question="Remove your “looking for a group” post?" yes="Yes, remove"
                    onConfirm={() => { void run(() => supabase!.from('group_seekers').delete().eq('id', s.id)) }} />
                ) : invited ? (
                  <span className="grp-sent">{invited.kind === 'invite' ? `Invited to “${myGroup!.title}”` : 'They asked to join your group (see above)'}</span>
                ) : room ? (
                  <InviteButton g={myGroup!} seeker={s} preview={preview} run={run} />
                ) : myGroup ? (
                  <span className="muted small">Your {s.course} group is full or closed.</span>
                ) : (
                  <span className="muted small">Open a group for {s.course} to invite them.</span>
                )}
              </article>
            )
          })}
          {shownSeekers.length === 0 && <div className="empty">Nobody is looking{course === 'all' ? '' : ` for a ${course} group`} right now.</div>}
          {mySeeks.length > 0 && <p className="muted small">Your post is removed once you join a group for that course.</p>}
        </div>
      )}
    </main>
  )
}

type Run = (fn: () => PromiseLike<{ error: { message: string } | null }>) => Promise<boolean>

function CourseOptions({ mine }: { mine: string[] }) {
  const opt = (code: string) => <option key={code} value={code}>{code} · {courseName(code)}</option>
  return (
    <>
      {mine.length > 0 && <optgroup label="Your schedule">{mine.map(opt)}</optgroup>}
      <optgroup label="All IE courses">{GROUP_COURSES.map((c) => opt(c.code))}</optgroup>
    </>
  )
}

function GroupHead({ g, count }: { g: Group; count: number }) {
  const full = count >= g.size
  return (
    <>
      <div className="ann-top">
        <span className="grp-course">{g.course}</span>
        <span className={`grp-count${full ? ' full' : ''}`}>{count} / {g.size}{full ? ' · full' : !g.is_open ? ' · closed' : ''}</span>
      </div>
      <h3 className="ann-title" dir="auto">{g.title}</h3>
      <span className="row-meta">{courseName(g.course)} · by {g.owner_name ?? 'a student'} · {ago(g.created_at)}</span>
    </>
  )
}

function MemberList({ members, ownerId, onRemove }: { members: Member[]; ownerId: string; onRemove?: (m: Member) => void }) {
  return (
    <div className="chips wrap">
      {members.map((m) => (
        <span key={m.user_id} className="chip-static" dir="auto">
          {m.name ?? 'Student'}{m.user_id === ownerId && <span className="grp-owner">owner</span>}
          {onRemove && m.user_id !== ownerId && (
            <button className="grp-x" aria-label={`Remove ${m.name ?? 'member'}`} onClick={() => onRemove(m)}>×</button>
          )}
        </span>
      ))}
    </div>
  )
}

function AskToJoin({ g, preview, run }: { g: Group; preview: boolean; run: Run }) {
  const [open, setOpen] = useState(false)
  const [msg, setMsg] = useState('')
  if (!open) return <button className="btn-small primary" disabled={preview} onClick={() => setOpen(true)}>Ask to join</button>
  return (
    <div className="stack">
      <textarea className="input textarea" dir="auto" rows={2} maxLength={MAX_NOTE} value={msg} onChange={(e) => setMsg(e.target.value)}
        placeholder="A short note to the owner (optional), e.g. your section or what you can do" />
      <div className="row-btns">
        <button className="btn-small primary" disabled={preview}
          onClick={() => void run(() => supabase!.from('project_group_requests').insert({ group_id: g.id, kind: 'join', message: msg.trim() }))}>Send request</button>
        <button className="btn-small" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  )
}

function InviteButton({ g, seeker, preview, run }: { g: Group; seeker: Seeker; preview: boolean; run: Run }) {
  return (
    <button className="btn-small primary" disabled={preview}
      onClick={() => void run(() => supabase!.from('project_group_requests').insert({ group_id: g.id, user_id: seeker.user_id, kind: 'invite' }))}>
      Invite to “{g.title}”
    </button>
  )
}

function MyGroup({ g, uid, preview, members, link, pending, run, onCancel }: {
  g: Group; uid: string; preview: boolean; members: Member[]; link: string; pending: Request[]; run: Run; onCancel: (r: Request) => void
}) {
  const isOwner = g.owner_id === uid
  const [edit, setEdit] = useState(false)
  const [title, setTitle] = useState(g.title)
  const [desc, setDesc] = useState(g.description)
  const [size, setSize] = useState(g.size)
  const [chat, setChat] = useState(link)
  useEffect(() => setChat(link), [link])
  const url = safeUrl(link)

  const save = async () => {
    const ok = await run(() => supabase!.from('project_groups').update({ title: title.trim(), description: desc.trim(), size }).eq('id', g.id))
    if (ok && chat.trim() !== link) await run(() => supabase!.from('project_group_links').upsert({ group_id: g.id, link: chat.trim() }))
    if (ok) setEdit(false)
  }

  return (
    <article className="card grp mine">
      <GroupHead g={g} count={members.length} />
      {g.description && !edit && <p className="ann-body" dir="auto">{g.description}</p>}
      <MemberList members={members} ownerId={g.owner_id}
        onRemove={isOwner && !preview ? (m) => void run(() => supabase!.from('project_group_members').delete().eq('group_id', g.id).eq('user_id', m.user_id)) : undefined} />
      <div className="grp-link">
        <span className="label">Group chat</span>
        {url ? <a href={url} target="_blank" rel="noopener noreferrer nofollow" dir="ltr">{url}</a>
          : link ? <span dir="auto">{link}</span>
          : <span className="muted small">{isOwner ? 'Add a WhatsApp or Telegram link so members can talk. Only members see it.' : 'The owner has not added a chat link yet.'}</span>}
      </div>
      {isOwner && pending.length > 0 && (
        <div className="stack">
          <span className="label">Invites waiting</span>
          {pending.map((r) => (
            <div key={r.id} className="row-btns grp-pending">
              <span className="grow" dir="auto">{r.user_name ?? 'Student'}</span>
              <button className="btn-small" disabled={preview} onClick={() => onCancel(r)}>Cancel invite</button>
            </div>
          ))}
        </div>
      )}

      {isOwner && edit && (
        <div className="stack">
          <label className="label">Title</label>
          <input className="input" dir="auto" value={title} maxLength={MAX_GROUP_TITLE} onChange={(e) => setTitle(e.target.value)} />
          <label className="label">Description</label>
          <textarea className="input textarea" dir="auto" rows={3} maxLength={MAX_GROUP_DESC} value={desc} onChange={(e) => setDesc(e.target.value)} />
          <label className="label">Group size (members including you)</label>
          <SizePicker value={size} min={Math.max(2, members.length)} onChange={setSize} />
          <label className="label">Group chat link <span className="muted">(only members see it)</span></label>
          <input className="input" dir="ltr" value={chat} maxLength={300} placeholder="https://chat.whatsapp.com/…" onChange={(e) => setChat(e.target.value)} />
          <div className="row-btns">
            <button className="btn btn-primary" disabled={preview || !title.trim()} onClick={() => void save()}>Save</button>
            <button className="btn btn-outline" onClick={() => setEdit(false)}>Cancel</button>
          </div>
        </div>
      )}

      <div className="row-btns">
        {isOwner && !edit && <button className="btn-small" onClick={() => setEdit(true)}>Edit</button>}
        {isOwner && (
          <button className="btn-small" disabled={preview}
            onClick={() => void run(() => supabase!.from('project_groups').update({ is_open: !g.is_open }).eq('id', g.id))}>
            {g.is_open ? 'Close to new members' : 'Reopen'}
          </button>
        )}
      </div>
      {isOwner ? (
        <ConfirmButton className="cal-delete" label="Delete group" question={`Delete “${g.title}” for all ${members.length} members?`} disabled={preview}
          onConfirm={() => { void run(() => supabase!.from('project_groups').delete().eq('id', g.id)) }} />
      ) : (
        <ConfirmButton className="cal-delete" label="Leave group" question={`Leave “${g.title}”?`} yes="Yes, leave" disabled={preview}
          onConfirm={() => { void run(() => supabase!.from('project_group_members').delete().eq('group_id', g.id).eq('user_id', uid)) }} />
      )}
    </article>
  )
}

function SizePicker({ value, min, onChange }: { value: number; min: number; onChange: (n: number) => void }) {
  return (
    <div className="chips wrap" role="group" aria-label="Group size">
      {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
        <button key={n} type="button" className={`chip${value === n ? ' on' : ''}`} disabled={n < min} onClick={() => onChange(n)}>{n}</button>
      ))}
    </div>
  )
}

function NewGroup({ preview, mine, start, taken, run, onDone }: {
  preview: boolean; mine: string[]; start: string; taken: Set<string>; run: Run; onDone: (ok: boolean) => void
}) {
  const [course, setCourse] = useState(start)
  const [title, setTitle] = useState('')
  const [desc, setDesc] = useState('')
  const [size, setSize] = useState(4)
  const [chat, setChat] = useState('')
  const [busy, setBusy] = useState(false)
  const blocked = taken.has(course)

  const create = async () => {
    setBusy(true)
    let id = ''
    let ok = await run(async () => {
      const r = await supabase!.from('project_groups').insert({ course, title: title.trim(), description: desc.trim(), size }).select('id').single()
      id = (r.data as { id: string } | null)?.id ?? ''
      return r
    })
    // the chat link lives in its own table (members only), saved right after the group exists
    if (ok && id && chat.trim()) ok = await run(() => supabase!.from('project_group_links').upsert({ group_id: id, link: chat.trim() }))
    setBusy(false)
    onDone(ok)
  }

  return (
    <section className="card form">
      <h2 className="h2" style={{ margin: 0 }}>New project group</h2>
      <label className="label" htmlFor="gc">Course</label>
      <select id="gc" className="input" value={course} onChange={(e) => setCourse(e.target.value)}>
        <option value="" disabled>Choose a course</option>
        <CourseOptions mine={mine} />
      </select>
      {blocked && <p className="form-error">You are already in a group for {course}.</p>}
      <label className="label" htmlFor="gt">Title</label>
      <input id="gt" className="input" dir="auto" value={title} maxLength={MAX_GROUP_TITLE} placeholder="e.g. Facility layout project, section 3"
        onChange={(e) => setTitle(e.target.value)} />
      <label className="label" htmlFor="gd">Description <span className="muted">(optional)</span></label>
      <textarea id="gd" className="input textarea" dir="auto" rows={3} maxLength={MAX_GROUP_DESC} value={desc}
        placeholder="Your section, the idea, what kind of teammates you need" onChange={(e) => setDesc(e.target.value)} />
      <span className="label">Group size (members including you)</span>
      <SizePicker value={size} min={2} onChange={setSize} />
      <label className="label" htmlFor="gl">Group chat link <span className="muted">(optional, only members see it)</span></label>
      <input id="gl" className="input" dir="ltr" value={chat} maxLength={300} placeholder="https://chat.whatsapp.com/…"
        onChange={(e) => setChat(e.target.value)} />
      <button className="btn btn-primary" disabled={preview || busy || !course || blocked || !title.trim()} onClick={() => void create()}>
        {busy ? 'Creating…' : 'Create group'}
      </button>
    </section>
  )
}

function NewSeek({ preview, mine, start, taken, run, onDone }: {
  preview: boolean; mine: string[]; start: string; taken: Set<string>; run: Run; onDone: (ok: boolean) => void
}) {
  const [course, setCourse] = useState(start)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const blocked = taken.has(course)

  const post = async () => {
    setBusy(true)
    const ok = await run(() => supabase!.from('group_seekers').upsert({ course, note: note.trim() }, { onConflict: 'user_id,course' }))
    setBusy(false)
    onDone(ok)
  }

  return (
    <section className="card form">
      <h2 className="h2" style={{ margin: 0 }}>I'm looking for a group</h2>
      <p className="muted small" style={{ margin: 0 }}>Group owners of this course see your post and can send you an invite. You choose whether to accept.</p>
      <label className="label" htmlFor="sc">Course</label>
      <select id="sc" className="input" value={course} onChange={(e) => setCourse(e.target.value)}>
        <option value="" disabled>Choose a course</option>
        <CourseOptions mine={mine} />
      </select>
      {blocked && <p className="form-error">You are already in a group for {course}.</p>}
      <label className="label" htmlFor="sn">About you <span className="muted">(optional)</span></label>
      <textarea id="sn" className="input textarea" dir="auto" rows={2} maxLength={MAX_NOTE} value={note}
        placeholder="Your section, skills, or the topic you like" onChange={(e) => setNote(e.target.value)} />
      <button className="btn btn-primary" disabled={preview || busy || !course || blocked} onClick={() => void post()}>
        {busy ? 'Posting…' : 'Post'}
      </button>
    </section>
  )
}
