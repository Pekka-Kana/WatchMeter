import { Clock, Watch } from 'lucide-react'
import type { ComponentType } from 'react'
import type { AppTab } from '../types'
import { MeasureTickIcon } from './TickRing'

interface BottomNavProps {
  activeTab: AppTab
  onChange: (tab: AppTab) => void
}

type NavIcon = ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean | 'true' | 'false' }>

const ITEMS: Array<{ id: AppTab; label: string; Icon: NavIcon }> = [
  { id: 'watches', label: 'Watches', Icon: Watch },
  { id: 'measure', label: 'Measure', Icon: MeasureTickIcon },
  { id: 'clock', label: 'Clock', Icon: Clock },
]

export function BottomNav({ activeTab, onChange }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      {ITEMS.map(({ id, label, Icon }) => {
        const isActive = activeTab === id
        return (
          <button
            key={id}
            id={`nav-tab-${id}`}
            type="button"
            className={`nav-item ${isActive ? 'active' : ''}`}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onChange(id)}
          >
            <Icon size={20} strokeWidth={isActive ? 2.2 : 1.8} aria-hidden="true" />
            <span>{label}</span>
          </button>
        )
      })}
    </nav>
  )
}
