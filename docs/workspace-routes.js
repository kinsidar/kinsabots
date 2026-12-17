// Shared shell route contracts. Routes describe records; they never execute work.
export function validRoute(value) {
  if (typeof value !== 'string' || value.length > 1800 || /[\x00-\x1f\\]/.test(value)) return false
  if (/^brief\/[A-Za-z0-9_-]{1,60}\?(?:decision|goal)=[a-f0-9]{24}$/.test(value)) return true
  if (/^skills(?:\?tab=(?:skills|goals|routines))?$/.test(value)) return true
  const [path, query = '', extra] = value.split('?')
  if (extra !== undefined) return false
  const params = new URLSearchParams(query)
  for (const [key, entry] of params) {
    if (!['q', 'source', 'page', 'raw', 'project', 'status', 'kind'].includes(key) || entry.length > 500) return false
    if (key === 'page' && !/^\d{1,5}$/.test(entry)) return false
    if (key === 'raw' && !['0', '1'].includes(entry)) return false
  }
  if (path.startsWith('memory-source/')) {
    try {
      const id = decodeURIComponent(path.slice(14))
      return id.length <= 500 && !/[\x00-\x1f\\]/.test(id) && /^(?:memory:[A-Za-z0-9_-]{1,64}|vault:(?:People|Projects|Areas|References|Ideas|Meetings)\/.+\.[mM][dD])$/.test(id) && !/(?:^|\/)\.\.(?:\/|$)/.test(id)
    } catch { return false }
  }
  if (/^topic\/(music|code|health|work|culture|finance)(\/[a-f0-9]{32})?$/.test(path)) return !query
  if (/^list(?:\/[A-Za-z0-9_-]{1,64})?$/.test(path)) return !query
  if (!/^(project|memory|search|history|agents|tasks|t3|hub|reviews|(?:task|review|daily)\/[a-f0-9]{24}|sources\/tax|source\/[A-Za-z0-9._:%-]{1,500}|chat\/[A-Za-z0-9._:%-]+|thread\/[A-Za-z0-9._:%-]+|brief\/[A-Za-z0-9_-]+)$/.test(path)) return false
  try { const key = path.split('/')[1]; return key === undefined || /^[A-Za-z0-9._:-]+$/.test(decodeURIComponent(key)) } catch { return false }
}

export function routeInfo(route) {
  const path = String(route).split('?')[0]
  if (path === 'skills') return {section:'library', title:'Skills & routines'}
  if (path === 'list' || path.startsWith('list/')) return {section:'library',title:path === 'list' ? 'Shopping lists' : 'Shopping trip'}
  if(path === 'search') return { section: 'library', title: 'Search workspace' }
  if (path === 'tasks' || path.startsWith('task/')) return { section: 'tasks', title: path === 'tasks' ? 'Tasks' : 'Task details' }
  if (path === 'project' || path.startsWith('brief/')) return { section: 'projects', title: path === 'project' ? 'Projects' : 'Project' }
  if (/^(memory|reviews|review\/|daily\/|source\/|sources\/tax)/.test(path)) return { section: 'memory', title: ({ memory: 'Knowledge', reviews: 'Knowledge reviews', 'sources/tax': 'Tax documents' })[path] || 'Source details' }
  return { section: 'library', title: ({ agents: 'Agents', hub: 'Connections', history: 'Conversations', t3: 'T3 Code' })[path] || 'Conversation' }
}

export function projectReference(value) {
  if (value === null) return null
  return value && typeof value.id === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(value.id) && typeof value.name === 'string' && value.name.trim() && value.name.length <= 80 ? { id: value.id, name: value.name } : undefined
}
