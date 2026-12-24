import { describe, expect, it } from 'vitest'
import { computeChartScale, formatAxisTick, formatOffScaleValue } from './chartScale'

describe('computeChartScale', () => {
  it('uses round ticks and always includes a labelled 0 tick', () => {
    const scale = computeChartScale([1.2, 2.5, 3.1, 1.8], 'rate', -4, 6)
    expect(scale.ticks).toContain(0)
    expect(scale.minY).toBeLessThanOrEqual(-4)
    expect(scale.maxY).toBeGreaterThanOrEqual(6)
    expect(scale.ticks.length).toBeGreaterThanOrEqual(3)
    expect(scale.ticks.length).toBeLessThanOrEqual(7)
    expect(scale.offScaleCount).toBe(0)
    // Verify all ticks are clean multiples of step
    for (const t of scale.ticks) {
      expect(Math.abs(t / scale.step - Math.round(t / scale.step))).toBeLessThan(1e-6)
    }
  })

  it('prevents a -55.4 s/d outlier from flattening typical COSC readings', () => {
    const scale = computeChartScale([1.2, 2.0, -55.4, 1.8, 2.4], 'rate', -4, 6)
    expect(scale.minY).toBeGreaterThanOrEqual(-10)
    expect(scale.maxY).toBeLessThanOrEqual(15)
    expect(scale.ticks).toContain(0)
    expect(scale.offScaleCount).toBe(1)
  })

  it('prevents a single extreme short-interval reading (-86400 s/d) from flattening the spec band', () => {
    const scale = computeChartScale([-86400], 'rate', -4, 6)
    expect(scale.minY).toBeGreaterThanOrEqual(-10)
    expect(scale.maxY).toBeLessThanOrEqual(15)
    expect(scale.ticks).toContain(0)
    expect(scale.offScaleCount).toBe(1)
  })

  it('expands naturally when a watch runs consistently fast (+22 to +25 s/d)', () => {
    const scale = computeChartScale([22, 24, 21, 25], 'rate', -4, 6)
    expect(scale.offScaleCount).toBe(0)
    expect(scale.maxY).toBeGreaterThanOrEqual(25)
    expect(scale.ticks).toContain(0)
  })

  it('formats zero and signed ticks cleanly', () => {
    expect(formatAxisTick(0, 5)).toBe('0')
    expect(formatAxisTick(5, 5)).toBe('+5')
    expect(formatAxisTick(-5, 5)).toBe('−5')
    expect(formatAxisTick(0.5, 0.5)).toBe('+0.5')
    expect(formatOffScaleValue(-55.4)).toBe('−55.4')
    expect(formatOffScaleValue(-86400)).toBe('−86400')
  })
})
