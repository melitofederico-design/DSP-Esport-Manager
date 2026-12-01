import { useEffect, useState } from "react";
import NavIcon from "./NavIcon";

// Sui telefoni la barra si nasconde quando si scorre verso il basso (più spazio per tabelle e classifiche)
// e ricompare appena si scorre verso l'alto o si torna in cima. Conta solo lo scorrimento della pagina,
// non quello di finestre, chat o tabelle larghe.
const STEP = 8;       // pixel minimi di movimento, per ignorare i tremolii del dito
const TOP = 60;       // vicino alla cima la barra resta sempre visibile
export function useHideOnScroll(resetKey?: unknown): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => setHidden(false), [resetKey]);   // nuova pagina: la barra torna visibile
  useEffect(() => {
    const last = new WeakMap<object, number>();
    const onScroll = (e: Event) => {
      const t = e.target;
      const el = t === document || t === document.documentElement || t === document.body ? null
        : t instanceof HTMLElement && t.classList.contains("content") ? t : undefined;
      if (el === undefined) return;
      const key: object = el ?? document;
      const y = el ? el.scrollTop : window.scrollY;
      const prev = last.get(key) ?? 0;
      if (y <= TOP) setHidden(false);
      else if (y > prev + STEP) setHidden(true);
      else if (y < prev - STEP) setHidden(false);
      else return;   // movimento troppo piccolo: si tiene il riferimento precedente
      last.set(key, y);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, []);
  return hidden;
}

// Barra di navigazione in basso per i telefoni: le voci più usate + "Altro" che apre il menu completo.
export default function BottomBar({ page, setPage, visible, onMore }: { page: string; setPage: (p: string) => void; visible: string[]; onMore: () => void }) {
  const items: { key: string; label: string }[] = [{ key: "dashboard", label: "Home" }];
  if (visible.includes("calendar")) items.push({ key: "calendar", label: "Calendario" });
  if (visible.includes("standings")) items.push({ key: "standings", label: "Classifiche" });
  const hidden = useHideOnScroll(page);
  return (
    <nav className={`bottom-bar${hidden ? " hidden" : ""}`} aria-label="Navigazione principale">
      {items.map((i) => (
        <button key={i.key} className={page === i.key ? "on" : ""} aria-current={page === i.key ? "page" : undefined} onClick={() => setPage(i.key)}>
          <NavIcon k={i.key} /><span>{i.label}</span>
        </button>
      ))}
      <button onClick={onMore}>
        <svg className="nav-ico" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg><span>Altro</span>
      </button>
    </nav>
  );
}
