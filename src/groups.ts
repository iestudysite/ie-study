// Course project groups (tables project_groups, project_group_members, project_group_links,
// project_group_requests, group_seekers). SQL: supabase/upgrade-project-groups.sql.
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { schedCourses } from './schedule'

export interface Group {
  id: string
  owner_id: string
  owner_name: string | null
  course: string
  title: string
  description: string
  size: number
  is_open: boolean
  created_at: string
}
export interface Member { group_id: string; user_id: string; name: string | null; course: string }
export interface Request {
  id: string
  group_id: string
  user_id: string
  user_name: string | null
  kind: 'join' | 'invite'
  message: string
  created_at: string
}
export interface Seeker { id: string; user_id: string; user_name: string | null; course: string; note: string; created_at: string }

export const GROUP_COLS = 'id, owner_id, owner_name, course, title, description, size, is_open, created_at'
export const MAX_GROUP_TITLE = 80
export const MAX_GROUP_DESC = 600
export const MAX_NOTE = 300

/** Courses students can open a group for: this term's IE plan courses and IE electives. */
export const GROUP_COURSES = schedCourses.filter((c) => c.level !== 'uni-elective')
export const courseName = (code: string) => schedCourses.find((c) => c.code === code)?.name ?? ''

/** Requests and invites waiting for this student's answer (for the home tile). */
export function useGroupInbox(uid: string | undefined): number {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!supabase || !uid) return
    let live = true
    void (async () => {
      const [mine, inv] = await Promise.all([
        supabase!.from('project_groups').select('id').eq('owner_id', uid),
        supabase!.from('project_group_requests').select('id', { count: 'exact', head: true }).eq('user_id', uid).eq('kind', 'invite'),
      ])
      const ids = ((mine.data as { id: string }[] | null) ?? []).map((g) => g.id)
      let joins = 0
      if (ids.length) {
        const { count } = await supabase!.from('project_group_requests').select('id', { count: 'exact', head: true }).in('group_id', ids).eq('kind', 'join')
        joins = count ?? 0
      }
      if (live) setN(joins + (inv.count ?? 0))
    })()
    return () => {
      live = false
    }
  }, [uid])
  return n
}
