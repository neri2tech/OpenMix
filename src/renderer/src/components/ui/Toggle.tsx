export interface ToggleProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label?: string
  size?: 'sm' | 'md'
  disabled?: boolean
  className?: string
}

export function Toggle({
  checked,
  onChange,
  label,
  size = 'sm',
  disabled = false,
  className = ''
}: ToggleProps) {
  return (
    <label className={`uui-toggle-label ${disabled ? 'uui-toggle--disabled' : ''} ${className}`}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={`uui-toggle uui-toggle--${size} ${checked ? 'uui-toggle--checked' : ''}`}
      >
        <span className="uui-toggle__thumb" />
      </button>
      {label && <span className="uui-toggle__text">{label}</span>}
    </label>
  )
}
