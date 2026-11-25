// Barra in alto per i telefoni (Android): apre e chiude il menu laterale. Sui computer è nascosta (vedi styles.css).
export default function MobileBar({ title, onMenu }: { title: string; onMenu: () => void }) {
  return (
    <header className="mobile-bar">
      <button className="btn small" onClick={onMenu} aria-label="Apri il menu">☰ Menu</button>
      <strong className="mobile-title">{title}</strong>
    </header>
  );
}
