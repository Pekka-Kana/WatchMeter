import { rateDecimalsForSpec } from '../lib/accuracy'
import { computeSpecGauge, formatSpecBound } from '../lib/specGauge'

interface SpecGaugeProps {
  rateSpd: number | null
  specMinSpd: number
  specMaxSpd: number
}

const VIEW_W = 320
const VIEW_H = 20
const TRACK_LEFT = 10
const TRACK_RIGHT = VIEW_W - 10
const TRACK_W = TRACK_RIGHT - TRACK_LEFT
const TRACK_Y = 10

export function SpecGauge({ rateSpd, specMinSpd, specMaxSpd }: SpecGaugeProps) {
  const model = computeSpecGauge(rateSpd, specMinSpd, specMaxSpd)
  const xAt = (pct: number) => TRACK_LEFT + (pct / 100) * TRACK_W

  const specX1 = xAt(model.specStartPct)
  const specX2 = xAt(model.specEndPct)
  const zeroX = model.zeroPct !== null ? xAt(model.zeroPct) : null
  const markerX = model.markerPct !== null ? xAt(model.markerPct) : null

  const isInSpec = model.status === 'in-spec'
  const markerColor = isInSpec ? 'var(--status-good)' : 'var(--status-out)'
  const showCenterZero = specMinSpd < 0 && specMaxSpd > 0

  const leftTag =
    model.status === 'off-low' ? 'Below range' : model.status === 'low' ? 'Slow' : ''
  const rightTag =
    model.status === 'off-high' ? 'Above range' : model.status === 'high' ? 'Fast' : ''

  const rateText = rateSpd?.toFixed(rateDecimalsForSpec(specMinSpd, specMaxSpd))
  const ariaLabel =
    model.status === 'empty'
      ? `Spec range ${formatSpecBound(specMinSpd)} to ${formatSpecBound(specMaxSpd)} seconds per day, no rate yet`
      : model.status === 'in-spec'
        ? `Rate ${rateText} s/d, within spec (${formatSpecBound(specMinSpd)} to ${formatSpecBound(specMaxSpd)} s/d)`
        : model.status === 'off-low' || model.status === 'low'
          ? `Rate ${rateText} s/d, below spec minimum of ${formatSpecBound(specMinSpd)} s/d`
          : `Rate ${rateText} s/d, above spec maximum of ${formatSpecBound(specMaxSpd)} s/d`

  return (
    <div className="spec-gauge" role="img" aria-label={ariaLabel}>
      <svg
        className="spec-gauge-svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        aria-hidden="true"
      >
        {/* Full linear scale track */}
        <rect
          x={TRACK_LEFT}
          y={TRACK_Y - 2}
          width={TRACK_W}
          height={4}
          rx={2}
          fill="#262723"
        />

        {/* In-spec zone band (25% -> 75%) */}
        <rect
          x={specX1}
          y={TRACK_Y - 3}
          width={Math.max(2, specX2 - specX1)}
          height={6}
          rx={1.5}
          fill="var(--status-good-band)"
        />

        {/* Spec boundary ticks */}
        <line
          x1={specX1}
          y1={TRACK_Y - 6}
          x2={specX1}
          y2={TRACK_Y + 6}
          stroke="var(--status-good)"
          strokeOpacity="0.65"
          strokeWidth="1.25"
        />
        <line
          x1={specX2}
          y1={TRACK_Y - 6}
          x2={specX2}
          y2={TRACK_Y + 6}
          stroke="var(--status-good)"
          strokeOpacity="0.65"
          strokeWidth="1.25"
        />

        {/* Zero reference tick */}
        {zeroX !== null && (
          <line
            x1={zeroX}
            y1={TRACK_Y - 4.5}
            x2={zeroX}
            y2={TRACK_Y + 4.5}
            stroke="#A3A199"
            strokeOpacity="0.75"
            strokeWidth="1"
          />
        )}

        {/* Current rate pointer: edge chevron for extreme out-of-range, vertical needle otherwise */}
        {markerX !== null && model.status === 'off-low' && (
          <polygon
            points={`${TRACK_LEFT - 7},${TRACK_Y} ${TRACK_LEFT + 1.5},${TRACK_Y - 5.5} ${TRACK_LEFT + 1.5},${TRACK_Y + 5.5}`}
            fill={markerColor}
            stroke="#1A1B18"
            strokeWidth="1"
          />
        )}
        {markerX !== null && model.status === 'off-high' && (
          <polygon
            points={`${TRACK_RIGHT + 7},${TRACK_Y} ${TRACK_RIGHT - 1.5},${TRACK_Y - 5.5} ${TRACK_RIGHT - 1.5},${TRACK_Y + 5.5}`}
            fill={markerColor}
            stroke="#1A1B18"
            strokeWidth="1"
          />
        )}
        {markerX !== null && model.status !== 'off-low' && model.status !== 'off-high' && (
          <rect
            x={markerX - 2.75}
            y={TRACK_Y - 7.5}
            width={5.5}
            height={15}
            rx={1.5}
            fill={markerColor}
            stroke="#1A1B18"
            strokeWidth="1.25"
          />
        )}
      </svg>

      <div className="spec-gauge-labels num">
        <span className={`spec-gauge-edge ${leftTag ? 'out' : ''}`}>{leftTag}</span>
        <span className="spec-gauge-bounds">
          <span>{formatSpecBound(specMinSpd)}</span>
          {showCenterZero && <span className="spec-gauge-zero">0</span>}
          <span>{formatSpecBound(specMaxSpd)} s/d</span>
        </span>
        <span className={`spec-gauge-edge spec-gauge-edge-right ${rightTag ? 'out' : ''}`}>
          {rightTag}
        </span>
      </div>
    </div>
  )
}
