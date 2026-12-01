import { useSyncState } from '../sync'

const TEXT = {
  off: 'Your progress is saved on this device.',
  loading: 'Loading your progress…',
  saving: 'Saving…',
  saved: 'Your answers sync to your account on every device.',
  offline: 'Not connected. Your answers are kept here and saved when you are back online.',
}

export default function SyncNote() {
  const s = useSyncState()
  return <p className={`muted small center sync-${s}`} role="status">{TEXT[s]}</p>
}
