import type { HTMLAttributes, ReactNode, ComponentType } from 'react'

export type BadgeVariant = 'brand' | 'success' | 'warning' | 'error' | 'gray' | 'modern'
export type BadgeSize = 'sm' | 'md' | 'lg'

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant
  size?: BadgeSize
  dot?: boolean
  pulse?: boolean
  iconLeading?: ReactNode | ComponentType<{ size?: number; className?: string }>
}

export function Badge({
  children,
  variant = 'gray',
  size = 'sm',
  dot = false,
  pulse = false,
  iconLeading: IconLeading,
  className = '',
  ...props
}: BadgeProps) {
  const iconSize = size === 'sm' ? 10 : 12

  const renderIcon = () => {
    if (!IconLeading) return null
    if (typeof IconLeading === 'function') {
      const IconComponent = IconLeading as React.ComponentType<{ size?: number; className?: string }>
      return <IconComponent size={iconSize} className="uui-badge__icon" />
    }
    return <span className="uui-badge__icon">{IconLeading}</span>
  }

  return (
    <span className={`uui-badge uui-badge--${variant} uui-badge--${size} ${className}`} {...props}>
      {dot && <span className={`uui-badge__dot ${pulse ? 'uui-badge__dot--pulse' : ''}`} />}
      {renderIcon()}
      <span className="uui-badge__label">{children}</span>
    </span>
  )
}
