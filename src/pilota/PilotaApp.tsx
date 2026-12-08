import { lazy, Suspense, useEffect, useState } from "react";
import UpdateBanner from "../components/UpdateBanner";
import Toolbar from "../components/Toolbar";
import BottomBar from "../components/BottomBar";
import ErrorBoundary, { PageLoading } from "../components/ErrorBoundary";
import NavGroups, { type NavGroup } from "../components/NavGroups";
import wordmark from "../assets/dsp-logo-testo.jpg";
import { useAuth } from "../lib/auth";
import { ToastHost } from "../components/ui";
import { call, type J } from "./api";
// Ogni pagina si scarica solo quando si apre
const Settings = lazy(() => import("../pages/Settings"));
const Availability = lazy(() => import("./pages/Availability").then((m) => ({ default: m.Availability })));
const CalendarPage = lazy(() => import("./pages/Calendar").then((m) => ({ default: m.CalendarPage })));
const CareerPage = lazy(() => import("./pages/Career").then((m) => ({ default: m.CareerPage })));
const Hall = lazy(() => import("./pages/Hall").then((m) => ({ default: m.Hall })));
const Home = lazy(() => import("./pages/Home").then((m) => ({ default: m.Home })));
const Licence = lazy(() => import("./pages/Licence").then((m) => ({ default: m.Licence })));
const Lmu = lazy(() => import("./pages/Lmu").then((m) => ({ default: m.Lmu })));
const Reports = lazy(() => import("./pages/Reports").then((m) => ({ default: m.Reports })));
const ResultsPage = lazy(() => import("./pages/Results").then((m) => ({ default: m.ResultsPage })));
const StandingsPage = lazy(() => import("./pages/Standings").then((m) => ({ default: m.StandingsPage })));
const StatsPage = lazy(() => import("./pages/Stats").then((m) => ({ default: m.StatsPage })));

// Area pilota: separata dalla gestione. Il pilota vede solo i propri dati e quelli pubblici.
const PAGES = [
  { key: "home", label: "La mia area" },
  { key: "calendar", label: "Calendario" },
  { key: "results", label: "Risultati di gara" },
  { key: "standings", label: "Classifiche" },
  { key: "stats", label: "Le mie statistiche" },
  { key: "career", label: "La mia carriera" },
  { key: "licence", label: "Patente e decisioni" },
  { key: "availability", label: "Indisponibilità" },
  { key: "reports", label: "Segnalazioni" },
  { key: "lmu", label: "Le Mans Ultimate" },
  { key: "hall", label: "Hall of Fame" },
] as const;
export type PageKey = (typeof PAGES)[number]["key"];
const ICON: Record<string, string> = { home: "dashboard", calendar: "calendar", results: "results", standings: "standings", stats: "statistics", career: "hall_of_fame",
  licence: "licenses", availability: "calendar", reports: "race_control", lmu: "endurance", hall: "hall_of_fame" };
const item = (k: PageKey) => ({ key: k, label: PAGES.find((p) => p.key === k)!.label, icon: ICON[k] });
const GROUPS: NavGroup[] = [
  { key: "p-season", label: "Campionato", icon: "g_season", items: (["calendar", "results", "standings", "stats", "career", "hall"] as PageKey[]).map(item) },
  { key: "p-rc", label: "Patente e segnalazioni", icon: "g_licence", items: (["licence", "availability", "reports"] as PageKey[]).map(item) },
  { key: "p-lmu", label: "Le Mans Ultimate", icon: "g_lmu", items: (["lmu"] as PageKey[]).map(item) },
];

export default function PilotaApp() {
  const { profile, signOut } = useAuth();
  const [page, setPage] = useState<PageKey | "settings">("home");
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
  const go = (p: string) => { setPage(p as PageKey); setMenuOpen(false); };

  return (
    <div className={`app${menuOpen ? " menu-open" : ""}`}>
      <div className="menu-veil" onClick={() => setMenuOpen(false)} />
      <ToastHost />
      <a className="skip-link" href="#contenuto">Vai al contenuto</a>
      <BottomBar page={page} setPage={go} onMore={() => setMenuOpen(true)}
        items={[{ key: "home", label: "Home", icon: "dashboard" }, { key: "calendar", label: "Calendario" }, { key: "standings", label: "Classifiche" }]} />
      <aside className="sidebar">
        <img src={wordmark} alt="DSP eSport Community" className="side-logo" />
        <NavGroups top={[item("home")]} groups={GROUPS} page={page} setPage={go} />
      </aside>
      <div className="main-col">
      <Toolbar section={GROUPS.find((g) => g.items.some((i) => i.key === page))?.label} title={page === "settings" ? "Impostazioni" : PAGES.find((p) => p.key === page)?.label ?? "Area pilota"} name={me?.driver?.nickname ?? profile?.display_name ?? profile?.email ?? "Pilota"} email={profile?.email} roleLabel="Pilota" avatar={(profile as { avatar?: string | null } | null)?.avatar ?? null}
        onMenu={() => setMenuOpen(true)} onSettings={() => { setPage("settings"); setMenuOpen(false); }} onSignOut={signOut} />
      <main className="content" id="contenuto" tabIndex={-1}>
        <UpdateBanner />
        {err && <p className="alert">{err}</p>}
        <ErrorBoundary key={page} onHome={() => go("home")}>
        <Suspense fallback={<PageLoading />}>
        {page === "settings" && <Settings roleLabel="Pilota" />}
        {page === "home" && <Home {...ctx} />}
        {page === "calendar" && <CalendarPage {...ctx} />}
        {page === "results" && <ResultsPage {...ctx} />}
        {page === "standings" && <StandingsPage {...ctx} />}
        {page === "stats" && <StatsPage {...ctx} />}
        {page === "career" && <CareerPage {...ctx} />}
        {page === "licence" && <Licence {...ctx} />}
        {page === "availability" && <Availability {...ctx} />}
        {page === "reports" && <Reports {...ctx} />}
        {page === "lmu" && <Lmu {...ctx} />}
        {page === "hall" && <Hall {...ctx} />}
        </Suspense>
        </ErrorBoundary>
      </main>
      </div>
    </div>
  );
}
