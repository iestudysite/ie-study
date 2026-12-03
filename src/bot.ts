// Free help bot: runs fully in the browser, no AI service.
// Answers come from src/data/bot-faq.json (edit that file to add questions) plus live site data:
// exam dates, sections and instructors (schedule data), prerequisites (study plan) and the question bank.
import faq from './data/bot-faq.json'
import { courses } from './content'
import { byCode, emailOf, examStart, hijriToUtc, readSaved, SAVED_ID, type SchedCourse } from './schedule'
import { getProgress } from './progress'
import { opens, planByCode } from './plan'
import { search } from './study'

export interface BotLink { to: string; label: string }
export interface BotReply { text: string; links?: BotLink[]; chips?: string[] }

interface FaqItem { id: string; q: string; keywords: string[]; a: string; link?: BotLink; dynamic?: string }
const DATA = faq as unknown as { greeting: string; fallback: string; suggestions: string[]; items: FaqItem[] }

export const GREETING = DATA.greeting
export const SUGGESTIONS = DATA.suggestions

// ---------- text normalisation ----------

/** Lower case, no Arabic diacritics, one form of alef / ya / ta marbuta, Arabic digits to 0-9. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[^\p{L}\p{N}+]+/gu, ' ')
    .trim()
}

const STOP = new Set(
  'في من على عن الى الي و او ثم هل وش ايش اش شو كيف متى وين مين ليش كم ما ماذا لماذا هو هي انا انت ابي ابغى ابغا اريد ودي لو سمحت ممكن يا the a an is are to of in on for how what when where do i my me can'.split(' '),
)

/** Words with common Arabic prefixes removed (ال، وال، بال، فال، لل). */
function stem(w: string): string {
  if (w.length > 4) {
    const m = w.match(/^(وال|بال|فال|كال|لل|ال)(.{3,})$/)
    if (m) return m[2]
  }
  return w
}

const tokens = (s: string) => normalize(s).split(' ').filter((w) => w && !STOP.has(w)).map(stem)

/** Edit distance with an early stop: true when a and b differ by at most `max` edits. */
function near(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      best = Math.min(best, cur[j])
    }
    if (best > max) return false
    prev = cur
  }
  return prev[b.length] <= max
}

function wordMatch(q: string, k: string): number {
  if (q === k) return 1
  if (k.length >= 4 && (q.startsWith(k) || k.startsWith(q)) && Math.min(q.length, k.length) >= 3) return 0.8
  const max = k.length >= 7 ? 2 : k.length >= 4 ? 1 : 0
  return max && near(q, k, max) ? 0.7 : 0
}

// ---------- FAQ matching ----------

interface Prepared { item: FaqItem; phrases: { norm: string; words: string[] }[]; title: string[] }
const PREPARED: Prepared[] = DATA.items.map((item) => ({
  item,
  phrases: item.keywords.map((k) => ({ norm: normalize(k), words: tokens(k) })),
  title: tokens(item.q),
}))

function scoreItem(p: Prepared, text: string, words: string[]): number {
  let score = 0
  for (const ph of p.phrases) {
    if (!ph.words.length) continue
    if (` ${text} `.includes(` ${ph.norm} `)) {
      score = Math.max(score, 2 + ph.words.length)
      continue
    }
    // every word of the phrase found (exactly or nearly) in the question
    let sum = 0
    for (const kw of ph.words) sum += Math.max(0, ...words.map((w) => wordMatch(w, kw)))
    const all = ph.words.every((kw) => words.some((w) => wordMatch(w, kw) > 0))
    if (all) score = Math.max(score, 1 + sum)
    else if (sum) score = Math.max(score, (sum / ph.words.length) * 1.2)
  }
  const titleHits = p.title.filter((t) => words.some((w) => wordMatch(w, t) >= 0.8)).length
  return score + titleHits * 0.3
}

