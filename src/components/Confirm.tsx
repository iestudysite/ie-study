import { useState, type ReactNode } from 'react'

/** A button that asks "Are you sure?" inline before running a destructive action. */
export default function ConfirmButton({
  label,
  question,
  yes = 'Yes, delete',
  onConfirm,
  disabled,
  className = 'btn btn-danger',
}: {
  label: ReactNode
  question: string
  yes?: string
  onConfirm: () => void | Promise<void>
  disabled?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!open)
    return (
      <button type="button" className={className} onClick={() => setOpen(true)} disabled={disabled}>
        {label}
      </button>
    )
  return (
    <div className="confirm" role="alertdialog" aria-label={question}>
      <p className="confirm-q">{question}</p>
      <div className="row-btns">
        <button
          type="button"
          className="btn btn-danger-solid"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await onConfirm()
            } finally {
              setBusy(false)
              setOpen(false)
            }
          }}
        >
          {busy ? 'Working…' : yes}
        </button>
        <button type="button" className="btn btn-outline" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </button>
      </div>
    </div>
  )
}
