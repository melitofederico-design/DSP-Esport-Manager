import { useState, type CSSProperties, type ReactNode } from "react";

// Sui telefoni il contenuto resta chiuso dietro un pulsante (es. "Come funziona", "Filtri"):
// così le istruzioni lunghe non spingono in basso la pagina. Sui computer è sempre aperto.
export default function PhoneFold({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`phone-fold${open ? " open" : ""}${className ? ` ${className}` : ""}`}>
      <button type="button" className="phone-fold-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{label}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      <div className="phone-fold-body">{children}</div>
    </div>
  );
}

// Istruzioni di una pagina: paragrafo normale su computer, "Come funziona" richiudibile su telefono.
export function HowTo({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <PhoneFold label="Come funziona" className="howto"><p className="small-note" style={style}>{children}</p></PhoneFold>;
}
