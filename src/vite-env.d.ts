/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  /** client-side hint only; the database trigger enforces the real rule */
  readonly VITE_ALLOWED_EMAIL_DOMAIN?: string
}
