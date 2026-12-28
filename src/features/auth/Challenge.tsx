import { useEffect, useRef, useState } from 'react'
import { beta } from '../../lib/beta'
type Widget = {
  render: (el: HTMLElement, options: { sitekey: string }) => string
  remove: (id: string) => void
}
export function Challenge() {
  const ref = useRef<HTMLDivElement>(null)
  const [failed, fail] = useState(false)
  useEffect(() => {
    if (!beta) return
    const el = ref.current!
    let id: string | undefined
    const widget = () => (window as Window & { turnstile?: Widget }).turnstile
    const run = () => {
      try {
        id = widget()!.render(el, {
          sitekey: import.meta.env.VITE_TURNSTILE_SITE_KEY,
        })
      } catch {
        fail(true)
      }
    }
    const error = () => fail(true)
    const script =
      document.querySelector<HTMLScriptElement>('#beta-challenge') ??
      document.createElement('script')
    if (widget()) run()
    else {
      script.addEventListener('load', run)
      script.addEventListener('error', error)
      if (!script.id) {
        script.id = 'beta-challenge'
        script.src =
          'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
        document.head.append(script)
      }
    }
    return () => {
      script.removeEventListener('load', run)
      script.removeEventListener('error', error)
      if (id) widget()?.remove(id)
    }
  }, [])
  return beta ? (
    <div ref={ref}>
      {failed && (
        <p role="alert">Security check unavailable. Refresh to retry.</p>
      )}
    </div>
  ) : null
}
export function token(form: FormData) {
  const value = String(form.get('cf-turnstile-response') || '')
  if (beta && !value) throw Error('Complete the security check and try again.')
  return beta ? { captchaToken: value } : {}
}
