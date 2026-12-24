import { useState } from 'react'
import type { WatchRun } from '../types'

interface AccuracyChartProps {
  runs: WatchRun[]
  specMinSpd: number
  specMaxSpd: number
}

type ChartMode = 'rate' | 'offset'

const WIDTH = 460
const HEIGHT = 176
const PAD = { top: 14, right: 16, bottom: 24, left: 46 }
const PLOT_W = WIDTH - PAD.left - PAD.right
const PLOT_H = HEIGHT - PAD.top - PAD.bottom

function formatShortDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function AccuracyChart({ runs, specMinSpd, specMaxSpd }: AccuracyChartProps) {
  const [mode, setMode] = useState<ChartMode>('rate')

  const allEntries = runs.flatMap((r) => r.entries)
  const ratePoints = allEntries.filter(
    (e) => e.intervalRateSpd !== null && Number.isFinite(e.intervalRateSpd),
  )

  const points =
    mode === 'rate'
      ? ratePoints.map((e) => ({
          id: e.id,
          t: e.referenceTimeMs,
          y: e.intervalRateSpd as number,
          runIndex: e.runIndex,
          isShort: e.isShortInterval,
        }))
      : allEntries.map((e) => ({
          id: e.id,
          t: e.referenceTimeMs,
          y: e.offsetSec,
          runIndex: e.runIndex,
          isShort: false,
        }))

  const activeRun = runs[runs.length - 1] ?? null

  if (points.length === 0) {
    return (
      <div className="card">
        <div className="section-header" style={{ marginBottom: 12 }}>
          <h2 style={{ fontSize: '0.96rem', margin: 0 }}>Accuracy Chart</h2>
          <div className="segmented-control" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'rate'}
              className={`segmented-btn ${mode === 'rate' ? 'active' : ''}`}
              onClick={() => setMode('rate')}
            >
              Rate (s/d)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'offset'}
              className={`segmented-btn ${mode === 'offset' ? 'active' : ''}`}
              onClick={() => setMode('offset')}
            >
              Offset (s)
            </button>
          </div>
        </div>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', margin: '12px 0 4px' }}>
          {mode === 'rate'
            ? 'Log at least two measurements in the same run to plot rate (s/day).'
            : 'Log a measurement to plot cumulative offset.'}
        </p>
      </div>
    )
  }

  // Compute X scale
  const minT = Math.min(...points.map((p) => p.t))
  const maxT = Math.max(...points.map((p) => p.t))
  const spanT = Math.max(1, maxT - minT)
  const xFor = (t: number) =>
    points.length === 1 ? PAD.left + PLOT_W / 2 : PAD.left + ((t - minT) / spanT) * PLOT_W

  // Compute Y scale (include spec band in rate mode and always include 0)
  const yValues = points.map((p) => p.y)
  let minY = Math.min(0, ...yValues)
  let maxY = Math.max(0, ...yValues)
  if (mode === 'rate') {
    minY = Math.min(minY, specMinSpd)
    maxY = Math.max(maxY, specMaxSpd)
  }
  const rangeY = Math.max(2, maxY - minY)
  const padY = rangeY * 0.16
  minY -= padY
  maxY += padY
  const yFor = (val: number) => PAD.top + ((maxY - val) / (maxY - minY)) * PLOT_H

  // Group points by run so lines don't connect across baseline resets
  const grouped = new Map<number, typeof points>()
  for (const p of points) {
    const arr = grouped.get(p.runIndex) ?? []
    arr.push(p)
    grouped.set(p.runIndex, arr)
  }

  const yTicks = [maxY, (maxY + minY) / 2, minY]
  const zeroY = yFor(0)
  const specTopY = yFor(specMaxSpd)
  const specBottomY = yFor(specMinSpd)

  return (
    <div className="card">
      <div className="section-header" style={{ marginBottom: 10 }}>
        <h2 style={{ fontSize: '0.96rem', margin: 0 }}>
          {mode === 'rate' ? 'Rate History (s/day)' : 'Offset History (s)'}
        </h2>
        <div className="segmented-control" role="tablist">
          <button
            id="chart-mode-rate"
            type="button"
            role="tab"
            aria-selected={mode === 'rate'}
            className={`segmented-btn ${mode === 'rate' ? 'active' : ''}`}
            onClick={() => setMode('rate')}
          >
            Rate (s/d)
          </button>
          <button
            id="chart-mode-offset"
            type="button"
            role="tab"
            aria-selected={mode === 'offset'}
            className={`segmented-btn ${mode === 'offset' ? 'active' : ''}`}
            onClick={() => setMode('offset')}
          >
            Offset (s)
          </button>
        </div>
      </div>

      <div className="chart-container">
        <svg
          className="chart-svg"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={mode === 'rate' ? 'Watch rate chart in seconds per day' : 'Watch offset chart in seconds'}
        >
          {/* Spec band in Rate mode */}
          {mode === 'rate' && (
            <rect
              x={PAD.left}
              y={Math.min(specTopY, specBottomY)}
              width={PLOT_W}
              height={Math.max(2, Math.abs(specBottomY - specTopY))}
              fill="rgba(52, 199, 137, 0.11)"
              rx={2}
            />
          )}

          {/* Horizontal grid lines & Y axis labels */}
          {yTicks.map((tick, idx) => {
            const y = yFor(tick)
            return (
              <g key={idx}>
                <line
                  x1={PAD.left}
                  x2={WIDTH - PAD.right}
                  y1={y}
                  y2={y}
                  stroke="#2E2F2B"
                  strokeWidth={1}
                />
                <text
                  x={PAD.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="#A3A199"
                  fontSize="11"
                  fontFamily="var(--font-num)"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {Math.abs(tick) >= 1000
                    ? `${tick > 0 ? '+' : ''}${(tick / 1000).toFixed(0)}k`
                    : `${tick > 0 ? '+' : ''}${tick.toFixed(1)}`}
                </text>
              </g>
            )
          })}

          {/* Zero reference hairline */}
          <line
            x1={PAD.left}
            x2={WIDTH - PAD.right}
            y1={zeroY}
            y2={zeroY}
            stroke="#5C5B55"
            strokeDasharray="3 3"
            strokeWidth={1}
          />

          {/* Active run average horizontal marker in Rate mode */}
          {mode === 'rate' && activeRun?.bestRateSpd !== null && activeRun?.bestRateSpd !== undefined && (
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={yFor(activeRun.bestRateSpd)}
              y2={yFor(activeRun.bestRateSpd)}
              stroke="#ECEAE4"
              strokeDasharray="5 4"
              strokeWidth={1.3}
              opacity={0.75}
            />
          )}

          {/* Run polylines */}
          {Array.from(grouped.entries()).map(([runIdx, runPts]) => {
            const isCurrentRun = activeRun && runIdx === activeRun.runIndex
            const pathD = runPts
              .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xFor(p.t).toFixed(1)} ${yFor(p.y).toFixed(1)}`)
              .join(' ')
            return (
              <g key={runIdx}>
                {runPts.length > 1 && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke={isCurrentRun ? '#ECEAE4' : '#6B6A64'}
                    strokeWidth={isCurrentRun ? 2 : 1.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {runPts.map((p) => {
                  const inSpec = mode === 'rate' ? p.y >= specMinSpd && p.y <= specMaxSpd : true
                  const fill = !isCurrentRun
                    ? '#6B6A64'
                    : mode === 'rate'
                      ? inSpec
                        ? '#34c789'
                        : '#E07A4B'
                      : '#ECEAE4'
                  return (
                    <circle
                      key={p.id}
                      cx={xFor(p.t)}
                      cy={yFor(p.y)}
                      r={p.isShort ? 3.5 : 4.5}
                      fill={fill}
                      stroke="#1A1B18"
                      strokeWidth={1.5}
                    />
                  )
                })}
              </g>
            )
          })}

          {/* X-axis start & end date labels */}
          <text
            x={PAD.left}
            y={HEIGHT - 6}
            textAnchor="start"
            fill="#A3A199"
            fontSize="11"
            fontFamily="var(--font-num)"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {formatShortDate(minT)}
          </text>
          {maxT > minT && (
            <text
              x={WIDTH - PAD.right}
              y={HEIGHT - 6}
              textAnchor="end"
              fill="#A3A199"
              fontSize="11"
              fontFamily="var(--font-num)"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {formatShortDate(maxT)}
            </text>
          )}
        </svg>
      </div>

      <div className="chart-legend">
        {mode === 'rate' && (
          <>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: 'rgba(52, 199, 137, 0.35)' }} />
              Spec ({specMinSpd > 0 ? `+${specMinSpd}` : specMinSpd} to +{specMaxSpd} s/d)
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#ECEAE4' }} />
              Active run OLS
            </span>
          </>
        )}
        {runs.length > 1 && (
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#6B6A64' }} />
            Prior runs
          </span>
        )}
      </div>
    </div>
  )
}
