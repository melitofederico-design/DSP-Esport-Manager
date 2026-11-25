import { useEffect, useState } from "react";
import LanguagePicker from "../components/LanguagePicker";
import UpdateBanner from "../components/UpdateBanner";
import MobileBar from "../components/MobileBar";
import UpdateCheckButton from "../components/UpdateCheckButton";
import wordmark from "../assets/dsp-logo-testo.jpg";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import { call, type J } from "./api";
import { Availability, CalendarPage, Hall, Home, Licence, Lmu, Reports, ResultsPage, StandingsPage, StatsPage } from "./pages";

// Area pilota: separata dalla gestione. Il pilota vede solo i propri dati e quelli pubblici.
const PAGES = [
  { key: "home", label: "La mia area" },
  { key: "calendar", label: "Calendario" },
  { key: "results", label: "Risultati di gara" },
  { key: "standings", label: "Classifiche" },
  { key: "stats", label: "Le mie statistiche" },
  { key: "licence", label: "Patente e decisioni" },
  { key: "availability", label: "Indisponibilità" },
  { key: "reports", label: "Segnalazioni" },
  { key: "lmu", label: "Le Mans Ultimate" },
  { key: "hall", label: "Hall of Fame" },
] as const;
export type PageKey = (typeof PAGES)[number]["key"];

export default function PilotaApp() {
  const { profile, signOut } = useAuth();
  const [theme, toggleTheme] = useTheme();
  const [page, setPage] = useState<PageKey>("home");
  const [menuOpen, setMenuOpen] = useState(false);   // menu laterale su telefono
  const [me, setMe] = useState<J | null>(null);
  const [seasons, setSeasons] = useState<J[]>([]);
  const [err, setErr] = useState("");

  useEffect(() => {
    Promise.all([call("pilota_me"), call("pilota_seasons")])
      .then(([m, s]) => { setMe(m); setSeasons(s ?? []); })
      .catch((e) => setErr(e.message));
  }, []);

  // stagione predefinita: quella attiva in cui il pilota è iscritto, altrimenti la prima attiva
  const mySeasonIds: string[] = (me?.entries ?? []).filter((e: J) => e.season_status === "active").map((e: J) => e.season_id);
  const defaultSeason = seasons.find((s) => mySeasonIds.includes(s.id))?.id ?? seasons.find((s) => s.status === "active")?.id ?? "";
  const ctx = { me, seasons, defaultSeason, go: setPage };

  return (
    <div className={`app${menuOpen ? " menu-open" : ""}`}>
      <MobileBar title={PAGES.find((p) => p.key === page)?.label ?? "Area pilota"} onMenu={() => setMenuOpen(true)} />
      <div className="menu-veil" onClick={() => setMenuOpen(false)} />
      <aside className="sidebar">
        <img src={wordmark} alt="DSP eSport Community" className="side-logo" />
        <div className="driver-badge">
          <small className="muted">Area pilota</small>
          <strong>{me?.driver?.nickname ?? profile?.display_name ?? "…"}</strong>
        </div>
        <nav onClick={(e) => { if ((e.target as HTMLElement).closest("button")) setMenuOpen(false); }}>
          {PAGES.map((p) => (
            <button key={p.key} className={page === p.key ? "active" : ""} onClick={() => setPage(p.key)}>{p.label}</button>
          ))}
        </nav>
        <div className="side-user">
          <div>{profile?.email}</div>
          <small className="muted">Pilota</small>
          <UpdateCheckButton />
          <LanguagePicker saveToProfile />
          <button className="btn small theme-toggle" onClick={toggleTheme}>{theme === "dark" ? "Passa al tema chiaro" : "Passa al tema scuro"}</button>
          <button className="btn small" onClick={signOut}>Esci</button>
        </div>
      </aside>
      <main className="content">
        <UpdateBanner />
        {err && <p className="alert">{err}</p>}
        {page === "home" && <Home {...ctx} />}
        {page === "calendar" && <CalendarPage {...ctx} />}
        {page === "results" && <ResultsPage {...ctx} />}
        {page === "standings" && <StandingsPage {...ctx} />}
        {page === "stats" && <StatsPage {...ctx} />}
        {page === "licence" && <Licence {...ctx} />}
        {page === "availability" && <Availability {...ctx} />}
        {page === "reports" && <Reports {...ctx} />}
        {page === "lmu" && <Lmu {...ctx} />}
        {page === "hall" && <Hall {...ctx} />}
      </main>
    </div>
  );
}
