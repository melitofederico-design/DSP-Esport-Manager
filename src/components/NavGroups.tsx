import { useEffect, useState } from "react";
import NavIcon from "./NavIcon";

export type NavItem = { key: string; label: string; icon?: string };
export type NavGroup = { key: string; label: string; items: NavItem[] };

const STORE = "dsp.nav.open";
function load(): string[] | null {
  try { const v = JSON.parse(window.localStorage.getItem(STORE) ?? "null"); return Array.isArray(v) ? v : null; } catch { return null; }
}

// Menu laterale a voci espandibili. Si vedono solo i gruppi con almeno una voce permessa;
// il gruppo della pagina aperta resta sempre aperto. Gruppi aperti ricordati su questo dispositivo.
export default function NavGroups({ top, groups, page, setPage }: {
  top: NavItem[];                 // voci sempre visibili, fuori dai gruppi (es. Dashboard)
  groups: NavGroup[];
  page: string;
  setPage: (p: string) => void;
}) {
  const shown = groups.filter((g) => g.items.length > 0);
  const [open, setOpen] = useState<string[]>(() => load() ?? shown.slice(0, 1).map((g) => g.key));
  useEffect(() => { try { window.localStorage.setItem(STORE, JSON.stringify(open)); } catch { /* solo comodità */ } }, [open]);
  const active = shown.find((g) => g.items.some((i) => i.key === page))?.key;
  useEffect(() => { if (active && !open.includes(active)) setOpen((o) => [...o, active]); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (k: string) => setOpen((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]));
  const item = (i: NavItem) => (
    <button key={i.key} className={page === i.key ? "active" : ""} aria-current={page === i.key ? "page" : undefined} onClick={() => setPage(i.key)}>
      <NavIcon k={i.icon ?? i.key} />{i.label}
    </button>
  );
  return (
    <nav className="nav-groups">
      {top.map(item)}
      {shown.map((g) => {
        const isOpen = open.includes(g.key);
        return (
          <div key={g.key} className={`nav-group${isOpen ? " open" : ""}${active === g.key ? " has-active" : ""}`}>
            <button className="nav-group-head" aria-expanded={isOpen} onClick={() => toggle(g.key)}>
              <span>{g.label}</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </button>
            {isOpen && <div className="nav-group-items">{g.items.map(item)}</div>}
          </div>
        );
      })}
    </nav>
  );
}
