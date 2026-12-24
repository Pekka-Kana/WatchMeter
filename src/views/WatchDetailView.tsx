import { ArrowLeft, Compass, Crosshair, Flag, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { AccuracyChart } from '../components/AccuracyChart'
import { OrientationPicker } from '../components/OrientationPicker'
import {
  formatDuration,
  formatSignedRate,
  formatSignedSeconds,
  formatTimeHHMM,
  formatTimeHHMMSS,
  getOrientationLabel,
  isWithinSpec,
  MS_PER_DAY,
  MS_PER_MINUTE,
  summarizeRatesByOrientation,
} from '../lib/accuracy'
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
  onDeleteMeasurement: (measurementId: string) => void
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
}: WatchDetailViewProps) {
  const [editingOrientationId, setEditingOrientationId] = useState<string | null>(null)

  const activeRun = analysis.activeRun
  const latest = analysis.latestMeasurement
  const bestRate = activeRun?.bestRateSpd ?? null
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
            <p className="watch-meta" style={{ margin: '2px 0 0' }}>
              {watch.caliber ? `${watch.caliber} · ` : ''}
              {watch.specMinSpd > 0 ? `+${watch.specMinSpd}` : watch.specMinSpd} to +
              {watch.specMaxSpd} s/d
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

      {/* Primary KPI Card — single container with 1px vertical divider */}
      <div className="card kpi-card-container">
        <div className="kpi-grid">
          <div className="kpi-cell">
            <span className="metric-label">Active Run Rate (OLS)</span>
            <span
              className={`kpi-value mono ${
                inSpec === true ? 'good' : inSpec === false ? 'out' : ''
              }`}
            >
              {formatSignedRate(bestRate)}
            </span>
            <span className="readout-sub">
              {inSpec === true
                ? 'In spec'
                : inSpec === false
                  ? 'Out of spec'
                  : 'Needs ≥2 readings'}
            </span>
          </div>

          <div className="kpi-cell">
            <span className="metric-label">Latest Offset</span>
            <span className="kpi-value mono">
              {latest ? formatSignedSeconds(latest.offsetSec) : '—'}
            </span>
            <span className="readout-sub">
              {activeRun
                ? `Run #${activeRun.runIndex + 1} · ${formatDuration(activeRun.totalElapsedDays * MS_PER_DAY)}`
                : 'No active run'}
            </span>
          </div>
        </div>
      </div>

      <button type="button" className="btn btn-primary" onClick={onMeasure}>
        <Crosshair size={16} />
        Log New Measurement
      </button>

      {/* SVG Accuracy Chart */}
      <AccuracyChart
        runs={analysis.runs}
        specMinSpd={watch.specMinSpd}
        specMaxSpd={watch.specMaxSpd}
      />

      {/* Rate by Orientation summary — borderless divided rows inside one card */}
      {orientationSummaries.length > 0 && (
        <div className="card">
          <h2 style={{ fontSize: '0.96rem', margin: '0 0 8px' }}>Rate by Orientation</h2>
          <div className="orientation-summary-list">
            {orientationSummaries.map((item) => {
              const ok = isWithinSpec(item.weightedRateSpd, watch.specMinSpd, watch.specMaxSpd)
              return (
                <div key={item.orientation} className="orientation-summary-row">
                  <div className="orientation-summary-left">
                    <span className="orientation-summary-name">{item.label}</span>
                    <span className="readout-sub">
                      {item.count} {item.count === 1 ? 'log' : 'logs'}
                      {ok === true ? ' · In spec' : ok === false ? ' · Out of spec' : ''}
                    </span>
                  </div>
                  <span
                    className={`metric-value mono ${
                      ok === true ? 'good' : ok === false ? 'out' : ''
                    }`}
                  >
                    {formatSignedRate(item.weightedRateSpd)}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Measurement History grouped by runs (newest first) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ fontSize: '0.96rem', margin: '4px 0 0' }}>
          Measurement Log ({analysis.allEntries.length})
        </h2>

        {analysis.runs.length === 0 ? (
          <div className="card">
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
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
                <span className="mono">
                  {run.bestRateSpd !== null
                    ? `OLS ${formatSignedRate(run.bestRateSpd)}`
                    : 'Baseline only'}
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
                          <span className="log-sub mono">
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
                          <span className="log-offset mono">
                            {formatSignedSeconds(entry.offsetSec)}
                          </span>
                          {entry.deltaOffsetSec !== null && (
                            <span
                              className="log-delta mono"
                              title="Gain/loss since previous measurement"
                            >
                              Δ {formatSignedSeconds(entry.deltaOffsetSec)}
                            </span>
                          )}
                          <span className="log-rate mono">
                            {entry.intervalRateSpd !== null
                              ? formatSignedRate(entry.intervalRateSpd)
                              : 'Start of run'}
                          </span>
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
                          className="btn btn-ghost btn-sm mono"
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
                          className="btn btn-ghost btn-sm mono"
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
                            {entry.isBaseline ? 'Unset Baseline' : 'Make Baseline'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: 'var(--status-bad)' }}
                          onClick={() => onDeleteMeasurement(entry.id)}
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
