// Engineering-themed illustrations (inline SVG, no image files).

function gearPath(cx: number, cy: number, r: number, teeth: number, depth: number): string {
  const pts: string[] = []
  const step = (Math.PI * 2) / teeth
  for (let i = 0; i < teeth; i++) {
    const a = i * step
    const corners = [
      [a - step * 0.25, r],
      [a - step * 0.15, r + depth],
      [a + step * 0.15, r + depth],
      [a + step * 0.25, r],
    ]
    for (const [ang, rad] of corners) pts.push(`${(cx + Math.cos(ang) * rad).toFixed(2)},${(cy + Math.sin(ang) * rad).toFixed(2)}`)
  }
  return `M${pts.join('L')}Z`
}

const BIG = gearPath(0, 0, 34, 12, 7)
const SMALL = gearPath(0, 0, 20, 8, 6)

/** Hero picture: meshing gears over a blueprint grid with a rising control chart. */
export function HeroArt() {
  return (
    <svg className="hero-art" viewBox="0 0 240 180" aria-hidden="true">
      <defs>
        <pattern id="bp-grid" width="12" height="12" patternUnits="userSpaceOnUse">
          <path d="M12 0H0V12" fill="none" stroke="#ffffff" strokeOpacity=".09" strokeWidth="1" />
        </pattern>
      </defs>
      <rect x="8" y="14" width="224" height="150" rx="16" fill="url(#bp-grid)" />
      {/* chart */}
      <path d="M22 140 L60 118 L92 126 L128 92 L160 100 L196 58" fill="none" stroke="#f3dca6" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="hero-line" />
      <path d="M22 140 L60 118 L92 126 L128 92 L160 100 L196 58 L196 160 L22 160Z" fill="#e2b65a" opacity=".12" />
      {[[60, 118], [92, 126], [128, 92], [160, 100], [196, 58]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="4" fill="#13254b" stroke="#f3dca6" strokeWidth="2.5" />
      ))}
      <path d="M22 76 H214" stroke="#ffffff" strokeOpacity=".28" strokeDasharray="4 6" />
      {/* ruler */}
      <g transform="translate(20 28) rotate(-8)">
        <rect width="86" height="14" rx="3" fill="#e2b65a" opacity=".9" />
        {Array.from({ length: 9 }, (_, i) => (
          <path key={i} d={`M${8 + i * 9} 0v${i % 2 ? 4 : 7}`} stroke="#13254b" strokeWidth="1.5" />
        ))}
      </g>
      {/* gears */}
      <g transform="translate(184 128)">
        <g className="gear-spin">
          <path d={BIG} fill="#e2b65a" />
          <circle r="14" fill="#13254b" />
          <circle r="6" fill="#e2b65a" />
        </g>
      </g>
      <g transform="translate(140 158)">
        <g className="gear-spin rev">
          <path d={SMALL} fill="#ffffff" opacity=".9" />
          <circle r="8" fill="#1f3d70" />
          <circle r="3.5" fill="#ffffff" />
        </g>
      </g>
    </svg>
  )
}

/** Small stopwatch for the next-exam card. */
export function ExamArt() {
  return (
    <svg className="exam-art" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="36" r="22" fill="currentColor" opacity=".14" />
      <circle cx="32" cy="36" r="19" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M26 8h12M32 8v9M48 18l3-3" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <path d="M32 36V24" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className="exam-hand" />
      <circle cx="32" cy="36" r="3" fill="currentColor" />
    </svg>
  )
}

/** Challenges hero: two speech-bubble shields facing off with a lightning bolt between them. */
export function ChallengeArt() {
  return (
    <svg className="ch-art" viewBox="0 0 120 96" aria-hidden="true">
      <circle cx="60" cy="48" r="40" fill="#e2b65a" opacity=".14" />
      <g className="ch-art-l">
        <path d="M14 26h34a6 6 0 0 1 6 6v20a6 6 0 0 1-6 6H30l-10 9v-9h-6a6 6 0 0 1-6-6V32a6 6 0 0 1 6-6z" fill="#1f3d70" stroke="#f3dca6" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M22 42l5 5 9-10" fill="none" stroke="#f3dca6" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <g className="ch-art-r">
        <path d="M106 26H72a6 6 0 0 0-6 6v20a6 6 0 0 0 6 6h18l10 9v-9h6a6 6 0 0 0 6-6V32a6 6 0 0 0-6-6z" fill="#e2b65a" stroke="#13254b" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M82 37v10M82 52v.5M92 37v10M92 52v.5" stroke="#13254b" strokeWidth="3" strokeLinecap="round" />
      </g>
      <path className="ch-art-bolt" d="M63 10L52 44h9l-5 30 16-38h-10l6-26z" fill="#f3dca6" stroke="#13254b" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  )
}
