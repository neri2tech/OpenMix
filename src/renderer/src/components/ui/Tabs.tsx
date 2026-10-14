import type { ReactNode, ComponentType } from 'react'

export interface TabItem<T extends string = string> {
  id: T
  label: string
  icon?: ReactNode | ComponentType<{ size?: number; className?: string }>
  badge?: string | number
}

export interface TabsProps<T extends string = string> {
  tabs: TabItem<T>[]
  activeTab: T
  onChange: (tabId: T) => void
  variant?: 'underline' | 'pills'
  className?: string
}

export function Tabs<T extends string = string>({
  tabs,
  activeTab,
  onChange,
  variant = 'underline',
  className = ''
}: TabsProps<T>) {
  return (
    <div className={`uui-tabs uui-tabs--${variant} ${className}`} role="tablist">
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab
        const IconComponent = typeof tab.icon === 'function' ? tab.icon : null
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            className={`uui-tabs__tab ${isActive ? 'uui-tabs__tab--active' : ''}`}
            onClick={() => onChange(tab.id)}
            type="button"
          >
            {IconComponent && <IconComponent size={14} className="uui-tabs__icon" />}
            {tab.icon && !IconComponent && (
              <span className="uui-tabs__icon">{tab.icon as ReactNode}</span>
            )}
            <span className="uui-tabs__label">{tab.label}</span>
            {tab.badge !== undefined && (
              <span className={`uui-tabs__badge ${isActive ? 'uui-tabs__badge--active' : ''}`}>
                {tab.badge}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
