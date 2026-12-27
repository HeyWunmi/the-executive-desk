// Keep the standalone simulation outside the authenticated application tree.
if (/^\/prototype\/inbox\/?$/.test(location.pathname)) {
  void import('./prototype/entry')
} else {
  void import('./application')
}
