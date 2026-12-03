// Animations on/off, kept on this device only. On by default (also when the OS asks for reduced
// motion, because Windows turns that on with "Animation effects" off); students can switch it off
// in Settings.
import { useSyncExternalStore } from 'react'

const KEY = 'ie-study:motion'
const listeners = new Set<() => void>()

export function motionOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function applyMotion() {
  if (motionOn()) delete document.documentElement.dataset.motion
  else document.documentElement.dataset.motion = 'off'
}

export function setMotion(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    /* ignore */
  }
  applyMotion()
  listeners.forEach((l) => l())
}

export function useMotion(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    motionOn,
  )
}
