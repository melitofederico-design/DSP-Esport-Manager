import { useEffect, useState } from "react";
import NavIcon from "./NavIcon";

export type NavItem = { key: string; label: string; icon?: string };
export type NavGroup = { key: string; label: string; icon: string; items: NavItem[] };

const STORE = "dsp.nav.open";
function load(): string[] | null {
  try { const v = JSON.parse(window.localStorage.getItem(STORE) ?? "null"); return Array.isArray(v) ? v : null; } catch { return null; }
}

// Menu laterale a voci espandibili (apertura animata). Si vedono solo i gruppi con almeno una voce permessa;
// un solo gruppo aperto alla volta; il gruppo della pagina aperta si apre da solo. Ricordato su questo dispositivo.
export default function NavGroups({ top, groups, page, setPage }: {
  top: NavItem[];                 // voci sempre visibili, fuori dai gruppi (es. Dashboard)
  groups: NavGroup[];
  page: string;
  setPage: (p: string) => void;
}) {
  const shown = groups.filter((g) => g.items.length > 0);
  const [open, setOpen] = useState<string[]>(() => (load() ?? shown.slice(0, 1).map((g) => g.key)).slice(0, 1));
  useEffect(() => { try { window.localStorage.setItem(STORE, JSON.stringify(open)); } catch { /* solo comodità */ } }, [open]);
  const active = shown.find((g) => g.items.some((i) => i.key === page))?.key;
  useEffect(() => { if (active) setOpen([active]); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  // un solo gruppo aperto alla volta: aprirne uno chiude quello aperto prima
  const toggle = (k: string) => setOpen((o) => (o.includes(k) ? [] : [k]));
  const item = (i: NavItem, inGroup: boolean, hidden = false) => (
    <button key={i.key} className={`nav-item${page === i.key ? " active" : ""}${inGroup ? " sub" : ""}`} aria-current={page === i.key ? "page" : undefined}
      tabIndex={hidden ? -1 : undefined} onClick={() => setPage(i.key)}>
      {inGroup ? <span className="nav-dot" aria-hidden="true" /> : <NavIcon k={i.icon ?? i.key} />}
      <span className="nav-label">{i.label}</span>
    </button>
  );
  return (
    <nav className="nav-groups">
      {top.map((i) => item(i, false))}
      {shown.map((g) => {
        const isOpen = open.includes(g.key);
        return (
          <div key={g.key} className={`nav-group${isOpen ? " open" : ""}${active === g.key ? " has-active" : ""}`}>
            <button className="nav-item nav-group-head" aria-expanded={isOpen} onClick={() => toggle(g.key)}>
              <NavIcon k={g.icon} />
              <span className="nav-label">{g.label}</span>
              <svg className="nav-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </button>
            <div className="nav-group-body" aria-hidden={!isOpen}>
              <div className="nav-group-items">{g.items.map((i) => item(i, true, !isOpen))}</div>
            </div>
          </div>
        );
      })}
    </nav>
  );
}
