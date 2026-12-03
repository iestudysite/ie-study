// Where the Supabase session is kept in the browser.
//
// localStorage belongs to one exact host, so every Cloudflare Pages preview deploy
// (<branch>.ie-study.pages.dev) started with no session and asked students to sign in again.
// The session is also mirrored into cookies on the site's own domain (ie-study.pages.dev),
// which all its preview subdomains can read. localStorage stays as the fallback, so nobody
// is signed out by this change, and localhost keeps using localStorage only.

const CHUNK = 3000 // cookie values are capped near 4 KB
const MAX_CHUNKS = 8
const MAX_AGE = 60 * 60 * 24 * 400 // browsers cap cookie life at 400 days

/** ie-study.pages.dev for the live site and its previews; null for localhost and other hosts. */
function sharedDomain(): string | null {
  const parts = location.hostname.split('.')
  if (parts.length >= 3 && parts.slice(-2).join('.') === 'pages.dev') return parts.slice(-3).join('.')
  return null
}

const DOMAIN = typeof location === 'undefined' ? null : sharedDomain()

const name = (key: string, i: number | 'n') => `${key.replace(/[^A-Za-z0-9-]/g, '_')}.${i}`

function readCookie(n: string): string | null {
  const hit = document.cookie.split('; ').find((c) => c.startsWith(n + '='))
  return hit ? hit.slice(n.length + 1) : null
}

function writeCookie(n: string, v: string, maxAge: number) {
  document.cookie = `${n}=${v}; Domain=${DOMAIN}; Path=/; Max-Age=${maxAge}; SameSite=Lax; Secure`
}

function cookieGet(key: string): string | null {
  const count = Number(readCookie(name(key, 'n')))
  if (!count) return null
  let out = ''
  for (let i = 0; i < count; i++) {
    const part = readCookie(name(key, i))
    if (part === null) return null // half-written: ignore
    out += part
  }
  try {
    return decodeURIComponent(out)
  } catch {
    return null
  }
}

function cookieRemove(key: string) {
  writeCookie(name(key, 'n'), '', 0)
  for (let i = 0; i < MAX_CHUNKS; i++) writeCookie(name(key, i), '', 0)
}

function cookieSet(key: string, value: string) {
  const enc = encodeURIComponent(value)
  const count = Math.ceil(enc.length / CHUNK)
  if (count > MAX_CHUNKS) return cookieRemove(key) // too big: localStorage only
  for (let i = 0; i < count; i++) writeCookie(name(key, i), enc.slice(i * CHUNK, (i + 1) * CHUNK), MAX_AGE)
  for (let i = count; i < MAX_CHUNKS; i++) writeCookie(name(key, i), '', 0)
  writeCookie(name(key, 'n'), String(count), MAX_AGE)
}

function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export const authStorage = {
  getItem(key: string): string | null {
    return (DOMAIN && cookieGet(key)) || lsGet(key)
  },
  setItem(key: string, value: string) {
    try {
      localStorage.setItem(key, value)
    } catch {
      /* private mode */
    }
    if (DOMAIN) cookieSet(key, value)
  },
  removeItem(key: string) {
    try {
      localStorage.removeItem(key)
    } catch {
      /* private mode */
    }
    if (DOMAIN) cookieRemove(key)
  },
}
