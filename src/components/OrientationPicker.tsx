import { WATCH_ORIENTATIONS } from '../lib/accuracy'
import type { WatchOrientation } from '../types'

interface OrientationPickerProps {
  value: WatchOrientation | undefined
  onChange: (next: WatchOrientation | undefined) => void
  compact?: boolean
  label?: string
  idPrefix?: string
}

export function OrientationPicker({
  value,
  onChange,
  compact = false,
  label,
  idPrefix = 'orientation',
}: OrientationPickerProps) {
  return (
    <div className={`orientation-picker ${compact ? 'compact' : ''}`}>
      {label && <span className="orientation-picker-label">{label}</span>}
      <div className="orientation-grid" role="group" aria-label={label ?? 'Watch orientation'}>
        {WATCH_ORIENTATIONS.map((item) => {
          const active = value === item.id
          return (
            <button
              key={item.id}
              id={`${idPrefix}-${item.id}`}
              type="button"
              aria-pressed={active}
              className={`orientation-btn ${active ? 'active' : ''}`}
              onClick={() => onChange(active ? undefined : item.id)}
            >
              {item.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
