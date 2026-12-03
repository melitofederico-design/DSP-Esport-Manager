import { Component, type ErrorInfo, type ReactNode } from "react";

// Se una pagina va in errore si ferma solo quella pagina, non tutta l'app.
// Va messo con key={pagina}: cambiando pagina il riquadro d'errore sparisce da solo.
type Props = { children: ReactNode; onHome?: () => void };
type State = { error: Error | null };

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Errore nella pagina:", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="card page-error" role="alert">
        <h3>Questa pagina ha avuto un problema</h3>
        <p className="muted">Il resto dell'app funziona: puoi riprovare o andare in un'altra pagina dal menu.</p>
        <p className="small-note">Dettaglio: {error.message || String(error)}</p>
        <div className="row">
          <button className="btn primary" onClick={() => this.setState({ error: null })}>Riprova</button>
          {this.props.onHome && <button className="btn" onClick={() => { this.setState({ error: null }); this.props.onHome?.(); }}>Vai alla Home</button>}
          <button className="btn" onClick={() => window.location.reload()}>Ricarica l'app</button>
        </div>
      </div>
    );
  }
}

// Mentre si scarica una pagina (la prima volta che si apre)
export function PageLoading() {
  return <div className="page-loading muted" role="status">Caricamento…</div>;
}
