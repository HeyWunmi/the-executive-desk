// Only internal workspace destinations are accepted, never arbitrary URLs.
export function safeDestination(value: string | null | undefined) {
  if (!value || /[\\\s]/.test(value)) return '/workspace'
  try {
    const url = new URL(value, 'https://local.invalid')
    if (
      url.origin !== 'https://local.invalid' ||
      !(url.pathname === '/workspace' || url.pathname.startsWith('/workspace/'))
    )
      return '/workspace'
    return url.pathname + url.search + url.hash
  } catch {
    return '/workspace'
  }
}
