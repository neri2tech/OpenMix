import { forwardRef, type InputHTMLAttributes, type ReactNode, type ComponentType } from 'react'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  iconLeading?: ReactNode | ComponentType<{ size?: number; className?: string }>
  iconTrailing?: ReactNode | ComponentType<{ size?: number; className?: string }>
  error?: string
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { iconLeading: IconLeading, iconTrailing: IconTrailing, error, className = '', ...props },
  ref
) {
  const renderIcon = (icon: ReactNode | ComponentType<{ size?: number; className?: string }>) => {
    if (!icon) return null
    if (typeof icon === 'function') {
      const IconComponent = icon as React.ComponentType<{ size?: number; className?: string }>
      return <IconComponent size={14} className="uui-input__icon" />
    }
    return <span className="uui-input__icon">{icon}</span>
  }

  return (
    <div className={`uui-input-wrapper ${error ? 'uui-input-wrapper--error' : ''} ${className}`}>
      {IconLeading && renderIcon(IconLeading)}
      <input ref={ref} className="uui-input" {...props} />
      {IconTrailing && renderIcon(IconTrailing)}
    </div>
  )
})

Input.displayName = 'Input'
