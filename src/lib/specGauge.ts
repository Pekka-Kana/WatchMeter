export type SpecGaugeStatus = 'empty' | 'in-spec' | 'low' | 'high' | 'off-low' | 'off-high'

export interface SpecGaugeModel {
  trackMin: number
  trackMax: number
  specStartPct: number
  specEndPct: number
  zeroPct: number | null
  markerPct: number | null
  status: SpecGaugeStatus
}

/**
 * Computes normalized linear gauge geometry for a watch's current rate relative
 * to its [specMinSpd, specMaxSpd] range.
 *
 * The spec band always spans the middle 50% (25% -> 75%) of the track, leaving
 * 25% margin on either side for near-miss readings while cleanly clamping and
 * flagging extreme out-of-range values at the track edges.
 */
export function computeSpecGauge(
  rateSpd: number | null,
  specMinSpd: number,
  specMaxSpd: number,
): SpecGaugeModel {
  const low = Math.min(specMinSpd, specMaxSpd)
  const high = Math.max(specMinSpd, specMaxSpd)
  const span = Math.max(0.5, high - low)
  const margin = span * 0.5
  const trackMin = low - margin
  const trackMax = high + margin
  const totalSpan = trackMax - trackMin

  const toPct = (v: number) => ((v - trackMin) / totalSpan) * 100

  const specStartPct = toPct(low)
  const specEndPct = toPct(high)
  const rawZeroPct = toPct(0)
  const zeroPct = rawZeroPct >= 0 && rawZeroPct <= 100 ? rawZeroPct : null

  if (rateSpd === null || !Number.isFinite(rateSpd)) {
    return {
      trackMin,
      trackMax,
      specStartPct,
      specEndPct,
      zeroPct,
      markerPct: null,
      status: 'empty',
    }
  }

  let status: SpecGaugeStatus
  if (rateSpd >= low && rateSpd <= high) {
    status = 'in-spec'
  } else if (rateSpd < trackMin) {
    status = 'off-low'
  } else if (rateSpd > trackMax) {
    status = 'off-high'
  } else if (rateSpd < low) {
    status = 'low'
  } else {
    status = 'high'
  }

  const markerPct = Math.max(0, Math.min(100, toPct(rateSpd)))

  return {
    trackMin,
    trackMax,
    specStartPct,
    specEndPct,
    zeroPct,
    markerPct,
    status,
  }
}

/** Read the two spec fields. Null when either is blank, not a number, or they're out of order. */
export function parseSpecBounds(
  minText: string,
  maxText: string,
): { specMinSpd: number; specMaxSpd: number } | null {
  if (!minText.trim() || !maxText.trim()) return null
  const specMinSpd = Number(minText)
  const specMaxSpd = Number(maxText)
  if (!Number.isFinite(specMinSpd) || !Number.isFinite(specMaxSpd)) return null
  return specMinSpd < specMaxSpd ? { specMinSpd, specMaxSpd } : null
}

export function formatSpecRange(specMinSpd: number, specMaxSpd: number): string {
  return `${formatSpecBound(specMinSpd)} to ${formatSpecBound(specMaxSpd)} s/d`
}

export function formatSpecBound(val: number): string {
  if (val === 0) return '0'
  const sign = val > 0 ? '+' : '−'
  const abs = Math.abs(val)
  const formatted = Number.isInteger(abs) ? String(abs) : abs.toFixed(1)
  return `${sign}${formatted}`
}
