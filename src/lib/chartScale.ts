export interface ChartScale {
  minY: number
  maxY: number
  step: number
  ticks: number[]
  offScaleCount: number
}

const NICE_MULTIPLIERS = [1, 2, 5]

function niceStepForRange(rawRange: number, maxIntervals = 5): number {
  const safeRange = Math.max(0.5, rawRange)
  const roughStep = safeRange / maxIntervals
  const exponent = Math.floor(Math.log10(roughStep))
  const magnitude = Math.pow(10, exponent)

  for (let expOffset = 0; expOffset <= 2; expOffset++) {
    const scale = magnitude * Math.pow(10, expOffset)
    for (const mult of NICE_MULTIPLIERS) {
      const candidate = mult * scale
      if (candidate >= roughStep - 1e-12) {
        return candidate
      }
    }
  }
  return Math.ceil(roughStep)
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0
  if (sorted.length === 1) return sorted[0]
  const pos = (sorted.length - 1) * q
  const base = Math.floor(pos)
  const rest = pos - base
  const next = sorted[base + 1]
  return next !== undefined ? sorted[base] + rest * (next - sorted[base]) : sorted[base]
}

/**
 * Filter extreme outliers solely for computing a readable Y-axis range.
 * Off-scale points are NEVER deleted — they are rendered at the plot edge with their value.
 */
function selectInliers(
  values: number[],
  mode: 'rate' | 'offset',
  specMinSpd: number,
  specMaxSpd: number,
): number[] {
  if (values.length === 0) return []
  const sorted = [...values].sort((a, b) => a - b)
  const specSpan = Math.max(4, specMaxSpd - specMinSpd)

  if (sorted.length <= 2) {
    if (mode === 'rate') {
      const margin = Math.max(specSpan * 2.5, 25)
      return sorted.filter((v) => v >= specMinSpd - margin && v <= specMaxSpd + margin)
    }
    // Offset mode: keep values unless one is massively larger than the other
    if (sorted.length === 2) {
      const absSmall = Math.min(Math.abs(sorted[0]), Math.abs(sorted[1]))
      const absLarge = Math.max(Math.abs(sorted[0]), Math.abs(sorted[1]))
      if (absLarge > Math.max(absSmall * 8, 120)) {
        return sorted.filter((v) => Math.abs(v) <= Math.max(absSmall * 8, 120))
      }
    }
    return sorted
  }

  const q1 = quantile(sorted, 0.25)
  const med = quantile(sorted, 0.5)
  const q3 = quantile(sorted, 0.75)
  const iqr = q3 - q1
  const spread = Math.max(iqr, mode === 'rate' ? specSpan * 0.5 : 4)
  const fence = spread * 2.5

  const inliers = sorted.filter((v) => {
    if (Math.abs(v - med) <= fence) return true
    if (mode === 'rate' && v >= specMinSpd - specSpan && v <= specMaxSpd + specSpan) return true
    return false
  })

  return inliers.length > 0 ? inliers : [med]
}

/**
 * Compute round Y-axis bounds and ticks anchored to typical readings and zero,
 * preventing extreme outliers from flattening the chart.
 */
export function computeChartScale(
  values: number[],
  mode: 'rate' | 'offset',
  specMinSpd: number,
  specMaxSpd: number,
): ChartScale {
  const inliers = selectInliers(values, mode, specMinSpd, specMaxSpd)

  let rawMin = Math.min(0, ...inliers)
  let rawMax = Math.max(0, ...inliers)

  if (mode === 'rate') {
    rawMin = Math.min(rawMin, specMinSpd)
    rawMax = Math.max(rawMax, specMaxSpd)
  }

  const baseSpan = Math.max(2, rawMax - rawMin)
  // Small headroom so points and spec band don't hug the chart frame
  const pad = baseSpan * 0.12
  rawMin -= pad
  rawMax += pad

  // Pick a round step that keeps tick count crisp (4..6 ticks) and always lands cleanly on 0
  let step = niceStepForRange(rawMax - rawMin, 5)
  let minY = Math.floor(rawMin / step) * step
  let maxY = Math.ceil(rawMax / step) * step

  while (Math.round((maxY - minY) / step) > 6) {
    step = niceStepForRange((maxY - minY) * 1.15, 5)
    minY = Math.floor(rawMin / step) * step
    maxY = Math.ceil(rawMax / step) * step
  }

  // Ensure zero is strictly included in [minY, maxY]
  if (minY > 0) minY = 0
  if (maxY < 0) maxY = 0

  const ticks: number[] = []
  const count = Math.round((maxY - minY) / step)
  for (let i = 0; i <= count; i++) {
    const val = Number((minY + i * step).toFixed(6))
    ticks.push(Object.is(val, -0) ? 0 : val)
  }

  const offScaleCount = values.filter((v) => v < minY || v > maxY).length

  return { minY, maxY, step, ticks, offScaleCount }
}

export function formatAxisTick(value: number, step: number): string {
  if (value === 0) return '0'
  const decimals = step < 1 ? 1 : 0
  const abs = Math.abs(value)
  const sign = value > 0 ? '+' : '−'
  if (abs >= 10_000) return `${sign}${(abs / 1000).toFixed(0)}k`
  return `${sign}${abs.toFixed(decimals)}`
}

export function formatOffScaleValue(value: number): string {
  const abs = Math.abs(value)
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  if (abs >= 1000) return `${sign}${Math.round(abs)}`
  return `${sign}${abs.toFixed(1)}`
}
