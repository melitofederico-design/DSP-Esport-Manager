import { useEffect, useId, useRef, type ReactNode } from "react";

// Finestra modale unica dell'app: ogni creazione o modifica passa da qui.
// Intestazione (sopratitolo + titolo + chiudi), corpo che scorre, piè con i pulsanti sempre visibili.
// Si chiude con Esc, con la X o cliccando fuori (non mentre sta salvando).
export default function Modal({ title, kicker, kickerTone, onClose, children, footer, size, busy }: {
  title: ReactNode;
  kicker?: string;                       // es. "Nuovo", "Modifica", "Elimina"
  kickerTone?: "danger";
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: "narrow" | "wide";
  busy?: boolean;
}) {
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  // all'apertura il focus va nella finestra; alla chiusura torna dove era (tastiera e lettori di schermo)
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const first = box.current?.querySelector<HTMLElement>(".modal-body input:not([disabled]), .modal-body select:not([disabled]), .modal-body textarea:not([disabled])");
    (first ?? box.current)?.focus({ preventScroll: true });
    return () => { before?.focus?.({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
      // Tab resta dentro la finestra
      if (e.key === "Tab" && box.current) {
        const f = [...box.current.querySelectorAll<HTMLElement>("button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])")];
        if (!f.length) return;
        const a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose, busy]);
  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className={`card modal modal-x${size ? ` ${size}` : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={box} tabIndex={-1}>
        <header className="modal-head">
          <div>
            {kicker && <span className={`modal-kicker${kickerTone ? ` ${kickerTone}` : ""}`}>{kicker}</span>}
            <h3 id={titleId}>{title}</h3>
          </div>
          <button className="modal-close" aria-label="Chiudi" disabled={busy} onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

// Conferma (al posto della finestrella del browser)
export function ConfirmModal({ title, text, confirmLabel = "Elimina", danger = true, busy, onConfirm, onClose }: {
  title: string; text?: ReactNode; confirmLabel?: string; danger?: boolean; busy?: boolean; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Modal title={title} kicker={danger ? "Attenzione" : "Conferma"} kickerTone={danger ? "danger" : undefined} size="narrow" busy={busy} onClose={onClose}
      footer={<>
        <button className="btn" disabled={busy} onClick={onClose}>Annulla</button>
        <button className={`btn primary${danger ? " danger-fill" : ""}`} disabled={busy} onClick={onConfirm}>{confirmLabel}</button>
      </>}>
      {text && <p className="muted" style={{ margin: 0 }}>{text}</p>}
    </Modal>
  );
}
