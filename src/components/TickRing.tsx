interface TickRingProps {
  /** Synced reference timestamp in ms driving the gold seconds indicator. */
  nowMs: number
  /** Optional fill inside the dial circle (e.g. dark inset face on the gold log button). */
  dialFill?: string
  /** Compact geometry (e.g. 56–68px dial inside the Measure log button). */
  compact?: boolean
  className?: string
}

interface IconProps {
  size?: number
  strokeWidth?: number
  className?: string
}

const TICKS_60 = Array.from({ length: 60 }, (_, i) => i)
const TICKS_12 = Array.from({ length: 12 }, (_, i) => i)

/**
 * Reusable horological 60-tick dial ring with a live gold seconds indicator
 * driven by reference time. Shared between the Reference Clock and Measure log button.
 */
export function TickRing({
  nowMs,
  dialFill,
  compact = false,
  className,
}: TickRingProps) {
  const date = new Date(nowMs)
  const fractionalSec = date.getSeconds() + date.getMilliseconds() / 1000
  const angleDeg = fractionalSec * 6
  const approachingTop = fractionalSec >= 55 || fractionalSec < 0.8

  // Generous inner clearance on full dial (rInner >= 93) so center time never crowds ticks.
  // Slightly bolder ticks in compact mode so every mark stays razor-sharp at ~60px.
  const rBezel = 113
  const rOuter = 107
  const rTwelve = compact ? 80 : 93
  const rHour = compact ? 87 : 97
  const rMinor = compact ? 96 : 102

  return (
    <svg
      className={className}
      viewBox="0 0 240 240"
      aria-hidden="true"
    >
      {/* Optional dial disc fill + subtle outer bezel hairline */}
      <circle
        cx="120"
        cy="120"
        r={rBezel}
        fill={dialFill ?? 'none'}
        stroke={dialFill ? 'rgba(236, 234, 228, 0.16)' : '#2E2F2B'}
        strokeWidth={compact ? 3 : 1.2}
      />

      {/* 60 horological dial ticks */}
      {TICKS_60.map((i) => {
        const isTwelve = i === 0
        const isHour = i % 5 === 0
        if (compact && !isHour && i % 2 !== 0) {
          // Keep 30 clean ticks (12 major + 18 minor) at compact 60px size so marks never blur together
          return null
        }
        const rInner = isTwelve ? rTwelve : isHour ? rHour : rMinor
        const rad = ((i * 6 - 90) * Math.PI) / 180
        const x1 = 120 + rInner * Math.cos(rad)
        const y1 = 120 + rInner * Math.sin(rad)
        const x2 = 120 + rOuter * Math.cos(rad)
        const y2 = 120 + rOuter * Math.sin(rad)
        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={
              isTwelve
                ? '#ECEAE4'
                : isHour
                  ? 'rgba(236, 234, 228, 0.62)'
                  : 'rgba(163, 161, 153, 0.34)'
            }
            strokeWidth={
              compact
                ? isTwelve
                  ? 7
                  : isHour
                    ? 4.2
                    : 2.2
                : isTwelve
                  ? 3.2
                  : isHour
                    ? 2
                    : 1
            }
            strokeLinecap="round"
          />
        )
      })}

      {/* Gold seconds indicator orbiting the outer track */}
      <g transform={`rotate(${angleDeg} 120 120)`}>
        <line
          x1="120"
          y1={compact ? 120 : 32}
          x2="120"
          y2={compact ? 22 : 14}
          stroke="#D8B36A"
          strokeWidth={compact ? 6.5 : 2.5}
          strokeLinecap="round"
        />
        <circle
          cx="120"
          cy={compact ? 22 : 16}
          r={compact ? (approachingTop ? 12 : 10) : approachingTop ? 4.8 : 4}
          fill="#D8B36A"
        />
        {compact && <circle cx="120" cy="120" r="8" fill="#D8B36A" />}
      </g>
    </svg>
  )
}

/**
 * Simple neutral WatchMeter brand mark derived from the 12-tick horological ring.
 * Replaces the generic compass logo.
 */
export function BrandTickMark({ size = 18, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeOpacity="0.32" strokeWidth="1.2" />
      {TICKS_12.map((i) => {
        const isTwelve = i === 0
        const isCardinal = i % 3 === 0
        const rOuter = 9.5
        const rInner = isTwelve ? 4.8 : isCardinal ? 6.6 : 7.8
        const rad = ((i * 30 - 90) * Math.PI) / 180
        return (
          <line
            key={i}
            x1={12 + rInner * Math.cos(rad)}
            y1={12 + rInner * Math.sin(rad)}
            x2={12 + rOuter * Math.cos(rad)}
            y2={12 + rOuter * Math.sin(rad)}
            stroke="currentColor"
            strokeOpacity={isTwelve ? 1 : isCardinal ? 0.78 : 0.45}
            strokeWidth={isTwelve ? 2.1 : isCardinal ? 1.5 : 1.1}
            strokeLinecap="round"
          />
        )
      })}
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    </svg>
  )
}

/**
 * Simple neutral timing/measure icon derived from the tick ring with an emphasized 12 o'clock index.
 * Replaces the generic crosshair icon across tabs and Measure CTAs.
 */
export function MeasureTickIcon({ size = 18, strokeWidth = 1.8, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeOpacity="0.88"
      />
      {/* Emphasized 12 o'clock timing index */}
      <line
        x1="12"
        y1="3"
        x2="12"
        y2="8.2"
        stroke="currentColor"
        strokeWidth={strokeWidth + 0.5}
        strokeLinecap="round"
      />
      {/* 3, 6, 9 o'clock dial ticks */}
      <line x1="21" y1="12" x2="17.8" y2="12" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
      <line x1="12" y1="21" x2="12" y2="17.8" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
      <line x1="3" y1="12" x2="6.2" y2="12" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" />
    </svg>
  )
}
