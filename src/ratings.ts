import { useEffect, useState } from 'react'
import { supabase } from './supabase'

/** Scores are out of 100. Ratings saved before the change were 1–5 stars, so those count as ×20. */
export const score = (v: number) => Math.round(v <= 5 ? v * 20 : v)

export interface RatingSummary { kind: 'course' | 'instructor'; target: string; n: number; avg_stars: number }
export type RatingMap = Map<string, { score: number; n: number }>

let cache: Promise<RatingMap> | null = null

/** Average rating per course / instructor (key "kind|target"), loaded once per page load. */
export function loadRatingSummary(): Promise<RatingMap> {
  if (!supabase) return Promise.resolve(new Map())
  cache ??= Promise.resolve(supabase.rpc('rating_summary')).then(({ data, error }) => {
    if (error) { cache = null; return new Map() }
    return new Map(((data as RatingSummary[] | null) ?? []).map((r) => [`${r.kind}|${r.target}`, { score: score(Number(r.avg_stars)), n: Number(r.n) }]))
  })
  return cache
}

export function useRatingSummary(): RatingMap | null {
  const [m, setM] = useState<RatingMap | null>(null)
  useEffect(() => {
    let live = true
    void loadRatingSummary().then((x) => { if (live) setM(x) })
    return () => { live = false }
  }, [])
  return m
}
