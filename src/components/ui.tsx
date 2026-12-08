import { useEffect, useState, type ReactNode } from "react";

// Componenti condivisi del design system (vedi tokens.css e la sezione "DESIGN SYSTEM" di styles.css).
// Ogni stato ha colore + testo/simbolo: mai informazioni affidate solo al colore.

export type Tone = "neutral" | "brand" | "success" | "info" | "warning" | "danger";

/** Etichetta breve di stato ("Ufficiale", "In valutazione"…). */
export function Badge({ tone = "neutral", dot, children, title }: { tone?: Tone; dot?: boolean; children: ReactNode; title?: string }) {
  return <span className={`badge${tone === "neutral" ? "" : ` ${tone}`}`} title={title}>{dot && <span className="dot" aria-hidden="true" />}{children}</span>;
}

/** Pallino di stato da affiancare a un testo. */
export function StatusDot({ tone = "neutral", label }: { tone?: Tone; label?: string }) {
  return <span className={`status-dot ${tone}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}

/** Messaggio in pagina: errore, conferma, attenzione o informazione. */
export function Alert({ tone = "info", children, role }: { tone?: "success" | "info" | "warning" | "danger"; children: ReactNode; role?: "alert" | "status" }) {
  const cls = tone === "danger" ? "alert" : tone === "success" ? "ok" : tone === "warning" ? "warn" : "info-msg";
  return <div className={cls} role={role ?? (tone === "danger" ? "alert" : "status")}>{children}</div>;
}

/** Elenco o pagina senza contenuti: spiega cosa manca e, se serve, cosa fare. */
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

/** Rotellina di attesa (con testo per i lettori di schermo). */
export function Spinner({ label = "Caricamento…" }: { label?: string }) {
  return <span className="spinner" role="status" aria-label={label} />;
}

/** Segnaposto mentre i dati arrivano. */
export function Skeleton({ lines = 3, title }: { lines?: number; title?: boolean }) {
  return (
    <div aria-hidden="true">
      {title && <span className="skeleton title" />}
      {Array.from({ length: lines }, (_, i) => <span key={i} className="skeleton line" style={{ width: `${92 - (i % 3) * 14}%` }} />)}
    </div>
  );
}

// ---- Notifiche temporanee (toast): toast("Salvato", "success") da qualunque punto dell'app ----
type ToastItem = { id: number; text: string; tone: Tone };
let push: ((t: ToastItem) => void) | null = null;
let seq = 0;
export function toast(text: string, tone: Tone = "success") {
  push?.({ id: ++seq, text, tone });
}

/** Da montare una volta sola (in App): mostra le notifiche in basso a destra (sopra la barra su telefono). */
export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    push = (t) => {
      setItems((cur) => [...cur.slice(-3), t]);
      window.setTimeout(() => setItems((cur) => cur.filter((x) => x.id !== t.id)), t.tone === "danger" ? 8000 : 4500);
    };
    return () => { push = null; };
  }, []);
  return (
    <div className="toast-host" aria-live="polite" aria-atomic="false">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`} role={t.tone === "danger" ? "alert" : "status"}>
          <span className="toast-text">{t.text}</span>
          <button className="toast-close" aria-label="Chiudi" onClick={() => setItems((cur) => cur.filter((x) => x.id !== t.id))}>×</button>
        </div>
      ))}
    </div>
  );
}
