// Served only by the local launcher. No other servers are API targets.
window.workspaceRequest = (path, options) => {
  if (!/^\/api\/[a-z-]+$/.test(path)) throw Error('Unknown API')
  return fetch(path, {...options, mode:'same-origin', redirect:'error'})
}
