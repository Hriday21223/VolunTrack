import { useEffect, useRef, useState } from 'react'

// Six boxes for a 6-digit sign-in code (#1541). When the screen opens, the
// password's dots swell into the boxes; a wrong code shakes them; an accepted
// one rolls them into a check mark. One real input sits on top (invisible),
// so typing, paste, one-time-code autofill and screen readers work as before.
// The motion is CSS (`.code-boxes` in index.css) and stops for reduced motion.

const LENGTH = 6

export default function CodeBoxes({ id, value, onChange, error = '', done = false, autoFocus = false, autoComplete = 'one-time-code' }) {
  const input = useRef(null)
  const row = useRef(null)
  const [focused, setFocused] = useState(false)
  const onChangeRef = useRef(onChange)
  useEffect(() => { onChangeRef.current = onChange })

  // Shake on each new error (restart the animation even for the same text).
  useEffect(() => {
    const el = row.current
    if (!error || !el) return
    el.classList.remove('is-shaking')
    void el.offsetWidth
    el.classList.add('is-shaking')
    // Then empty the boxes for a fresh try.
    const t = setTimeout(() => { onChangeRef.current(''); input.current?.focus() }, 450)
    return () => clearTimeout(t)
  }, [error])

  return (
    <div className={`code-boxes relative ${done ? 'is-done' : ''}`}>
      <input
        ref={input}
        id={id}
        type="text"
        required
        autoComplete={autoComplete}
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={LENGTH}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, LENGTH))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoFocus={autoFocus}
        readOnly={done}
        className="absolute inset-0 w-full h-full opacity-0 cursor-text"
        style={{ caretColor: 'transparent' }}
      />
      <div ref={row} className="code-row flex justify-center gap-2" aria-hidden="true" onAnimationEnd={(e) => e.animationName === 'code-shake' && e.currentTarget.classList.remove('is-shaking')}>
        {Array.from({ length: LENGTH }, (_, i) => (
          <div
            key={i}
            className={`code-box ${value[i] ? 'is-filled' : ''} ${focused && !done && (i === value.length || (i === LENGTH - 1 && value.length === LENGTH)) ? 'is-active' : ''}`}
            style={{ '--i': i }}
          >
            {value[i] || ''}
          </div>
        ))}
      </div>
      {done && (
        <div className="code-check" aria-hidden="true">
          <svg viewBox="0 0 52 52" className="w-14 h-14">
            <circle cx="26" cy="26" r="24" />
            <path d="M15 27 l7 7 l15 -16" />
          </svg>
        </div>
      )}
    </div>
  )
}
