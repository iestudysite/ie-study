// Duotone icons for the home tiles: a soft filled shape (currentColor at low opacity) under a line drawing.
const line = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}
const soft = { fill: 'currentColor', opacity: 0.18, stroke: 'none' }

function Svg({ children }: { children: React.ReactNode }) {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
      {children}
    </svg>
  )
}

/** Stacked books with a bookmark. */
export const CoursesTileIcon = () => (
  <Svg>
    <rect x="6" y="5" width="15" height="20" rx="2.5" {...soft} />
    <g {...line}>
      <path d="M8 4.5h12a2 2 0 0 1 2 2v18.5H9.5A2.5 2.5 0 0 1 7 22.5v-16a2 2 0 0 1 1-2z" />
      <path d="M7 22.5A2.5 2.5 0 0 1 9.5 20H22" />
      <path d="M13 4.5v7l2.2-1.6 2.3 1.6v-7" />
      <path d="M25 9l2 .6-4.3 17.8a2 2 0 0 1-2.4 1.5L9 27" />
    </g>
  </Svg>
)

/** Weekly timetable grid with filled blocks. */
export const ScheduleTileIcon = () => (
  <Svg>
    <rect x="9" y="13" width="6" height="5" rx="1" {...soft} />
    <rect x="17" y="19" width="6" height="5" rx="1" {...soft} />
    <g {...line}>
      <rect x="4" y="6" width="24" height="21" rx="3" />
      <path d="M4 12h24M10 3.5v5M22 3.5v5M16 12v15M4 18.5h24" />
      <path d="M10 15.5h3M19 21.5h2" />
    </g>
  </Svg>
)

/** Calendar page with a check and a clock. */
export const CalendarTileIcon = () => (
  <Svg>
    <rect x="4" y="7" width="20" height="18" rx="3" {...soft} />
    <g {...line}>
      <path d="M20 26H7a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v6" />
      <path d="M4 12h20M9 3.5v5M19 3.5v5M8.5 18l2.2 2.2 4.3-4.3" />
      <circle cx="23" cy="23" r="5.5" />
      <path d="M23 20.5V23l1.6 1.2" />
    </g>
  </Svg>
)

/** Calculator with a GPA bar. */
export const GpaTileIcon = () => (
  <Svg>
    <rect x="9" y="7" width="14" height="6" rx="1.5" {...soft} />
    <g {...line}>
      <rect x="6" y="3.5" width="20" height="25" rx="3.5" />
      <rect x="9.5" y="7" width="13" height="6" rx="1.5" />
      <path d="M11 17.5h.01M16 17.5h.01M21 17.5h.01M11 22.5h.01M16 22.5h.01M21 20.5v4" />
    </g>
  </Svg>
)

/** Roadmap path with milestones and a flag. */
export const PlanTileIcon = () => (
  <Svg>
    <circle cx="8" cy="24" r="4" {...soft} />
    <g {...line}>
      <circle cx="8" cy="24" r="2.5" />
      <path d="M10.5 24H19a4 4 0 0 0 0-8h-6a4 4 0 0 1 0-8h7" />
      <circle cx="16" cy="16" r="1.4" />
      <path d="M23 4v9M23 4.5h5.5l-1.6 2.2 1.6 2.3H23" />
    </g>
  </Svg>
)

/** Star with a speech bubble (ratings). */
export const RatingsTileIcon = () => (
  <Svg>
    <path d="M14 6l2.4 4.9 5.4.8-3.9 3.8.9 5.3-4.8-2.5-4.8 2.5.9-5.3-3.9-3.8 5.4-.8z" {...soft} />
    <g {...line}>
      <path d="M14 5l2.6 5.3 5.8.9-4.2 4.1 1 5.8L14 18.4l-5.2 2.7 1-5.8-4.2-4.1 5.8-.9z" />
      <path d="M21 22.5h6a1.5 1.5 0 0 1 1.5 1.5v3.5L26 26h-5a1.5 1.5 0 0 1-1.5-1.5V24" />
    </g>
  </Svg>
)

/** Megaphone for the news ticker. */
export const NewsIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...line} strokeWidth={2}>
    <path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1z" />
    <path d="M17 9a4 4 0 0 1 0 6M8 14l1 5h2" />
  </svg>
)

/** Three people around a shared task: project groups. */
export const GroupsTileIcon = () => (
  <Svg>
    <circle cx="16" cy="11" r="5" {...soft} />
    <g {...line}>
      <circle cx="16" cy="10" r="3.6" />
      <path d="M9.5 22.5a6.5 6.5 0 0 1 13 0" />
      <circle cx="7" cy="13" r="2.6" />
      <path d="M2.5 22a4.6 4.6 0 0 1 6-4.3" />
      <circle cx="25" cy="13" r="2.6" />
      <path d="M29.5 22a4.6 4.6 0 0 0-6-4.3" />
      <path d="M8 27h16" />
    </g>
  </Svg>
)

/** Lightning bolt between two quiz cards: head-to-head challenges. */
export const ChallengeTileIcon = () => (
  <Svg>
    <path d="M17 3L9 17h6l-3 12 11-16h-7l4-10z" {...soft} />
    <g {...line}>
      <rect x="2.5" y="8" width="9" height="13" rx="2" transform="rotate(-10 7 14.5)" />
      <rect x="20.5" y="8" width="9" height="13" rx="2" transform="rotate(10 25 14.5)" />
      <path d="M17.5 4L11 16h5.5L14 27l8-13h-5.5l3-10z" />
    </g>
  </Svg>
)

/** Bell for the notifications button. */
export const BellIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" {...line} strokeWidth={2}>
    <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z" />
    <path d="M10 20.5a2 2 0 0 0 4 0" />
  </svg>
)

/** Folder with a cloud (Drive). */
export const DriveTileIcon = () => (
  <Svg>
    <path d="M4 9a2 2 0 0 1 2-2h6l3 3h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" {...soft} />
    <g {...line}>
      <path d="M4 9a2 2 0 0 1 2-2h6l3 3h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <path d="M12.5 21.5h7.5a2.5 2.5 0 0 0 .3-5 3.6 3.6 0 0 0-6.9-.8 2.9 2.9 0 0 0-.9 5.8z" />
    </g>
  </Svg>
)

/** Bar chart (admin dashboard). */
export const DashTileIcon = () => (
  <Svg>
    <rect x="5" y="5" width="22" height="22" rx="4" {...soft} />
    <g {...line}>
      <path d="M5 27h22" />
      <path d="M9 23v-6M14 23V10M19 23v-9M24 23V7" />
    </g>
  </Svg>
)
