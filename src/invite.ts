const JOIN_KEY = 'madplan-join'

/** New invite links carry the code in the hash, which the browser never sends to a server; older links carry it in the query. */
export function joinCodeIn(search: string, hash: string): string | null {
  const inHash = new URLSearchParams(hash.replace(/^#/, '')).get('join')
  return inHash || new URLSearchParams(search).get('join')
}

export function inviteLink(base: string, code: string): string {
  return `${base}#join=${encodeURIComponent(code)}`
}

/** Keeps the code for this tab and takes it out of the address, so the Google sign-in round trip does not carry it along. */
export function takeJoinCode() {
  const code = joinCodeIn(location.search, location.hash)
  if (!code) return
  try {
    sessionStorage.setItem(JOIN_KEY, code)
  } catch {
    return
  }
  const params = new URLSearchParams(location.search)
  params.delete('join')
  const query = params.toString()
  const hash = new URLSearchParams(location.hash.replace(/^#/, '')).has('join') ? '' : location.hash
  history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${hash}`)
}

export function pendingJoinCode(): string | null {
  try {
    return sessionStorage.getItem(JOIN_KEY) ?? joinCodeIn(location.search, location.hash)
  } catch {
    return joinCodeIn(location.search, location.hash)
  }
}

export function clearJoinCode() {
  try {
    sessionStorage.removeItem(JOIN_KEY)
  } catch {
    return
  }
}
