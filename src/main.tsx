function unavailable() {
  const alert = document.createElement('p')
  alert.role = 'alert'
  alert.textContent =
    'The workspace could not load. Check your connection and refresh this page.'
  document.getElementById('root')?.replaceChildren(alert)
}
if (/^\/workspace\/northstar\/?$/.test(location.pathname)) {
  void import('./prototype/connected').catch(unavailable)
} else
  // Keep the standalone simulation outside the authenticated application tree.
  if (
    import.meta.env.VITE_NORTHSTAR !== 'candidate' &&
    /^\/prototype\/inbox\/?$/.test(location.pathname)
  ) {
    void import('./prototype/entry')
  } else {
    void import('./application').catch(unavailable)
  }
