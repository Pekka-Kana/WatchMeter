import { useEffect, useState } from 'react'
import { BackupCard } from './components/BackupCard'
import { BottomNav } from './components/BottomNav'
import { StorageNotice } from './components/StorageNotice'
import { SyncBadge } from './components/SyncBadge'
import { BrandTickMark } from './components/TickRing'
import { WatchFormModal } from './components/WatchFormModal'
import { useTimeSync } from './hooks/useTimeSync'
import { useWatches, type WatchInput } from './hooks/useWatches'
import type { AppTab, Watch } from './types'
import { MeasureView } from './views/MeasureView'
import { ReferenceClockView } from './views/ReferenceClockView'
import { WatchDetailView } from './views/WatchDetailView'
import { WatchesView } from './views/WatchesView'

export function App() {
  const { syncState, resync, getNowMs, ensureReliableTime } = useTimeSync()
  const {
    watches,
    selectedWatchId,
    analysesByWatchId,
    selectWatch,
    addWatch,
    updateWatch,
    deleteWatch,
    addMeasurement,
    updateMeasurement,
    deleteMeasurement,
    undoDeleteMeasurement,
    storageProblem,
    saveFailed,
    acceptStorageProblem,
    getExportText,
    importStore,
  } = useWatches()

  const [activeTab, setActiveTab] = useState<AppTab>('watches')
  const [detailWatchId, setDetailWatchId] = useState<string | null>(null)
  const [modalWatch, setModalWatch] = useState<Watch | null | undefined>(undefined)
  const [listNowMs, setListNowMs] = useState<number>(() => getNowMs())

  // Refresh "last checked X ago" labels every 30s on the watches dashboard
  useEffect(() => {
    if (activeTab !== 'watches' || detailWatchId) return
    const timer = window.setInterval(() => setListNowMs(getNowMs()), 30_000)
    return () => window.clearInterval(timer)
  }, [activeTab, detailWatchId, getNowMs])

  const detailWatch = detailWatchId ? watches.find((w) => w.id === detailWatchId) ?? null : null
  const detailAnalysis = detailWatch ? analysesByWatchId.get(detailWatch.id) ?? null : null

  const handleSaveWatch = (input: WatchInput) => {
    if (modalWatch) {
      updateWatch(modalWatch.id, input)
    } else {
      addWatch(input)
    }
    setModalWatch(undefined)
  }

  const handleSelectMeasure = (watchId: string) => {
    selectWatch(watchId)
    setDetailWatchId(null)
    setActiveTab('measure')
  }

  const handleOpenDetail = (watchId: string) => {
    selectWatch(watchId)
    setDetailWatchId(watchId)
    setActiveTab('watches')
  }

  const handleTabChange = (tab: AppTab) => {
    if (tab === 'watches') {
      setListNowMs(getNowMs())
    }
    setActiveTab(tab)
    setDetailWatchId(null)
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-brand">
          <div className="app-brand-mark" aria-hidden="true">
            <BrandTickMark size={18} />
          </div>
          <span className="app-brand-title">WatchMeter</span>
        </div>
        <SyncBadge syncState={syncState} onResync={() => void resync()} />
      </header>

      <main className="app-main">
        <StorageNotice
          problem={storageProblem}
          saveFailed={saveFailed}
          onAcceptProblem={acceptStorageProblem}
        />
        {activeTab === 'watches' && detailWatch && detailAnalysis ? (
          <WatchDetailView
            watch={detailWatch}
            analysis={detailAnalysis}
            onBack={() => {
              setListNowMs(getNowMs())
              setDetailWatchId(null)
            }}
            onMeasure={() => handleSelectMeasure(detailWatch.id)}
            onEditWatch={() => setModalWatch(detailWatch)}
            onDeleteWatch={() => {
              deleteWatch(detailWatch.id)
              setDetailWatchId(null)
            }}
            onUpdateMeasurement={updateMeasurement}
            onDeleteMeasurement={deleteMeasurement}
            onUndoDelete={undoDeleteMeasurement}
          />
        ) : activeTab === 'watches' ? (
          <>
            <WatchesView
              watches={watches}
              analysesByWatchId={analysesByWatchId}
              nowMs={listNowMs}
              onAddWatch={() => setModalWatch(null)}
              onSelectMeasure={handleSelectMeasure}
              onOpenDetail={handleOpenDetail}
            />
            <BackupCard
              hasData={watches.length > 0}
              getExportText={getExportText}
              onImport={importStore}
            />
          </>
        ) : activeTab === 'measure' ? (
          <MeasureView
            key={selectedWatchId ?? 'none'}
            watches={watches}
            selectedWatchId={selectedWatchId}
            analysesByWatchId={analysesByWatchId}
            syncState={syncState}
            getNowMs={getNowMs}
            ensureReliableTime={ensureReliableTime}
            onSelectWatch={selectWatch}
            onAddWatch={() => setModalWatch(null)}
            onCapture={addMeasurement}
            onUpdateMeasurement={updateMeasurement}
            onUndoMeasurement={deleteMeasurement}
            onOpenDetail={handleOpenDetail}
          />
        ) : (
          <ReferenceClockView
            syncState={syncState}
            getNowMs={getNowMs}
            onResync={() => void resync()}
          />
        )}
      </main>

      <BottomNav activeTab={activeTab} onChange={handleTabChange} />

      {modalWatch !== undefined && (
        <WatchFormModal
          initial={modalWatch}
          onSave={handleSaveWatch}
          onClose={() => setModalWatch(undefined)}
        />
      )}
    </div>
  )
}

export default App
