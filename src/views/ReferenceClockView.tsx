import { RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useWakeLock } from '../hooks/useWakeLock'
import type { TimeSyncState } from '../types'

interface ReferenceClockViewProps {
  syncState: TimeSyncState
  getNowMs: () => number
  onResync: () => void
}

const TICKS = Array.from({ length: 60 }, (_, i) => i)

export function ReferenceClockView({ syncState, getNowMs, onResync }: ReferenceClockViewProps) {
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
  const angleDeg = fractionalSec * 6
  const approachingTop = fractionalSec >= 55 || fractionalSec < 0.8

  const dateStr = date.toLocaleDateString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })

  const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone
  const isSyncing = syncState.status === 'syncing' || syncState.status === 'idle'

  const deviceDriftLabel =
    syncState.sourceKind === 'http'
      ? `${syncState.deviceOffsetMs >= 0 ? '+' : ''}${syncState.deviceOffsetMs} ms`
      : 'Unverified'

  return (
    <>
      <div className="section-header">
        <div>
          <h1 className="section-title">Reference Clock</h1>
          <p className="section-subtitle">Synced atomic reference for setting your watch</p>
        </div>
      </div>

      <div className="card clock-dial-card">
        <div className="clock-ring-wrapper">
          <svg className="clock-ring-svg" viewBox="0 0 240 240" aria-hidden="true">
            {/* Outer subtle bezel */}
            <circle
              cx="120"
              cy="120"
              r="112"
              fill="var(--bg-surface-subtle)"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="1.5"
            />

            {/* 60 horological dial ticks */}
            {TICKS.map((i) => {
              const isTwelve = i === 0
              const isHour = i % 5 === 0
              const rOuter = 104
              const rInner = isTwelve ? 88 : isHour ? 92 : 98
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
                      ? '#d8b36a'
                      : isHour
                        ? 'rgba(241,243,247,0.65)'
                        : 'rgba(152,162,179,0.28)'
                  }
                  strokeWidth={isTwelve ? 3.2 : isHour ? 2 : 1}
                  strokeLinecap="round"
                />
              )
            })}

            {/* Smooth sweep indicator orbiting the outer track */}
            <g transform={`rotate(${angleDeg} 120 120)`}>
              <line
                x1="120"
                y1="34"
                x2="120"
                y2="16"
                stroke={approachingTop ? '#34c789' : '#d8b36a'}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <circle
                cx="120"
                cy="18"
                r={approachingTop ? 5 : 4}
                fill={approachingTop ? '#34c789' : '#d8b36a'}
              />
            </g>
          </svg>

          <div className="clock-center-readout">
            <div id="reference-clock-digits" className="clock-digits mono">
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
          <div className="readout-box">
            <span className="readout-label">Time Source</span>
            <span className="metric-value">{syncState.providerName}</span>
            <span className="readout-sub">
              {syncState.sourceKind === 'http'
                ? `Accuracy ±${syncState.uncertaintyMs} ms`
                : 'Offline / fallback'}
            </span>
          </div>
          <div className="readout-box">
            <span className="readout-label">Device Clock Offset</span>
            <span className="metric-value mono">{deviceDriftLabel}</span>
            <span className="readout-sub">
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
          {isSyncing ? 'Synchronizing…' : 'Re-sync Reference Time'}
        </button>
      </div>

      <div className="card" style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
        <strong style={{ color: 'var(--text-primary)' }}>Setting tip:</strong> Pull your watch crown
        when the second hand reaches 12 (hacking movements), align the minute hand to the next full
        minute, and push the crown in as the sweep marker hits the brass 12 o&apos;clock index.
      </div>

      <p style={{ textAlign: 'center', fontSize: '0.74rem', color: 'var(--text-muted)', margin: '2px 0 0' }}>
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
