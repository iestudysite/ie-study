import type { ReactNode } from 'react'
import { LogoIcon } from '../../components/Icons'

/** Common frame for sign-in, sign-up and status pages. step = 1..3 shows the sign-up progress bar. */
export default function AuthShell({ step, children }: { step?: 1 | 2 | 3; children: ReactNode }) {
  return (
    <main className="page auth">
      <header className="brand">
        <span className="brand-mark"><LogoIcon /></span>
        <span className="brand-name">IE Study</span>
      </header>
      {step && (
        <div className="steps" aria-label={`Step ${step} of 3`}>
          {[1, 2, 3].map((n) => (
            <span key={n} className={n < step ? 'on' : n === step ? (step === 3 ? 'wait' : 'on') : ''} />
          ))}
        </div>
      )}
      {children}
    </main>
  )
}
