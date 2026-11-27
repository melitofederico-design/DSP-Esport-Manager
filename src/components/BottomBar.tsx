import NavIcon from "./NavIcon";

// Barra di navigazione in basso per i telefoni: le voci più usate + "Altro" che apre il menu completo.
export default function BottomBar({ page, setPage, visible, onMore }: { page: string; setPage: (p: string) => void; visible: string[]; onMore: () => void }) {
  const items: { key: string; label: string }[] = [{ key: "dashboard", label: "Home" }];
  if (visible.includes("calendar")) items.push({ key: "calendar", label: "Calendario" });
  if (visible.includes("standings")) items.push({ key: "standings", label: "Classifiche" });
  return (
    <nav className="bottom-bar" aria-label="Navigazione principale">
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
