interface MetricNumberProps {
  /** Formatted numeric part (e.g. "+2.4", "−8.0", "+9", "—") */
  value: string
  /** Optional unit rendered smaller and lighter (e.g. "s/d", "s", "ms") */
  unit?: string
  /** Optional prefix (e.g. "Δ ") */
  prefix?: string
  className?: string
  title?: string
}

/**
 * Shared horological numeric readout with tabular numerals and smaller, lighter units.
 */
export function MetricNumber({ value, unit, prefix, className = '', title }: MetricNumberProps) {
  return (
    <span className={`num ${className}`.trim()} title={title}>
      {prefix && <span className="num-prefix">{prefix}</span>}
      <span className="num-value">{value}</span>
      {unit && value !== '—' && <span className="num-unit"> {unit}</span>}
    </span>
  )
}
