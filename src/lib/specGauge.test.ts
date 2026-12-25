import { describe, expect, it } from 'vitest'
import { computeSpecGauge, formatSpecBound, formatSpecRange, parseSpecBounds } from './specGauge'

describe('computeSpecGauge', () => {
  it('places the spec band across the central 25%–75% of the track and marks 0 accurately', () => {
    const model = computeSpecGauge(1, -4, 6)
    expect(model.specStartPct).toBeCloseTo(25, 5)
    expect(model.specEndPct).toBeCloseTo(75, 5)
    // Track is [-9, +11], so 0 is at 9/20 = 45% and +1 is at 10/20 = 50%
    expect(model.zeroPct).toBeCloseTo(45, 5)
    expect(model.markerPct).toBeCloseTo(50, 5)
    expect(model.status).toBe('in-spec')
  })

  it('handles null rate with no marker and empty status', () => {
    const model = computeSpecGauge(null, -4, 6)
    expect(model.status).toBe('empty')
    expect(model.markerPct).toBeNull()
    expect(model.specStartPct).toBeCloseTo(25, 5)
    expect(model.specEndPct).toBeCloseTo(75, 5)
  })

  it('distinguishes slightly out-of-spec values from extreme off-scale values', () => {
    const nearLow = computeSpecGauge(-6.5, -4, 6)
    expect(nearLow.status).toBe('low')
    expect(nearLow.markerPct).toBeGreaterThan(0)
    expect(nearLow.markerPct).toBeLessThan(25)

    const extremeLow = computeSpecGauge(-86400, -4, 6)
    expect(extremeLow.status).toBe('off-low')
    expect(extremeLow.markerPct).toBe(0)

    const extremeHigh = computeSpecGauge(55.4, -4, 6)
    expect(extremeHigh.status).toBe('off-high')
    expect(extremeHigh.markerPct).toBe(100)
  })

  it('works cleanly for tight quartz and biased mechanical spec ranges', () => {
    const quartz = computeSpecGauge(0.2, -0.5, 0.5)
    expect(quartz.status).toBe('in-spec')
    expect(quartz.zeroPct).toBeCloseTo(50, 5)
    expect(quartz.markerPct).toBeCloseTo(60, 5)

    const biased = computeSpecGauge(3, 0, 5)
    expect(biased.status).toBe('in-spec')
    expect(biased.zeroPct).toBeCloseTo(25, 5)
  })

  it('formats spec bounds with real minus signs and explicit plus signs', () => {
    expect(formatSpecBound(-4)).toBe('−4')
    expect(formatSpecBound(0)).toBe('0')
    expect(formatSpecBound(6)).toBe('+6')
    expect(formatSpecBound(-0.5)).toBe('−0.5')
  })
})

describe('formatSpecRange & parseSpecBounds', () => {
  it('formats negative and zero upper bounds with one sign', () => {
    expect(formatSpecRange(-10, -2)).toBe('−10 to −2 s/d')
    expect(formatSpecRange(-4, 6)).toBe('−4 to +6 s/d')
    expect(formatSpecRange(-3, 0)).toBe('−3 to 0 s/d')
  })

  it('rejects blank, invalid and reversed bounds', () => {
    expect(parseSpecBounds('-4', '6')).toEqual({ specMinSpd: -4, specMaxSpd: 6 })
    expect(parseSpecBounds('', '6')).toBeNull()
    expect(parseSpecBounds('-4', ' ')).toBeNull()
    expect(parseSpecBounds('x', '6')).toBeNull()
    expect(parseSpecBounds('6', '-4')).toBeNull()
  })
})
