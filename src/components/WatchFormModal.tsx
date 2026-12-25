import { X } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import type { WatchInput } from '../hooks/useWatches'
import { DEFAULT_SPEC_MAX_SPD, DEFAULT_SPEC_MIN_SPD } from '../lib/accuracy'
import { parseSpecBounds } from '../lib/specGauge'
import type { Watch } from '../types'

interface WatchFormModalProps {
  initial?: Watch | null
  onSave: (input: WatchInput) => void
  onClose: () => void
}

const SPEC_PRESETS = [
  { label: 'COSC (−4/+6)', min: -4, max: 6 },
  { label: 'METAS (0/+5)', min: 0, max: 5 },
  { label: 'Superlative (−2/+2)', min: -2, max: 2 },
  { label: 'Standard (−10/+15)', min: -10, max: 15 },
  { label: 'Quartz (−0.5/+0.5)', min: -0.5, max: 0.5 },
]

export function WatchFormModal({ initial, onSave, onClose }: WatchFormModalProps) {
  const [name, setName] = useState(initial?.name ?? '')
  const [caliber, setCaliber] = useState(initial?.caliber ?? '')
  const [specMin, setSpecMin] = useState(String(initial?.specMinSpd ?? DEFAULT_SPEC_MIN_SPD))
  const [specMax, setSpecMax] = useState(String(initial?.specMaxSpd ?? DEFAULT_SPEC_MAX_SPD))
  const [error, setError] = useState<string | null>(null)

  const dialogRef = useRef<HTMLDialogElement>(null)
  const nameInputRef = useRef<HTMLInputElement>(null)

  // A native modal dialog traps focus, handles Escape and returns focus when closed.
  // Layout effect: close() must run before React removes the element, or focus is lost.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    nameInputRef.current?.focus()
    return () => dialog?.close()
  }, [])

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Please enter a watch name.')
      return
    }
    const spec = parseSpecBounds(specMin, specMax)
    if (!spec) {
      setError('Enter both spec bounds, with the lower one less than the upper one.')
      return
    }
    onSave({
      name: trimmed,
      caliber: caliber.trim() || undefined,
      ...spec,
    })
  }

  return (
    <dialog
      ref={dialogRef}
      className="modal-backdrop"
      aria-labelledby="watch-modal-title"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <form className="modal-panel" onSubmit={handleSubmit}>
        <div className="modal-header">
          <h2 id="watch-modal-title">{initial ? 'Edit Watch' : 'Add Watch'}</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="watch-name-input">
            Watch name
          </label>
          <input
            id="watch-name-input"
            className="form-input"
            type="text"
            placeholder="e.g. Omega Speedmaster"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            ref={nameInputRef}
            required
          />
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="watch-caliber-input">
            Movement / caliber (optional)
          </label>
          <input
            id="watch-caliber-input"
            className="form-input"
            type="text"
            placeholder="e.g. Cal. 3861, NH35A, 9F85"
            value={caliber}
            onChange={(e) => setCaliber(e.target.value)}
          />
        </div>

        <div className="form-field">
          <span className="form-label">Target accuracy spec (s/day)</span>
          <div className="preset-row">
            {SPEC_PRESETS.map((preset) => {
              const active = Number(specMin) === preset.min && Number(specMax) === preset.max
              return (
                <button
                  key={preset.label}
                  type="button"
                  className={`chip num ${active ? 'chip-active' : 'chip-neutral'}`}
                  onClick={() => {
                    setSpecMin(String(preset.min))
                    setSpecMax(String(preset.max))
                    setError(null)
                  }}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
          <div className="form-row-2">
            <div>
              <label className="form-label" htmlFor="spec-min-input">
                Min (s/d)
              </label>
              <input
                id="spec-min-input"
                className="form-input num"
                type="number"
                step="0.1"
                value={specMin}
                onChange={(e) => setSpecMin(e.target.value)}
              />
            </div>
            <div>
              <label className="form-label" htmlFor="spec-max-input">
                Max (s/d)
              </label>
              <input
                id="spec-max-input"
                className="form-input num"
                type="number"
                step="0.1"
                value={specMax}
                onChange={(e) => setSpecMax(e.target.value)}
              />
            </div>
          </div>
        </div>

        {error && (
          <p role="alert" style={{ color: 'var(--status-bad)', fontSize: '0.82rem', margin: 0 }}>{error}</p>
        )}

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button id="save-watch-btn" type="submit" className="btn btn-primary">
            {initial ? 'Save Changes' : 'Add Watch'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
