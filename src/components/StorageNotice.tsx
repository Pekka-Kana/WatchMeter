import { Download } from 'lucide-react'
import type { StorageProblem } from '../hooks/useWatches'
import { downloadText } from '../lib/download'

interface StorageNoticeProps {
  problem: StorageProblem | null
  saveFailed: boolean
  onAcceptProblem: () => void
}

export function StorageNotice({ problem, saveFailed, onAcceptProblem }: StorageNoticeProps) {
  if (!problem && !saveFailed) return null

  const handleAccept = () => {
    if (
      problem?.isBackedUp ||
      window.confirm('The unreadable data will be overwritten and cannot be recovered. Continue?')
    ) {
      onAcceptProblem()
    }
  }

  return (
    <div className="card storage-notice" role="alert">
      {problem ? (
        <>
          <strong>Some saved data couldn&rsquo;t be read</strong>
          <p>
            {problem.isBackedUp
              ? 'The original was kept in this browser. Download a copy before continuing.'
              : 'New readings are not being saved, so the original isn’t overwritten. Download a copy first.'}
          </p>
          <div className="storage-notice-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => downloadText('watchmeter-unreadable.json', problem.raw)}
            >
              <Download size={14} />
              Download copy
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleAccept}>
              Continue without it
            </button>
          </div>
        </>
      ) : (
        <>
          <strong>Changes aren&rsquo;t being saved</strong>
          <p>
            Browser storage is full or blocked. Export a backup from the Watches tab before closing
            the app.
          </p>
        </>
      )}
    </div>
  )
}
