import { ArrowRight, CheckCircle2, Plus, RotateCcw, Undo2, Watch as WatchIcon } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { MetricNumber } from '../components/MetricNumber'
import { OrientationPicker } from '../components/OrientationPicker'
import { TickRing } from '../components/TickRing'
import { useWakeLock } from '../hooks/useWakeLock'
import {
  formatSignedNumber,
  formatTimeHHMM,
  formatTimeHHMMSS,
  getOrientationLabel,
  MS_PER_MINUTE,
  rateDecimalsForSpec,
  suggestTargetWatchTimeMs,
} from '../lib/accuracy'
import { getUncertaintyMs } from '../lib/timeSync'
import type { Measurement, TimeSyncState, Watch, WatchAnalysis, WatchOrientation } from '../types'

const CAPTURE_COOLDOWN_MS = 750

interface MeasureViewProps {
  watches: Watch[]
  selectedWatchId: string | null
  analysesByWatchId: Map<string, WatchAnalysis>
  syncState: TimeSyncState
  getNowMs: () => number
  /** False while the reference time can't be trusted (starts a re-sync if needed) */
  ensureReliableTime: () => boolean
  onSelectWatch: (watchId: string) => void
  onAddWatch: () => void
  onCapture: (input: {
    watchId: string
    referenceTimeMs: number
    watchTimeMs: number
    isBaseline: boolean
    timeSource: string
    syncUncertaintyMs: number | null
    orientation?: WatchOrientation
  }) => Measurement
  onUpdateMeasurement: (
    measurementId: string,
    patch: { watchTimeMs?: number; orientation?: WatchOrientation },
  ) => void
  onUndoMeasurement: (measurementId: string) => unknown
  onOpenDetail: (watchId: string) => void
}

