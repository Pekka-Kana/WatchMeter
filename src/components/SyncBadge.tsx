import { RefreshCw } from 'lucide-react'
import type { TimeSyncState } from '../types'

interface SyncBadgeProps {
  syncState: TimeSyncState
  onResync: () => void
}

export function SyncBadge({ syncState, onResync }: SyncBadgeProps) {
  const isSyncing = syncState.status === 'syncing' || syncState.status === 'idle'
  const isHttpSynced = syncState.status === 'synced' && syncState.sourceKind === 'http'

  const dotClass = isSyncing ? 'syncing' : isHttpSynced ? 'synced' : 'fallback'

  const label = isSyncing
    ? 'Syncing…'
    : isHttpSynced
      ? `NTP ±${syncState.uncertaintyMs ?? '?'}ms`
      : 'Device clock'

  const title = isHttpSynced
    ? `Synced via ${syncState.providerName} (RTT ${syncState.rttMs} ms, device offset ${syncState.deviceOffsetMs >= 0 ? '+' : ''}${syncState.deviceOffsetMs} ms). Tap to re-sync.`
    : `${syncState.errorMessage ?? 'Using device clock'}. Tap to retry network sync.`

  return (
    <button
      id="sync-status-btn"
      type="button"
      className="sync-pill"
      onClick={onResync}
      title={title}
      aria-label={`Time sync status: ${label}. Tap to re-sync.`}
    >
      <span className={`sync-dot ${dotClass}`} aria-hidden="true" />
      <span className="mono">{label}</span>
      <RefreshCw size={12} className={isSyncing ? 'spin' : ''} aria-hidden="true" />
    </button>
  )
}
