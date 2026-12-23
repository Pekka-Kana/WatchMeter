import { ChevronRight, Crosshair, Plus, Watch as WatchIcon } from 'lucide-react'
import {
  formatDuration,
  formatSignedRate,
  formatSignedSeconds,
  isWithinSpec,
} from '../lib/accuracy'
import type { Watch, WatchAnalysis } from '../types'

interface WatchesViewProps {
  watches: Watch[]
  analysesByWatchId: Map<string, WatchAnalysis>
  nowMs: number
  onAddWatch: () => void
  onSelectMeasure: (watchId: string) => void
  onOpenDetail: (watchId: string) => void
}

export function WatchesView({
  watches,
  analysesByWatchId,
  nowMs,
  onAddWatch,
  onSelectMeasure,
  onOpenDetail,
}: WatchesViewProps) {
  return (
    <>
      <div className="section-header">
        <div>
          <h1 className="section-title">Your Watches</h1>
          <p className="section-subtitle">
            {watches.length === 0
              ? 'Add a timepiece to start tracking accuracy'
              : `${watches.length} ${watches.length === 1 ? 'watch' : 'watches'} tracked`}
          </p>
        </div>
        <button id="add-watch-btn" type="button" className="btn btn-primary" onClick={onAddWatch}>
          <Plus size={17} />
          Add Watch
        </button>
      </div>

      {watches.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-icon">
            <WatchIcon size={26} />
          </div>
          <h2>No watches yet</h2>
          <p>
            Add a mechanical or quartz watch, then tap when its second hand crosses 12 to measure
            drift against synced reference time.
          </p>
          <button
            id="empty-add-watch-btn"
            type="button"
            className="btn btn-primary"
            style={{ marginTop: 6 }}
            onClick={onAddWatch}
          >
            <Plus size={17} />
            Add Your First Watch
          </button>
        </div>
      ) : (
        <div className="watch-list">
          {watches.map((watch) => {
            const analysis = analysesByWatchId.get(watch.id)
            const activeRun = analysis?.activeRun ?? null
            const latest = analysis?.latestMeasurement ?? null
            const bestRate = activeRun?.bestRateSpd ?? null
            const inSpec = isWithinSpec(bestRate, watch.specMinSpd, watch.specMaxSpd)

            let badgeLabel = 'No readings'
            let badgeClass = 'chip-neutral'
            if (latest && bestRate === null) {
              badgeLabel = 'Baseline set'
              badgeClass = 'chip-brass'
            } else if (inSpec === true) {
              badgeLabel = 'In spec'
              badgeClass = 'chip-good'
            } else if (inSpec === false) {
              badgeLabel = 'Out of spec'
              badgeClass = 'chip-warn'
            }

            const lastAgo = latest
              ? nowMs - latest.referenceTimeMs < 60_000
                ? 'Just now'
                : `${formatDuration(nowMs - latest.referenceTimeMs)} ago`
              : '—'

            return (
              <article key={watch.id} className="watch-card">
                <div
                  className="watch-card-top"
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenDetail(watch.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onOpenDetail(watch.id)
                    }
                  }}
                >
                  <div>
                    <h2 className="watch-name">{watch.name}</h2>
                    <p className="watch-meta">
                      {watch.caliber ? `${watch.caliber} · ` : ''}
                      Spec {watch.specMinSpd > 0 ? `+${watch.specMinSpd}` : watch.specMinSpd} to +
                      {watch.specMaxSpd} s/d
                    </p>
                  </div>
                  <span className={`chip ${badgeClass}`}>{badgeLabel}</span>
                </div>

                <div className="watch-metrics-row">
                  <div className="metric-cell">
                    <span className="metric-label">Rate (OLS)</span>
                    <span
                      className={`metric-value mono ${
                        inSpec === true ? 'good' : inSpec === false ? 'warn' : ''
                      }`}
                    >
                      {formatSignedRate(bestRate)}
                    </span>
                  </div>
                  <div className="metric-cell">
                    <span className="metric-label">Offset</span>
                    <span className="metric-value mono">
                      {latest ? formatSignedSeconds(latest.offsetSec) : '—'}
                    </span>
                  </div>
                  <div className="metric-cell">
                    <span className="metric-label">Last Check</span>
                    <span className="metric-value">{lastAgo}</span>
                  </div>
                </div>

                <div className="watch-card-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onSelectMeasure(watch.id)}
                  >
                    <Crosshair size={16} />
                    Measure
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => onOpenDetail(watch.id)}
                  >
                    History
                    <ChevronRight size={16} />
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}
