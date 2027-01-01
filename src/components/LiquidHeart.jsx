// Liquid heart: an outline heart that fills from the bottom with a little
// wobble when `animate` is set (a parent's cheer). Still with reduced motion.
export default function LiquidHeart({ filled = false, animate = false, className = 'w-3.5 h-3.5' }) {
  const d = 'M12 21s-7.5-4.6-9.6-9.2C.9 8.3 3 4.5 6.7 4.5c2.1 0 3.6 1.2 5.3 3.1 1.7-1.9 3.2-3.1 5.3-3.1 3.7 0 5.8 3.8 4.3 7.3C19.5 16.4 12 21 12 21z'
  return (
    <svg viewBox="0 0 24 24" className={`liquid-heart ${animate ? 'is-filling' : ''} ${className}`} aria-hidden="true">
      <defs>
        <clipPath id="liquid-heart-clip"><path d={d} /></clipPath>
      </defs>
      {filled && (
        <g clipPath="url(#liquid-heart-clip)">
          <rect className="liquid-heart-fill" x="-2" y="0" width="28" height="24" fill="#ef4444" />
        </g>
      )}
      <path d={d} fill="none" stroke={filled ? '#ef4444' : 'currentColor'} strokeWidth="2" strokeLinejoin="round" />
    </svg>
  )
}
