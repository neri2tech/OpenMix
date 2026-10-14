import { forwardRef, type ButtonHTMLAttributes, type ReactNode, type ComponentType } from 'react'

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'ghost' | 'destructive' | 'success' | 'warning'
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  iconLeading?: ReactNode | ComponentType<{ size?: number; className?: string }>
  iconTrailing?: ReactNode | ComponentType<{ size?: number; className?: string }>
  isLoading?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    children,
    variant = 'secondary',
    size = 'sm',
    iconLeading: IconLeading,
    iconTrailing: IconTrailing,
    isLoading = false,
    className = '',
    disabled,
    ...props
  },
  ref
) {
  const iconSize = size === 'xs' ? 12 : size === 'sm' ? 14 : size === 'md' ? 16 : 18

  const renderIcon = (icon: React.ReactNode | React.ComponentType<{ size?: number; className?: string }>) => {
    if (!icon) return null
    if (typeof icon === 'function') {
      const IconComponent = icon as React.ComponentType<{ size?: number; className?: string }>
      return <IconComponent size={iconSize} className="uui-btn__icon" />
    }
    return <span className="uui-btn__icon">{icon}</span>
  }

  return (
    <button
      ref={ref}
      disabled={disabled || isLoading}
      className={`uui-btn uui-btn--${variant} uui-btn--${size} ${isLoading ? 'uui-btn--loading' : ''} ${className}`}
      {...props}
    >
      {isLoading ? (
        <span className="uui-btn__spinner" />
      ) : (
        IconLeading && renderIcon(IconLeading)
      )}
      {children && <span className="uui-btn__label">{children}</span>}
      {!isLoading && IconTrailing && renderIcon(IconTrailing)}
    </button>
  )
})

Button.displayName = 'Button'
