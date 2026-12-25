import { Download, Upload } from 'lucide-react'
import { useRef, useState, type ChangeEvent } from 'react'
import type { ImportSummary } from '../hooks/useWatches'
import { downloadText } from '../lib/download'

interface BackupCardProps {
  hasData: boolean
  getExportText: () => string
  onImport: (text: string) => ImportSummary | null
}

function describeImport(result: ImportSummary | null): string {
  if (!result) return 'That file isn’t a WatchMeter backup.'
  const added = `Added watches: ${result.addedWatches}, readings: ${result.addedMeasurements}.`
  return result.skipped > 0 ? `${added} Damaged entries skipped: ${result.skipped}.` : added
}

export function BackupCard({ hasData, getExportText, onImport }: BackupCardProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    try {
      setMessage(describeImport(onImport(await file.text())))
    } catch {
      setMessage('That file couldn’t be opened.')
    }
    input.value = '' // Allow choosing the same file again
  }

  return (
    <section className="card backup-card">
      <h2 className="card-heading">Backup</h2>
      <p>Your data is stored only in this browser. Importing adds to it and never replaces it.</p>
      <div className="backup-actions">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={!hasData}
          onClick={() =>
            downloadText(
              `watchmeter-backup-${new Date().toISOString().slice(0, 10)}.json`,
              getExportText(),
            )
          }
        >
          <Download size={14} />
          Export
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => inputRef.current?.click()}
        >
          <Upload size={14} />
          Import
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="application/json,.json"
          aria-label="Backup file to import"
          hidden
          onChange={(e) => void handleFile(e)}
        />
      </div>
      <p role="status">{message}</p>
    </section>
  )
}
