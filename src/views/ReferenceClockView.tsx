import { RefreshCw } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { MetricNumber } from '../components/MetricNumber'
import { TickRing } from '../components/TickRing'
import { useWakeLock } from '../hooks/useWakeLock'
import { getUncertaintyMs } from '../lib/timeSync'
import type { TimeSyncState } from '../types'

interface ReferenceClockViewProps {
  syncState: TimeSyncState
  getNowMs: () => number
  onResync: () => void
  /** Extra cards shown below the clock */
  children?: ReactNode
}

export function ReferenceClockView({
  syncState,
  getNowMs,
  onResync,
  children,
}: ReferenceClockViewProps) {
  useWakeLock(true)

  const [nowMs, setNowMs] = useState<number>(() => getNowMs())

  useEffect(() => {
    let rafId = 0
    const tick = () => {
      setNowMs(getNowMs())
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [getNowMs])

  const date = new Date(nowMs)
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  const ss = String(date.getSeconds()).padStart(2, '0')
  const tenths = Math.floor(date.getMilliseconds() / 100)
  const fractionalSec = date.getSeconds() + date.getMilliseconds() / 1000
  const approachingTop = fractionalSec >= 55 || fractionalSec < 0.8

  const dateStr = date.toLocaleDateString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })

  const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone
  const isSyncing = syncState.status === 'syncing' || syncState.status === 'idle'

  const deviceDriftValue =
    syncState.sourceKind === 'http'
      ? `${syncState.deviceOffsetMs > 0 ? '+' : syncState.deviceOffsetMs < 0 ? '−' : '±'}${Math.abs(syncState.deviceOffsetMs)}`
      : null

  return (
    <>
      <div className="card clock-dial-card">
        <div className="clock-ring-wrapper">
          <TickRing nowMs={nowMs} className="clock-ring-svg" />

          <div className="clock-center-readout">
            <div id="reference-clock-digits" className="clock-digits num">
              {hh}:{mm}:{ss}
              <span className="clock-tenths">.{tenths}</span>
            </div>
            <div className="clock-date-label">{dateStr}</div>
            <span className={`chip ${approachingTop ? 'chip-good' : 'chip-neutral'}`} style={{ marginTop: 4 }}>
              {approachingTop ? 'Top of minute (:00)' : tzName}
            </span>
          </div>
        </div>

        <div className="clock-sync-grid">
          <div className="readout-cell">
            <span className="readout-label">Time source</span>
            <span className="metric-value">{syncState.providerName}</span>
            <span className="readout-sub num">
              {syncState.sourceKind === 'http'
                ? `Accuracy ±${getUncertaintyMs(syncState)} ms`
                : 'Offline / fallback'}
            </span>
          </div>
          <div className="readout-cell">
            <span className="readout-label">Device offset</span>
            {deviceDriftValue !== null ? (
              <MetricNumber className="metric-value" value={deviceDriftValue} unit="ms" />
            ) : (
              <span className="metric-value">Unverified</span>
            )}
            <span className="readout-sub num">
              {syncState.rttMs !== null ? `Network RTT ${syncState.rttMs} ms` : 'No network RTT'}
            </span>
          </div>
        </div>

        <button
          id="clock-resync-btn"
          type="button"
          className="btn btn-secondary"
          style={{ width: '100%' }}
          onClick={onResync}
          disabled={isSyncing}
        >
          <RefreshCw size={15} className={isSyncing ? 'spin' : ''} />
          {isSyncing ? 'Synchronizing…' : 'Re-sync reference time'}
        </button>
      </div>

      {children}

      <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', textAlign: 'center', margin: 0 }}>
        <a
          href={`${import.meta.env.BASE_URL}THIRD_PARTY_LICENSES.txt`}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: 'var(--text-secondary)', textDecoration: 'underline', textUnderlineOffset: 3 }}
        >
          Open-source licenses
        </a>
      </p>
    </>
  )
}
