import { useEffect, useRef, useState } from 'react'
import { cn } from '@/utils/cn.js'
import { tr } from '@/lib/i18n.js'

/**
 * Hold to confirm (#1396): for something hard to undo. Press and hold for
 * `ms` while the button fills; letting go early cancels. Enter or Space held
 * on the keyboard works the same way.
 */
export default function HoldButton({ onConfirm, ms = 1000, className, children, disabled, ...rest }) {
  const [holding, setHolding] = useState(false)
  const timer = useRef(null)
  const stop = () => { clearTimeout(timer.current); timer.current = null; setHolding(false) }
  const begin = () => {
    if (disabled || timer.current) return
    setHolding(true)
    timer.current = setTimeout(() => { timer.current = null; setHolding(false); onConfirm?.() }, ms)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled}
      className={cn('hold-button relative overflow-hidden', holding && 'is-holding', className)}
      style={{ '--hold-ms': `${ms}ms` }}
      onPointerDown={begin}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); begin() } }}
      onKeyUp={(e) => { if (e.key === 'Enter' || e.key === ' ') stop() }}
      onClick={(e) => e.preventDefault()}
      aria-description={tr('Press and hold to confirm')}
    >
      <span className="hold-fill" aria-hidden="true" />
      <span className="relative inline-flex items-center gap-2">{holding ? tr('Keep holding…') : children}</span>
    </button>
  )
}
