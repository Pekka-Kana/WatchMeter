import { RefreshCw } from 'lucide-react'
import { getUncertaintyMs } from '../lib/timeSync'
import type { TimeSyncState } from '../types'

interface SyncBadgeProps {
  syncState: TimeSyncState
  onResync: () => void
}

export function SyncBadge({ syncState, onResync }: SyncBadgeProps) {
  const isSyncing = syncState.status === 'syncing' || syncState.status === 'idle'
  const isHttpSynced = syncState.status === 'synced' && syncState.sourceKind === 'http'
  const isFallback = !isSyncing && !isHttpSynced

  const uncertaintyMs = getUncertaintyMs(syncState) ?? '?'
  const ariaLabel = isSyncing
    ? 'Syncing reference time'
    : isHttpSynced
      ? `Synced ±${uncertaintyMs} ms. Tap to re-sync.`
      : 'Device clock. Tap to retry network sync.'

  const title = isHttpSynced
    ? `Synced via HTTP API (${syncState.providerName}, RTT ${syncState.rttMs} ms, device offset ${syncState.deviceOffsetMs >= 0 ? '+' : ''}${syncState.deviceOffsetMs} ms). ${syncState.errorMessage ? `${syncState.errorMessage}. ` : ''}Tap to re-sync.`
    : `${syncState.errorMessage ?? 'Using device clock'}. Tap to retry network sync.`

  return (
    <button
      id="sync-status-btn"
      type="button"
      className={`sync-status-btn ${isFallback ? 'fallback' : ''}`}
      onClick={onResync}
      title={title}
      aria-label={ariaLabel}
    >
      <span className="num">
        {isSyncing ? (
          'Syncing…'
        ) : isHttpSynced ? (
          <>
            Synced ±{uncertaintyMs}
            <span className="num-unit"> ms</span>
          </>
        ) : (
          'Device clock'
        )}
      </span>
      <RefreshCw size={13} className={isSyncing ? 'spin' : ''} aria-hidden="true" />
    </button>
  )
}
