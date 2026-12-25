import { ArrowLeft, Compass, Flag, Pencil, Trash2, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { AccuracyChart } from '../components/AccuracyChart'
import { MetricNumber } from '../components/MetricNumber'
import { OrientationPicker } from '../components/OrientationPicker'
import { SpecGauge } from '../components/SpecGauge'
import { MeasureTickIcon } from '../components/TickRing'
import {
  formatDuration,
  formatSignedNumber,
  formatTimeHHMM,
  formatTimeHHMMSS,
  getOrientationLabel,
  isWithinSpec,
  MS_PER_DAY,
  MS_PER_MINUTE,
  rateDecimalsForSpec,
  summarizeRatesByOrientation,
  type DeletedMeasurement,
} from '../lib/accuracy'
import { formatSpecRange } from '../lib/specGauge'
import type { Watch, WatchAnalysis, WatchOrientation } from '../types'

interface WatchDetailViewProps {
  watch: Watch
  analysis: WatchAnalysis
  onBack: () => void
  onMeasure: () => void
  onEditWatch: () => void
  onDeleteWatch: () => void
  onUpdateMeasurement: (
    measurementId: string,
    patch: { watchTimeMs?: number; isBaseline?: boolean; orientation?: WatchOrientation },
  ) => void
  onDeleteMeasurement: (measurementId: string) => DeletedMeasurement | null
  onUndoDelete: (deleted: DeletedMeasurement) => void
}

function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function WatchDetailView({
  watch,
  analysis,
  onBack,
  onMeasure,
  onEditWatch,
  onDeleteWatch,
  onUpdateMeasurement,
  onDeleteMeasurement,
  onUndoDelete,
}: WatchDetailViewProps) {
  const [editingOrientationId, setEditingOrientationId] = useState<string | null>(null)
  const [lastDeleted, setLastDeleted] = useState<DeletedMeasurement | null>(null)

  const activeRun = analysis.activeRun
  const latest = analysis.latestMeasurement
  const bestRate = activeRun?.bestRateSpd ?? null
  const rateDecimals = rateDecimalsForSpec(watch.specMinSpd, watch.specMaxSpd)
  const inSpec = isWithinSpec(bestRate, watch.specMinSpd, watch.specMaxSpd)
  const orientationSummaries = summarizeRatesByOrientation(analysis.allEntries)

  const firstOverallId = analysis.allEntries[0]?.id ?? null

  const handleDeleteWatchClick = () => {
    const confirmed = window.confirm(
      `Delete "${watch.name}" and all ${analysis.allEntries.length} logged measurements?`,
    )
    if (confirmed) onDeleteWatch()
  }

  return (
    <>
      <div className="detail-header">
        <div className="detail-header-left">
          <button
            id="detail-back-btn"
            type="button"
            className="icon-btn"
            onClick={onBack}
            aria-label="Back to watches"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="detail-title-group">
            <h1>{watch.name}</h1>
            <p className="watch-meta num" style={{ margin: '2px 0 0' }}>
              {watch.caliber ? `${watch.caliber} · ` : ''}
              {formatSpecRange(watch.specMinSpd, watch.specMaxSpd)}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            id="edit-watch-btn"
            type="button"
            className="icon-btn"
            onClick={onEditWatch}
            aria-label="Edit watch"
          >
            <Pencil size={16} />
          </button>
          <button
            id="delete-watch-btn"
            type="button"
            className="icon-btn"
            onClick={handleDeleteWatchClick}
            aria-label="Delete watch"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      {/* Primary KPI Card — Average rate is clearly the largest hero number */}
      <div className="card kpi-card-container">
        <div className="kpi-grid">
          <div className="kpi-cell">
            <span className="metric-label">Average rate</span>
            <MetricNumber
              className="kpi-hero"
              value={formatSignedNumber(bestRate, rateDecimals)}
              unit="s/d"
            />
            <span
              className={`readout-sub ${
                inSpec === true ? 'status-good' : inSpec === false ? 'status-out' : ''
              }`}
            >
              {inSpec === true
                ? 'In spec'
                : inSpec === false
                  ? 'Out of spec'
                  : 'Needs readings ≥12 h apart'}
            </span>
          </div>

          <div className="kpi-cell">
            <span className="metric-label">Latest offset</span>
            <MetricNumber
              className="kpi-value"
              value={latest ? formatSignedNumber(latest.offsetSec) : '—'}
              unit="s"
            />
            <span className="readout-sub num">
              {activeRun
                ? `Run #${activeRun.runIndex + 1} · ${formatDuration(activeRun.totalElapsedDays * MS_PER_DAY)}`
                : 'No active run'}
            </span>
          </div>
        </div>
        <div className="kpi-gauge-row">
          <SpecGauge
            rateSpd={bestRate}
            specMinSpd={watch.specMinSpd}
            specMaxSpd={watch.specMaxSpd}
          />
        </div>
      </div>

      <button type="button" className="btn btn-primary" onClick={onMeasure}>
        <MeasureTickIcon size={16} />
        Log New Measurement
      </button>

      {/* SVG Accuracy Chart */}
      <AccuracyChart
        runs={analysis.runs}
        specMinSpd={watch.specMinSpd}
        specMaxSpd={watch.specMaxSpd}
      />

      {/* Rate by orientation summary — borderless divided rows inside one card */}
      {orientationSummaries.length > 0 && (
        <div className="card">
          <h2 className="card-heading">Rate by orientation</h2>
          <div className="orientation-summary-list">
            {orientationSummaries.map((item) => {
              const ok = isWithinSpec(item.weightedRateSpd, watch.specMinSpd, watch.specMaxSpd)
              return (
                <div key={item.orientation} className="orientation-summary-row">
                  <div className="orientation-summary-left">
                    <span className="orientation-summary-name">{item.label}</span>
                    <span className="readout-sub">
                      {item.count} {item.count === 1 ? 'log' : 'logs'}
                      {ok === true && <span className="status-good"> · In spec</span>}
                      {ok === false && <span className="status-out"> · Out of spec</span>}
                    </span>
                  </div>
                  <MetricNumber
                    className="metric-value"
                    value={formatSignedNumber(item.weightedRateSpd, rateDecimals)}
                    unit="s/d"
                  />
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Measurement History grouped by runs (newest first) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 className="card-heading" style={{ margin: '4px 0 0' }}>
          Measurement log ({analysis.allEntries.length})
        </h2>

        <div role="status">
          {lastDeleted && (
            <div className="undo-bar">
              <span>
                Reading deleted
                {lastDeleted.promotedId ? '. The next one is now the baseline' : ''}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  onUndoDelete(lastDeleted)
                  setLastDeleted(null)
                }}
              >
                <Undo2 size={14} />
                Undo
              </button>
            </div>
          )}
        </div>

        {analysis.runs.length === 0 ? (
          <div className="card">
            <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
              No measurements logged yet. Tap &ldquo;Log New Measurement&rdquo; to record your
              baseline.
            </p>
          </div>
        ) : (
          [...analysis.runs].reverse().map((run) => (
            <section key={run.runIndex} className="run-group">
              <div className="run-group-header">
                <span>
                  Run #{run.runIndex + 1} · {run.entries.length}{' '}
                  {run.entries.length === 1 ? 'reading' : 'readings'}
                </span>
                <span className="num">
                  {run.bestRateSpd !== null ? (
                    <>
                      Average{' '}
                      <MetricNumber value={formatSignedNumber(run.bestRateSpd, rateDecimals)} unit="s/d" />
                    </>
                  ) : run.entries.length > 1 ? (
                    'Under 12 h'
                  ) : (
                    'Baseline only'
                  )}
                </span>
              </div>

              <div className="card run-card">
                {[...run.entries].reverse().map((entry) => {
                  const isFirstEver = entry.id === firstOverallId
                  const orientationLabel = getOrientationLabel(entry.orientation)
                  const isEditingOrientation = editingOrientationId === entry.id

                  return (
                    <div key={entry.id} className="log-row">
                      <div className="log-row-main">
                        <div className="log-row-left">
                          <span className="log-date">{formatDateTime(entry.referenceTimeMs)}</span>
                          <span className="log-sub num">
                            Watch {formatTimeHHMM(entry.watchTimeMs)}:00 · Ref{' '}
                            {formatTimeHHMMSS(entry.referenceTimeMs, true)}
                          </span>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 3 }}>
                            {entry.isEffectiveBaseline && (
                              <span className="chip chip-active">Baseline</span>
                            )}
                            {orientationLabel && (
                              <span className="chip chip-neutral">{orientationLabel}</span>
                            )}
                            {entry.isShortInterval && (
                              <span className="chip chip-out">&lt;12h interval</span>
                            )}
                            {entry.timeSource === 'Device clock' && (
                              <span className="chip chip-neutral">Device clock</span>
                            )}
                          </div>
                        </div>

                        <div className="log-row-right">
                          <MetricNumber
                            className="log-offset"
                            value={formatSignedNumber(entry.offsetSec)}
                            unit="s"
                          />
                          {entry.deltaOffsetSec !== null && (
                            <MetricNumber
                              className="log-delta"
                              prefix="Δ "
                              value={formatSignedNumber(entry.deltaOffsetSec)}
                              unit="s"
                              title="Gain/loss since previous measurement"
                            />
                          )}
                          {entry.intervalRateSpd !== null ? (
                            <MetricNumber
                              className="log-rate"
                              value={formatSignedNumber(entry.intervalRateSpd, rateDecimals)}
                              unit="s/d"
                            />
                          ) : (
                            <span className="log-rate">Start of run</span>
                          )}
                        </div>
                      </div>

                      {isEditingOrientation && (
                        <OrientationPicker
                          compact
                          value={entry.orientation}
                          onChange={(next) => {
                            onUpdateMeasurement(entry.id, { orientation: next })
                            setEditingOrientationId(null)
                          }}
                          idPrefix={`log-orientation-${entry.id}`}
                        />
                      )}

                      <div className="log-row-controls">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ marginRight: 'auto' }}
                          onClick={() =>
                            setEditingOrientationId(isEditingOrientation ? null : entry.id)
                          }
                        >
                          <Compass size={13} />
                          {orientationLabel ?? 'Orientation'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm num"
                          onClick={() =>
                            onUpdateMeasurement(entry.id, {
                              watchTimeMs: entry.watchTimeMs - MS_PER_MINUTE,
                            })
                          }
                          title="Shift logged watch time by -1 minute"
                        >
                          −1m
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm num"
                          onClick={() =>
                            onUpdateMeasurement(entry.id, {
                              watchTimeMs: entry.watchTimeMs + MS_PER_MINUTE,
                            })
                          }
                          title="Shift logged watch time by +1 minute"
                        >
                          +1m
                        </button>
                        {!isFirstEver && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              onUpdateMeasurement(entry.id, { isBaseline: !entry.isBaseline })
                            }
                          >
                            <Flag size={13} />
                            {entry.isBaseline ? 'Unset baseline' : 'Make baseline'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: 'var(--status-bad)' }}
                          onClick={() => setLastDeleted(onDeleteMeasurement(entry.id))}
                          aria-label="Delete measurement"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          ))
        )}
      </div>
    </>
  )
}
