type Visibility = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>

/** A new version takes over while the app is out of sight, so a deploy never wipes what someone is in the middle of. */
export function reloadWhenHidden(doc: Visibility, reload: () => void) {
  if (doc.visibilityState === 'hidden') return reload()
  const onChange = () => {
    if (doc.visibilityState !== 'hidden') return
    doc.removeEventListener('visibilitychange', onChange)
    reload()
  }
  doc.addEventListener('visibilitychange', onChange)
}
