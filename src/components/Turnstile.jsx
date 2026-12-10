import { useEffect, useEffectEvent, useRef } from 'react'

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY

export default function Turnstile({ onVerify, onExpire, resetKey }) {
  const containerRef = useRef(null)
  const verify = useEffectEvent((token) => onVerify(token))
  const expire = useEffectEvent(() => {
    onExpire?.()
    onVerify(null)
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let interval
    let widget

    function render() {
      const turnstile = window.turnstile
      if (!turnstile) return

      clearInterval(interval)
      const id = turnstile.render(container, {
        sitekey: SITE_KEY,
        callback: (token) => verify(token),
        'expired-callback': () => expire(),
        'error-callback': () => verify(null),
      })
      widget = { turnstile, id }
    }

    if (window.turnstile) {
      render()
    } else {
      interval = setInterval(render, 50)
    }

    return () => {
      clearInterval(interval)
      if (widget?.id != null) {
        try {
          widget.turnstile.remove(widget.id)
        } catch {
          // Remove any remaining markup if Turnstile has already discarded the widget.
          container.replaceChildren()
        }
      }
    }
  }, [resetKey])

  return <div ref={containerRef} style={{ margin: '16px 0' }} />
}
