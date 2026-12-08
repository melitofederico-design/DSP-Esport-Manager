import { useEffect, useRef, useState } from "react";
import Avatar from "./Avatar";

// Barra in alto: titolo della pagina a sinistra, avatar del profilo a destra con un piccolo menu.
export default function Toolbar({ title, section, name, email, roleLabel, avatar, onMenu, onSettings, onSignOut }: {
  title: string;
  section?: string;            // gruppo del menu della pagina (es. "Race Control"): percorso "Gruppo › Pagina"
  name: string;
  email?: string | null;
  roleLabel: string;
  avatar?: string | null;
  onMenu: () => void;          // apre il menu laterale (solo su telefono)
  onSettings: () => void;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <header className="toolbar">
      <button className="toolbar-menu" onClick={onMenu} aria-label="Apri il menu">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
      </button>
      <nav className="toolbar-title" aria-label="Percorso">
        {section && <><span className="toolbar-section">{section}</span><span className="toolbar-sep" aria-hidden="true">›</span></>}
        <strong aria-current="page">{title}</strong>
      </nav>
      <div className="profile" ref={ref}>
        <button className="avatar-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} title={name}>
          <Avatar avatar={avatar} name={name || email || ""} size={38} />
          <span className="avatar-name">{name}</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </button>
        {open && (
          <div className="profile-menu" role="menu">
            <div className="profile-head">
              <Avatar avatar={avatar} name={name || email || ""} size={48} />
              <div>
                <strong>{name}</strong>
                {email && <small className="muted">{email}</small>}
                <span className="role-chip">{roleLabel}</span>
              </div>
            </div>
            <button role="menuitem" onClick={() => { setOpen(false); onSettings(); }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15a3 3 0 100-6 3 3 0 000 6z" /><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" /></svg>
              Profilo e impostazioni
            </button>
            <button role="menuitem" className="danger" onClick={() => { setOpen(false); onSignOut(); }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" /></svg>
              Esci
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
