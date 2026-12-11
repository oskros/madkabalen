import { Component, type ReactNode } from 'react'

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="app center" role="alert">
        <p>Noget gik galt.</p>
        <button className="btn primary" onClick={() => location.reload()}>Genindlæs</button>
      </main>
    )
  }
}
