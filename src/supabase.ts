// Supabase client. Uses only the public anon key; all security is in RLS policies.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { authStorage } from './authStorage'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

/** null when .env.local / Cloudflare env vars are not set yet. */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: authStorage },
      })
    : null

export const ALLOWED_DOMAIN = (import.meta.env.VITE_ALLOWED_EMAIL_DOMAIN || 'student.ksu.edu.sa').toLowerCase()

export type Role = 'student' | 'rep' | 'admin' | 'editor'
export type Status = 'pending' | 'approved' | 'rejected' | 'blocked'

export interface Profile {
  id: string
  email: string
  full_name: string | null
  phone: string | null
  level_id: number | null
  level_updated_at: string | null
  role: Role
  status: Status
  rep_level_id: number | null
  approved_at: string | null
  created_at: string
}

export const ROLE_LABELS: Record<Role, string> = { student: 'Student', rep: 'Level rep', admin: 'Admin', editor: 'Editor' }
export const STATUS_LABELS: Record<Status, string> = { pending: 'Waiting', approved: 'Approved', rejected: 'Rejected', blocked: 'Blocked' }

/** "2 h ago", "3 d ago" */
export function ago(iso: string | null | undefined): string {
  if (!iso) return ''
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

export interface Level {
  id: number
  name: string
}

export const PROFILE_COLS =
  'id, email, full_name, phone, level_id, level_updated_at, role, status, rep_level_id, approved_at, created_at'

/** Turn Supabase error text into something a student can act on. */
export function friendlyError(message: string | undefined): string {
  const m = (message ?? '').toLowerCase()
  if (m.includes('database error saving new user') || m.includes('only') && m.includes('emails can register'))
    return `Only @${ALLOWED_DOMAIN} emails can register.`
  if (m.includes('invalid login credentials')) return 'Wrong email or password.'
  if (m.includes('expired') || m.includes('invalid') && (m.includes('otp') || m.includes('token')))
    return 'The code is wrong or has expired. Use the newest email, or send a new code.'
  if (m.includes('rate limit') || m.includes('security purposes'))
    return 'Too many tries. Wait a minute and try again.'
  if (m.includes('signups not allowed') || m.includes('user not found'))
    return 'No account with this email yet. Create one first.'
  if (m.includes('failed to fetch') || m.includes('network')) return 'No connection. Check your internet and try again.'
  return message || 'Something went wrong. Try again.'
}
