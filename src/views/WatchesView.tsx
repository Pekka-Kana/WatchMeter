import { ChevronRight, Plus, Watch as WatchIcon } from 'lucide-react'
import { MetricNumber } from '../components/MetricNumber'
import { SpecGauge } from '../components/SpecGauge'
import { MeasureTickIcon } from '../components/TickRing'
import {
  formatDuration,
  formatSignedNumber,
  isWithinSpec,
  rateDecimalsForSpec,
} from '../lib/accuracy'
import { formatSpecRange } from '../lib/specGauge'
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
        <h1 className="section-title">
          Watches{watches.length > 0 ? ` (${watches.length})` : ''}
        </h1>
        <button id="add-watch-btn" type="button" className="btn btn-primary btn-sm" onClick={onAddWatch}>
          <Plus size={15} />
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
              badgeLabel = activeRun && activeRun.entries.length > 1 ? 'Under 12 h' : 'Baseline set'
              badgeClass = 'chip-active'
            } else if (inSpec === true) {
              badgeLabel = 'In spec'
              badgeClass = 'chip-good'
            } else if (inSpec === false) {
              badgeLabel = 'Out of spec'
              badgeClass = 'chip-out'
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
                    <p className="watch-meta num">
                      {watch.caliber ? `${watch.caliber} · ` : ''}
                      Spec {formatSpecRange(watch.specMinSpd, watch.specMaxSpd)}
                    </p>
                  </div>
                  <span className={`chip ${badgeClass}`}>{badgeLabel}</span>
                </div>

                <div className="watch-metrics-row">
                  <div className="metric-cell metric-cell-primary">
                    <span className="metric-label">Average rate</span>
                    <MetricNumber
                      className="metric-hero"
                      value={formatSignedNumber(
                        bestRate,
                        rateDecimalsForSpec(watch.specMinSpd, watch.specMaxSpd),
                      )}
                      unit="s/d"
                    />
                  </div>
                  <div className="metric-cell">
                    <span className="metric-label">Offset</span>
                    <MetricNumber
                      className="metric-value"
                      value={latest ? formatSignedNumber(latest.offsetSec) : '—'}
                      unit="s"
                    />
                  </div>
                  <div className="metric-cell">
                    <span className="metric-label">Last check</span>
                    <span className="metric-value num">{lastAgo}</span>
                  </div>
                </div>

                <SpecGauge
                  rateSpd={bestRate}
                  specMinSpd={watch.specMinSpd}
                  specMaxSpd={watch.specMaxSpd}
                />

                <div className="watch-card-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onSelectMeasure(watch.id)}
                  >
                    <MeasureTickIcon size={16} />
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