export function MeasureView({
  watches,
  selectedWatchId,
  analysesByWatchId,
  syncState,
  getNowMs,
  ensureReliableTime,
  onSelectWatch,
  onAddWatch,
  onCapture,
  onUpdateMeasurement,
  onUndoMeasurement,
  onOpenDetail,
}: MeasureViewProps) {
  useWakeLock(true)

  const [nowMs, setNowMs] = useState<number>(() => getNowMs())
  const [manualMinuteOffset, setManualMinuteOffset] = useState(0)
  const [startNewRun, setStartNewRun] = useState(false)
  const [orientation, setOrientation] = useState<WatchOrientation | undefined>(undefined)
  const [lastCapturedId, setLastCapturedId] = useState<string | null>(null)
  const [isCoolingDown, setIsCoolingDown] = useState(false)

  const lastTriggerPerfRef = useRef(-Infinity)
  const cooldownTimerRef = useRef<number | null>(null)

  // Smooth live clock readout (~15 fps is crisp for 0.1s tenths without excessive React churn)
  useEffect(() => {
    let rafId = 0
    let lastPaint = 0
    const tick = (ts: number) => {
      if (ts - lastPaint >= 60) {
        setNowMs(getNowMs())
        lastPaint = ts
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [getNowMs])

  useEffect(() => {
    if (!lastCapturedId) return
    document.getElementById('capture-confirmation')?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    })
  }, [lastCapturedId])

  const selectedWatch = watches.find((w) => w.id === selectedWatchId) ?? watches[0] ?? null
  const analysis = selectedWatch ? analysesByWatchId.get(selectedWatch.id) ?? null : null
  const activeRun = analysis?.activeRun ?? null
  const isFirstEver = !analysis || analysis.allEntries.length === 0
  const effectiveBaseline = isFirstEver || startNewRun

  // When starting a new run/baseline, predict from true time instead of the previous drifted run
  const targetWatchTimeMs = suggestTargetWatchTimeMs(
    nowMs,
    effectiveBaseline ? null : activeRun,
    manualMinuteOffset,
  )

  const lastCaptured =
    lastCapturedId && analysis
      ? analysis.allEntries.find((e) => e.id === lastCapturedId) ?? null
      : null

  useEffect(() => {
    return () => {
      if (cooldownTimerRef.current !== null) {
        window.clearTimeout(cooldownTimerRef.current)
      }
    }
  }, [])

  const triggerCapture = () => {
    if (!selectedWatch) return
    const nowPerf = performance.now()
    if (nowPerf - lastTriggerPerfRef.current < CAPTURE_COOLDOWN_MS) return
    if (!ensureReliableTime()) return
    lastTriggerPerfRef.current = nowPerf

    // Capture reference time synchronously at exact pointerdown instant
    const capturedRefMs = getNowMs()
    const capturedTargetMs = suggestTargetWatchTimeMs(
      capturedRefMs,
      effectiveBaseline ? null : activeRun,
      manualMinuteOffset,
    )

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(15)
    }

    const created = onCapture({
      watchId: selectedWatch.id,
      referenceTimeMs: capturedRefMs,
      watchTimeMs: capturedTargetMs,
      isBaseline: effectiveBaseline,
      timeSource: syncState.providerName,
      syncUncertaintyMs: getUncertaintyMs(syncState),
      orientation,
    })

    setLastCapturedId(created.id)
    setStartNewRun(false)
    setManualMinuteOffset(0)
    setOrientation(undefined)
    setIsCoolingDown(true)
    if (cooldownTimerRef.current !== null) {
      window.clearTimeout(cooldownTimerRef.current)
    }
    cooldownTimerRef.current = window.setTimeout(() => {
      setIsCoolingDown(false)
      cooldownTimerRef.current = null
    }, CAPTURE_COOLDOWN_MS)
  }

  const handlePointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    // Only primary touch/mouse button (prevents multi-touch double triggers)
    if (!e.isPrimary) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    triggerCapture()
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.repeat) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      triggerCapture()
    }
  }

  // Space activates a button on key-up in some browsers; the reading is already logged
  const handleKeyUp = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === ' ') e.preventDefault()
  }

  // Screen readers activate buttons with a bare click (detail 0) and no pointer events
  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (e.detail === 0) triggerCapture()
  }

  if (!selectedWatch) {
    return (
      <div className="card empty-state">
        <div className="empty-icon">
          <WatchIcon size={26} />
        </div>
        <h2>Add a watch to measure</h2>
        <p>Create a watch profile first so WatchMeter can log your tap-at-12 readings and calculate daily rate.</p>
        <button type="button" className="btn btn-primary" onClick={onAddWatch}>
          <Plus size={17} />
          Add Watch
        </button>
      </div>
    )
  }

  const isAwaitingSync = syncState.awaitingResync === true
  const isTapBlocked = isCoolingDown || isAwaitingSync
  const rateDecimals = rateDecimalsForSpec(selectedWatch.specMinSpd, selectedWatch.specMaxSpd)
  const secondsUntilTarget = Math.round((targetWatchTimeMs - nowMs) / 1000)
  const capturedOrientationLabel = getOrientationLabel(lastCaptured?.orientation)

  return (
    <>
      {/* Watch selector strip */}
      <div className="watch-selector-bar" role="tablist" aria-label="Select watch to measure">
        {watches.map((w) => (
          <button
            key={w.id}
            type="button"
            role="tab"
            aria-selected={w.id === selectedWatch.id}
            className={`watch-tab-chip ${w.id === selectedWatch.id ? 'active' : ''}`}
            onClick={() => onSelectWatch(w.id)}
          >
            {w.name}
          </button>
        ))}
      </div>

      {/* Live reference & current run readouts — single container with 1px dividers */}
      <div className="card measure-card">
        <div className="measure-readout-grid">
          <div className="readout-cell">
            <span className="readout-label">Reference time</span>
            <span id="measure-ref-time" className="readout-time num">
              {formatTimeHHMMSS(nowMs, true)}
            </span>
            <span className="readout-sub num">
              {syncState.sourceKind === 'http'
                ? `${syncState.providerName} (±${getUncertaintyMs(syncState)} ms)`
                : 'Device clock (unverified)'}
            </span>
          </div>
          <div className="readout-cell">
            <span className="readout-label">
              {activeRun && activeRun.bestRateSpd === null ? 'Latest offset' : 'Average rate'}
            </span>
            {activeRun?.bestRateSpd !== null && activeRun?.bestRateSpd !== undefined ? (
              <MetricNumber
                className="readout-time"
                value={formatSignedNumber(activeRun.bestRateSpd, rateDecimals)}
                unit="s/d"
              />
            ) : activeRun ? (
              <MetricNumber
                className="readout-time"
                value={formatSignedNumber(activeRun.latestOffsetSec)}
                unit="s"
              />
            ) : (
              <span className="readout-time">New</span>
            )}
            <span className="readout-sub">
              {activeRun
                ? `${activeRun.entries.length} ${activeRun.entries.length === 1 ? 'reading' : 'readings'}`
                : 'First sets baseline'}
            </span>
          </div>
        </div>

        {/* Target watch time (hero number on Measure) with -1m / +1m steppers */}
        <div className="target-control-row">
          <button
            id="target-minus-min"
            type="button"
            className="stepper-btn num"
            onClick={() => setManualMinuteOffset((m) => m - 1)}
            aria-label="Subtract one minute from watch target time"
          >
            −1m
          </button>

          <div className="target-time-display">
            <span className="readout-label">Watch reading at 12</span>
            <span id="target-watch-time" className="target-time-value num">
              {formatTimeHHMM(targetWatchTimeMs)}:00
            </span>
            {manualMinuteOffset !== 0 ? (
              <button
                type="button"
                className="chip chip-active"
                onClick={() => setManualMinuteOffset(0)}
                style={{ marginTop: 2 }}
              >
                <RotateCcw size={11} />
                {manualMinuteOffset > 0 ? `+${manualMinuteOffset}m` : `${manualMinuteOffset}m`} · Reset
              </button>
            ) : (
              <span className="readout-sub num">
                {secondsUntilTarget > 0
                  ? `in ~${secondsUntilTarget} s on reference`
                  : `${Math.abs(secondsUntilTarget)} s past reference`}
              </span>
            )}
          </div>

          <button
            id="target-plus-min"
            type="button"
            className="stepper-btn num"
            onClick={() => setManualMinuteOffset((m) => m + 1)}
            aria-label="Add one minute to watch target time"
          >
            +1m
          </button>
        </div>

        {/* Baseline / New Run toggle */}
        <div className="baseline-toggle-row">
          <div className="baseline-toggle-copy">
            <span className="baseline-toggle-title">Start new run (baseline)</span>
            <span className="baseline-toggle-desc">
              {isFirstEver
                ? 'First reading starts Run #1'
                : 'Toggle on after re-setting or winding'}
            </span>
          </div>
          <button
            id="baseline-toggle-switch"
            type="button"
            role="switch"
            aria-checked={effectiveBaseline}
            disabled={isFirstEver}
            className="switch"
            onClick={() => setStartNewRun((v) => !v)}
            aria-label="Start new run baseline"
          >
            <span className="switch-thumb" />
          </button>
        </div>

        {/* Orientation / position selector */}
        <div className="measure-section-row">
          <OrientationPicker
            label="Orientation (optional)"
            value={orientation}
            onChange={setOrientation}
            idPrefix="measure-orientation"
          />
        </div>

        {/* Big Low-Latency Tap Trigger (sole gold control on Measure) */}
        <div className="tap-stage">
          <button
            id="tap-at-12-btn"
            type="button"
            aria-disabled={isTapBlocked}
            className={`tap-trigger ${isTapBlocked ? 'cooling' : ''}`}
            onPointerDown={handlePointerDown}
            onKeyDown={handleKeyDown}
            onKeyUp={handleKeyUp}
            onClick={handleClick}
          >
            <TickRing
              nowMs={nowMs}
              dialFill="#111210"
              compact
              className="tap-trigger-ring"
            />
            <span className="tap-trigger-copy">
              <span className="tap-trigger-kicker">
                {isAwaitingSync
                  ? 'Device was asleep'
                  : isCoolingDown
                  ? 'Reading saved'
                  : effectiveBaseline
                    ? 'Baseline capture'
                    : 'Log measurement'}
              </span>
              <span className="tap-trigger-main">
                {isAwaitingSync
                  ? 'Re-syncing the clock…'
                  : isCoolingDown
                    ? 'Captured'
                    : 'Tap when the second hand hits 12'}
              </span>
              <span className="tap-trigger-sub num">
                Watch shows {formatTimeHHMM(targetWatchTimeMs)}:00
              </span>
            </span>
          </button>
        </div>
      </div>

      {/* Post-capture confirmation & quick ±1m / orientation fix */}
      {lastCaptured && (
        <div id="capture-confirmation" className="capture-banner" role="status" aria-live="polite">
          <div className="capture-banner-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle2 size={18} color="var(--status-good)" />
              <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                {lastCaptured.isEffectiveBaseline ? 'Baseline logged' : 'Reading logged'}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {capturedOrientationLabel && (
                <span className="chip chip-active">{capturedOrientationLabel}</span>
              )}
              <span className="chip chip-neutral num">
                {formatTimeHHMM(lastCaptured.watchTimeMs)}:00
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <MetricNumber
                className="capture-result-offset"
                value={formatSignedNumber(lastCaptured.offsetSec)}
                unit="s"
              />
              <div className="readout-sub">
                {lastCaptured.offsetSec > 0.05
                  ? 'Watch is fast (ahead)'
                  : lastCaptured.offsetSec < -0.05
                    ? 'Watch is slow (behind)'
                    : 'Dead on reference time'}
              </div>
            </div>
            {lastCaptured.deltaOffsetSec !== null && (
              <div style={{ textAlign: 'right' }}>
                <MetricNumber
                  className="capture-result-delta"
                  prefix="Δ "
                  value={formatSignedNumber(lastCaptured.deltaOffsetSec)}
                  unit="s"
                />
                <div className="readout-sub num">
                  {lastCaptured.intervalRateSpd !== null ? (
                    <>
                      <MetricNumber
                        value={formatSignedNumber(lastCaptured.intervalRateSpd, rateDecimals)}
                        unit="s/d"
                      />
                      {lastCaptured.isShortInterval ? ' · <12h' : ''}
                    </>
                  ) : (
                    'Since previous'
                  )}
                </div>
              </div>
            )}
          </div>

          <OrientationPicker
            compact
            value={lastCaptured.orientation}
            onChange={(next) => onUpdateMeasurement(lastCaptured.id, { orientation: next })}
            idPrefix="captured-orientation"
          />

          <div className="capture-banner-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm num"
              onClick={() =>
                onUpdateMeasurement(lastCaptured.id, {
                  watchTimeMs: lastCaptured.watchTimeMs - MS_PER_MINUTE,
                })
              }
            >
              −1m
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm num"
              onClick={() =>
                onUpdateMeasurement(lastCaptured.id, {
                  watchTimeMs: lastCaptured.watchTimeMs + MS_PER_MINUTE,
                })
              }
            >
              +1m
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                onUndoMeasurement(lastCaptured.id)
                setLastCapturedId(null)
              }}
            >
              <Undo2 size={14} />
              Undo
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ marginLeft: 'auto', color: 'var(--text-primary)' }}
              onClick={() => onOpenDetail(selectedWatch.id)}
            >
              History
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      )}
    </>
  )
}