function rankFaq(input: string) {
  const text = normalize(input)
  const words = tokens(input)
  return PREPARED.map((p) => ({ p, s: scoreItem(p, text, words) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
}

// ---------- course codes ----------

const AR_PREFIX: Record<string, string> = {
  صنع: 'IE', هعم: 'GE', ريض: 'MATH', فيز: 'PHYS', نجم: 'ENGL', سلم: 'IC', قرا: 'QURN', احص: 'STAT', كيم: 'CHEM', عرب: 'ARAB', تقن: 'CT', ريد: 'ENT', عرض: 'CUR',
}
const ALL_CODES = new Set([...byCode.keys(), ...planByCode.keys()])

/** "IE 251", "ie251", "251 صنع", "صنع 251" or just "251" (when only one course has that number). */
export function findCourseCode(input: string): string | null {
  const t = normalize(input)
  const en = t.match(/\b([a-z]{2,5})\s*(\d{3})\b/)
  if (en) {
    const code = `${en[1].toUpperCase()} ${en[2]}`
    if (ALL_CODES.has(code)) return code
  }
  for (const [ar, pre] of Object.entries(AR_PREFIX)) {
    const m = t.match(new RegExp(`${ar}\\s*(\\d{3})|(\\d{3})\\s*${ar}`))
    if (m) {
      const code = `${pre} ${m[1] ?? m[2]}`
      if (ALL_CODES.has(code)) return code
    }
  }
  const num = t.match(/\b(\d{3})\b/)
  if (num) {
    const hits = [...ALL_CODES].filter((c) => c.endsWith(' ' + num[1]))
    if (hits.length === 1) return hits[0]
    const ie = hits.find((c) => c.startsWith('IE '))
    if (ie) return ie
  }
  return null
}

// ---------- dates ----------

const hijriAr = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const gregAr = new Intl.DateTimeFormat('ar-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

const examTimeAr = (t: string) => t.replace(/ص/g, 'صباحًا').replace(/م(?![ا-ي])/g, 'مساءً').replace(/(^|\s)0(\d)/g, '$1$2')

/** "بعد 12 يوم و 4 ساعات" */
export function leftAr(ms: number): string {
  if (ms <= 0) return 'انتهى'
  const d = Math.floor(ms / 86400000)
  const h = Math.floor((ms % 86400000) / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  if (d > 0) return `باقي ${d} يوم${h ? ` و ${h} ساعة` : ''}`
  if (h > 0) return `باقي ${h} ساعة و ${m} دقيقة`
  return `باقي ${m} دقيقة`
}

function examLine(c: SchedCourse, now = Date.now()): string {
  if (!c.exam) return `${c.code}: ما فيه موعد اختبار نهائي في Edugate.`
  const day = hijriToUtc(c.exam.date)
  const at = examStart(c.exam)
  const date = day === null ? c.exam.date : `${hijriAr.format(day)} (${gregAr.format(day)})`
  const left = at === null ? '' : ` · ${leftAr(at - now)}`
  return `${c.code}: ${date}، الساعة ${examTimeAr(c.exam.time)}${left}`
}

// ---------- answers from site data ----------

const has = (text: string, ...ws: string[]) => ws.some((w) => text.includes(normalize(w)))

function instructorsOf(c: SchedCourse): string[] {
  const names = new Set<string>()
  for (const g of c.groups) for (const s of [g.lecture, ...g.tutorials, ...g.labs]) if (s.instructor) names.add(s.instructor)
  return [...names].map((n) => (emailOf(n) ? `${n} — ${emailOf(n)}` : n))
}

function courseAnswer(code: string, text: string): BotReply {
  const sc = byCode.get(code)
  const pc = planByCode.get(code)
  const bank = courses.find((c) => c.code === code)
  const name = pc?.title ?? sc?.name ?? ''
  const links: BotLink[] = []
  if (bank) links.push({ to: `/c/${bank.id}`, label: `أسئلة ${code}` })

  const wantsExam = has(text, 'اختبار', 'امتحان', 'فاينل', 'نهائي', 'final', 'exam', 'متى', 'موعد', 'كم باقي')
  const wantsPre = has(text, 'متطلب', 'متطلبات', 'قبل', 'يفتح', 'prereq', 'pre', 'سابق', 'اسجل', 'انزل')
  const wantsDoc = has(text, 'دكتور', 'دكاتره', 'مدرس', 'استاذ', 'ايميل', 'instructor', 'doctor', 'email', 'يدرس')
  const wantsSec = has(text, 'شعب', 'شعبه', 'سكشن', 'section', 'وقت', 'اوقات', 'محاضرات')
  const wantsHours = has(text, 'ساعات', 'ساعه', 'hours', 'credit')
  const wantsBank = has(text, 'اسئله', 'سؤال', 'بنك', 'questions')
  const any = wantsExam || wantsPre || wantsDoc || wantsSec || wantsHours || wantsBank

  const lines: string[] = [`${code}${name ? ` · ${name}` : ''}`]
  if ((wantsHours || !any) && (pc || sc)) lines.push(`الساعات: ${pc?.hours ?? sc?.hours}`)
  if (wantsExam || !any) {
    if (sc) lines.push(`الاختبار النهائي: ${examLine(sc).replace(`${code}: `, '')}`)
    else lines.push('ما هو مطروح هذا الترم في بيانات الجدول، فما عندي موعد اختباره.')
  }
  if ((wantsPre || !any) && pc) {
    lines.push(pc.pre?.length ? `المتطلبات السابقة: ${pc.pre.join('، ')}` : 'ما له متطلب سابق.')
    if (pc.co?.length) lines.push(`متطلب متزامن (قبله أو معه): ${pc.co.join('، ')}`)
    if (pc.note) lines.push(`ملاحظة: ${pc.note}`)
    if (pc.minHours) lines.push(`لازم تكون مخلص ${pc.minHours} ساعة.`)
    const next = opens(code)
    if (next.length) lines.push(`يفتح لك: ${next.join('، ')}`)
    if (wantsPre) links.push({ to: '/plan', label: 'الخطة الدراسية' })
  } else if (wantsPre && !pc) {
    lines.push('هذا المقرر مو في خطة الهندسة الصناعية عندي، فما أعرف متطلباته.')
  }
  if (wantsDoc || wantsSec) {
    if (!sc) lines.push('ما عندي شعب لهذا المقرر هذا الترم.')
    else {
      if (wantsDoc) {
        const docs = instructorsOf(sc)
        lines.push(docs.length ? `الدكاترة هذا الترم:\n${docs.map((d) => `• ${d}`).join('\n')}` : 'أسماء الدكاترة مو مكتوبة في Edugate لهذا المقرر.')
      }
      if (wantsSec) lines.push(`عدد الشعب: ${sc.groups.length} (${sc.groups.filter((g) => g.lecture.open).length} مفتوحة). التفاصيل في صانع الجدول.`)
      links.push({ to: '/schedule', label: 'صانع الجدول' })
    }
  }
  if (wantsBank || !any) {
    if (bank) {
      const n = Object.values(bank.lectureData).reduce((a, l) => a + l.questions.length, 0)
      lines.push(`في بنك الأسئلة: ${n} سؤال في ${bank.lectures.length} محاضرة.`)
    } else if (wantsBank) lines.push('هذا المقرر ما نزل له بنك أسئلة للحين.')
  }
  return { text: lines.join('\n'), links: links.length ? links : undefined }
}

function myExams(): BotReply {
  const saved = readSaved(getProgress(SAVED_ID) as Record<string, unknown>)
  if (!saved || !Object.keys(saved.picks).length)
    return {
      text: 'ما عندك جدول محفوظ للحين. سوّ جدولك في صانع الجدول وبعدها أقولك مواعيد اختباراتك كلها. أو اسألني عن مقرر معيّن، مثل: متى اختبار IE 251؟',
      links: [{ to: '/schedule', label: 'صانع الجدول' }],
    }
  const list = Object.keys(saved.picks)
    .map((c) => byCode.get(c)!)
    .filter(Boolean)
    .sort((a, b) => (a.exam ? examStart(a.exam) ?? 0 : Infinity) - (b.exam ? examStart(b.exam) ?? 0 : Infinity))
  return {
    text: `اختباراتك النهائية حسب جدولك:\n${list.map((c) => `• ${examLine(c)}`).join('\n')}`,
    links: [{ to: '/calendar', label: 'التقويم' }],
  }
}

function coursesList(): string {
  return courses.map((c) => `• ${c.code} · ${c.title}`).join('\n')
}

function searchAnswer(q: string): BotReply | null {
  const hits = search(q, 5)
  if (!hits.length) return null
  const more = search(q).length
  return {
    text: `لقيت ${more === 60 ? 'أكثر من 50' : more} سؤال فيه "${q}". أول النتائج:\n${hits.map((h) => `• ${h.course.code}: ${clip(stripTags(h.text), 80)}`).join('\n')}`,
    links: [{ to: `/search?q=${encodeURIComponent(q)}`, label: 'كل النتائج' }],
  }
}

const stripTags = (h: string) => h.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim()
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

// ---------- main ----------

export function answer(input: string): BotReply {
  const raw = input.trim()
  if (!raw) return { text: GREETING, chips: SUGGESTIONS }
  const text = normalize(raw)

  // "ابحث عن ..." / "search ..." → question bank search
  const s = raw.match(/^(?:ابحث|بحث|دور|search)\s*(?:عن|على|for)?\s+(.+)$/i)
  if (s) return searchAnswer(s[1].trim()) ?? { text: `ما لقيت أسئلة فيها "${s[1].trim()}". جرّب كلمة إنجليزية من السؤال.`, links: [{ to: '/search', label: 'البحث' }] }

  const code = findCourseCode(raw)
  if (code) return courseAnswer(code, text)

  const ranked = rankFaq(raw)
  const best = ranked[0]
  if (best && best.s >= 1.6) {
    const it = best.p.item
    if (it.id === 'finals' && has(text, 'اختباراتي', 'جدولي', 'my exams', 'عندي')) return myExams()
    let body = it.a
    if (it.dynamic === 'courses') body += `\n${coursesList()}`
    const chips = ranked.slice(1, 3).filter((x) => x.s >= 1.6).map((x) => x.p.item.q)
    return { text: body, links: it.link ? [it.link] : undefined, chips: chips.length ? chips : undefined }
  }

  // English words that look like course content → search the bank
  if (/[a-z]{3,}/.test(text) && !/[؀-ۿ]/.test(raw)) {
    const found = searchAnswer(raw)
    if (found) return found
  }

  const close = ranked.slice(0, 3).map((x) => x.p.item.q)
  return { text: DATA.fallback, chips: close.length ? close : SUGGESTIONS }
}
