import { useId, useState } from 'react'
import { computeChartScale, formatAxisTick, formatOffScaleValue } from '../lib/chartScale'
import type { WatchRun } from '../types'

interface AccuracyChartProps {
  runs: WatchRun[]
  specMinSpd: number
  specMaxSpd: number
}

type ChartMode = 'rate' | 'offset'

const WIDTH = 460
const HEIGHT = 196
const PAD = { top: 20, right: 16, bottom: 28, left: 46 }
const PLOT_W = WIDTH - PAD.left - PAD.right
const PLOT_H = HEIGHT - PAD.top - PAD.bottom

function formatShortDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function AccuracyChart({ runs, specMinSpd, specMaxSpd }: AccuracyChartProps) {
  const [mode, setMode] = useState<ChartMode>('rate')
  const clipId = useId()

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
        <div className="section-header" style={{ marginBottom: 10 }}>
          <h2 className="card-heading" style={{ margin: 0 }}>
            Accuracy chart
          </h2>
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
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', margin: '10px 0 4px' }}>
          {mode === 'rate'
            ? 'Log at least two measurements in the same run to plot rate (s/day).'
            : 'Log a measurement to plot cumulative offset.'}
        </p>
      </div>
    )
  }

  // Compute X scale with gentle horizontal inset so edge points & labels stay inside the frame
  const minT = Math.min(...points.map((p) => p.t))
  const maxT = Math.max(...points.map((p) => p.t))
  const spanT = Math.max(1, maxT - minT)
  const xInset = 10
  const xFor = (t: number) =>
    points.length === 1
      ? PAD.left + PLOT_W / 2
      : PAD.left + xInset + ((t - minT) / spanT) * (PLOT_W - xInset * 2)

  // Compute outlier-resistant round Y scale with guaranteed 0 tick
  const scale = computeChartScale(
    points.map((p) => p.y),
    mode,
    specMinSpd,
    specMaxSpd,
  )
  const { minY, maxY, step, ticks, offScaleCount } = scale
  const yFor = (val: number) => PAD.top + ((maxY - val) / (maxY - minY)) * PLOT_H
  const clampedYFor = (val: number) =>
    Math.max(PAD.top + 3, Math.min(PAD.top + PLOT_H - 3, yFor(val)))

  // Group points by run so lines never bridge across baseline resets
  const grouped = new Map<number, typeof points>()
  for (const p of points) {
    const arr = grouped.get(p.runIndex) ?? []
    arr.push(p)
    grouped.set(p.runIndex, arr)
  }

  const zeroY = yFor(0)
  const specTopY = Math.max(PAD.top, Math.min(PAD.top + PLOT_H, yFor(specMaxSpd)))
  const specBottomY = Math.max(PAD.top, Math.min(PAD.top + PLOT_H, yFor(specMinSpd)))
  const avgRate = mode === 'rate' ? activeRun?.bestRateSpd ?? null : null
  const avgRateInBounds = avgRate !== null && avgRate >= minY && avgRate <= maxY
  const hasMultiplePointsInAnyRun = Array.from(grouped.values()).some((arr) => arr.length > 1)
  const hasInScaleOutOfSpec =
    mode === 'rate' &&
    points.some((p) => p.y >= minY && p.y <= maxY && (p.y < specMinSpd || p.y > specMaxSpd))

  return (
    <div className="card">
      <div className="section-header" style={{ marginBottom: 10 }}>
        <h2 className="card-heading" style={{ margin: 0 }}>
          {mode === 'rate' ? 'Rate history (s/d)' : 'Offset history (s)'}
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
          <defs>
            <clipPath id={clipId}>
              <rect x={PAD.left} y={PAD.top} width={PLOT_W} height={PLOT_H} />
            </clipPath>
          </defs>

          {/* Spec band in Rate mode */}
          {mode === 'rate' && specBottomY > specTopY && (
            <rect
              x={PAD.left}
              y={specTopY}
              width={PLOT_W}
              height={Math.max(2, specBottomY - specTopY)}
              fill="var(--status-good-dim)"
            />
          )}

          {/* Round horizontal grid lines & Y axis labels (zero line emphasized & labelled 0) */}
          {ticks.map((tick) => {
            const y = yFor(tick)
            const isZero = tick === 0
            return (
              <g key={tick}>
                <line
                  x1={PAD.left}
                  x2={WIDTH - PAD.right}
                  y1={y}
                  y2={y}
                  stroke={isZero ? '#6E6D66' : '#2E2F2B'}
                  strokeWidth={isZero ? 1.25 : 1}
                />
                <text
                  x={PAD.left - 8}
                  y={y + 4.5}
                  textAnchor="end"
                  fill={isZero ? '#ECEAE4' : '#A3A199'}
                  fontWeight={isZero ? 600 : 400}
                  fontSize="13"
                  fontFamily="var(--font-num)"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {formatAxisTick(tick, step)}
                </text>
              </g>
            )
          })}

          {/* Safety zero line if somehow outside tick list */}
          {!ticks.includes(0) && zeroY >= PAD.top && zeroY <= PAD.top + PLOT_H && (
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={zeroY}
              y2={zeroY}
              stroke="#6E6D66"
              strokeWidth={1.25}
            />
          )}

          {/* Active run average dashed horizontal line (when within axis bounds) */}
          {avgRateInBounds && avgRate !== null && (
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={yFor(avgRate)}
              y2={yFor(avgRate)}
              stroke="#ECEAE4"
              strokeDasharray="5 4"
              strokeWidth={1.35}
              opacity={0.85}
            />
          )}

          {/* Run polylines (clipped to plot frame so off-scale points never shoot outside) */}
          <g clipPath={`url(#${clipId})`}>
            {Array.from(grouped.entries()).map(([runIdx, runPts]) => {
              if (runPts.length < 2) return null
              const isCurrentRun = activeRun && runIdx === activeRun.runIndex
              const pathD = runPts
                .map(
                  (p, idx) =>
                    `${idx === 0 ? 'M' : 'L'} ${xFor(p.t).toFixed(1)} ${clampedYFor(p.y).toFixed(1)}`,
                )
                .join(' ')
              return (
                <path
                  key={`line-${runIdx}`}
                  d={pathD}
                  fill="none"
                  stroke={isCurrentRun ? '#ECEAE4' : '#6B6A64'}
                  strokeWidth={isCurrentRun ? 1.8 : 1.3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )
            })}
          </g>

          {/* Data points — in-scale circles and off-scale edge markers with exact values */}
          {Array.from(grouped.entries()).map(([runIdx, runPts]) => {
            const isCurrentRun = activeRun && runIdx === activeRun.runIndex
            return runPts.map((p) => {
              const x = xFor(p.t)
              const isHigh = p.y > maxY
              const isLow = p.y < minY
              const isOffScale = isHigh || isLow
              const inSpec = mode === 'rate' ? p.y >= specMinSpd && p.y <= specMaxSpd : true
              const fill = !isCurrentRun
                ? '#6B6A64'
                : mode === 'rate'
                  ? inSpec
                    ? 'var(--status-good)'
                    : 'var(--status-out)'
                  : '#ECEAE4'

              if (isOffScale) {
                const edgeY = isHigh ? PAD.top + 2 : PAD.top + PLOT_H - 2
                const tipY = isHigh ? edgeY - 5 : edgeY + 5
                const baseY = isHigh ? edgeY + 3 : edgeY - 3
                const labelText = formatOffScaleValue(p.y)
                const labelY = isHigh ? PAD.top + 13 : PAD.top + PLOT_H - 10
                const alignRight = x > WIDTH - PAD.right - 56
                const alignLeft = x < PAD.left + 56
                const textAnchor = alignRight ? 'end' : alignLeft ? 'start' : 'middle'
                const labelX = alignRight ? x - 8 : alignLeft ? x + 8 : x

                return (
                  <g key={p.id}>
                    <polygon
                      points={`${x},${tipY} ${x - 4.5},${baseY} ${x + 4.5},${baseY}`}
                      fill={fill}
                      stroke="#1A1B18"
                      strokeWidth={1}
                    />
                    <text
                      x={labelX}
                      y={labelY}
                      textAnchor={textAnchor}
                      fill={fill}
                      fontSize="12.5"
                      fontWeight={600}
                      fontFamily="var(--font-num)"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      {labelText}
                    </text>
                  </g>
                )
              }

              return (
                <circle
                  key={p.id}
                  cx={x}
                  cy={yFor(p.y)}
                  r={p.isShort ? 3.5 : 4.5}
                  fill={fill}
                  stroke="#1A1B18"
                  strokeWidth={1.5}
                />
              )
            })
          })}

          {/* X-axis start & end date labels */}
          <text
            x={PAD.left}
            y={HEIGHT - 6}
            textAnchor="start"
            fill="#A3A199"
            fontSize="13"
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
              fontSize="13"
              fontFamily="var(--font-num)"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {formatShortDate(maxT)}
            </text>
          )}
        </svg>
      </div>

      {/* Accurate legend: every drawn band, line, and marker with a matching SVG swatch */}
      <div className="chart-legend">
        {mode === 'rate' && (
          <span className="legend-item">
            <svg width="14" height="10" viewBox="0 0 14 10" aria-hidden="true">
              <rect
                x="0"
                y="1"
                width="14"
                height="8"
                rx="1"
                fill="var(--status-good-band)"
              />
            </svg>
            Spec ({specMinSpd > 0 ? `+${specMinSpd}` : specMinSpd} to{' '}
            {specMaxSpd > 0 ? `+${specMaxSpd}` : specMaxSpd} s/d)
          </span>
        )}

        {hasMultiplePointsInAnyRun && (
          <span className="legend-item">
            <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true">
              <line x1="0" y1="5" x2="18" y2="5" stroke="#ECEAE4" strokeWidth="1.8" />
            </svg>
            {mode === 'rate' ? 'Readings' : 'Offset'}
          </span>
        )}

        {avgRateInBounds && (
          <span className="legend-item">
            <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true">
              <line
                x1="0"
                y1="5"
                x2="18"
                y2="5"
                stroke="#ECEAE4"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
            </svg>
            Average rate
          </span>
        )}

        <span className="legend-item">
          <svg width="16" height="10" viewBox="0 0 16 10" aria-hidden="true">
            <line x1="0" y1="5" x2="16" y2="5" stroke="#6E6D66" strokeWidth="1.3" />
          </svg>
          Zero (0)
        </span>

        {hasInScaleOutOfSpec && (
          <span className="legend-item">
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <circle cx="5" cy="5" r="3.5" fill="var(--status-out)" />
            </svg>
            Out of spec
          </span>
        )}

        {offScaleCount > 0 && (
          <span className="legend-item">
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <polygon
                points="5,9 1,2 9,2"
                fill={mode === 'rate' ? 'var(--status-out)' : '#ECEAE4'}
              />
            </svg>
            Off-scale ({offScaleCount})
          </span>
        )}

        {runs.length > 1 && (
          <span className="legend-item">
            <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true">
              <line x1="0" y1="5" x2="18" y2="5" stroke="#6B6A64" strokeWidth="1.4" />
            </svg>
            Prior runs
          </span>
        )}
      </div>
    </div>
  )
}
