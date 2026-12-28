import { lazy, Suspense, useEffect, useState } from "react";
import { useOpenPage } from "./lib/deepLink";
import { useAuth } from "./lib/auth";
import { MODULES } from "./lib/permissions";
import Login from "./components/Login";
import ChangePassword from "./components/ChangePassword";
import UpdateBanner from "./components/UpdateBanner";
import Toolbar from "./components/Toolbar";
import NavGroups, { type NavGroup } from "./components/NavGroups";
import PendingAccess from "./components/PendingAccess";
import { getLang, setLang } from "./lib/i18n";
import BottomBar from "./components/BottomBar";
import ErrorBoundary, { PageLoading } from "./components/ErrorBoundary";
import { useGame } from "./lib/game";
import wordmark from "./assets/dsp-logo-testo.jpg";
import { ToastHost } from "./components/ui";
import { accountLabel } from "./lib/username";

// Ogni pagina si scarica solo quando si apre: l'avvio dell'app è più veloce.
const PilotaApp = lazy(() => import("./pilota/PilotaApp"));
const Settings = lazy(() => import("./pages/Settings"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const SystemHealth = lazy(() => import("./pages/SystemHealth"));
const Staff = lazy(() => import("./pages/Staff"));
const Users = lazy(() => import("./pages/Users"));
const Placeholder = lazy(() => import("./pages/Placeholder"));
const Championships = lazy(() => import("./pages/Championships"));
const Categories = lazy(() => import("./pages/Categories"));
const Teams = lazy(() => import("./pages/Teams"));
const Drivers = lazy(() => import("./pages/Drivers"));
const Calendar = lazy(() => import("./pages/Calendar"));
const Results = lazy(() => import("./pages/Results"));
const Standings = lazy(() => import("./pages/Standings"));
const HallOfFame = lazy(() => import("./pages/HallOfFame"));
const Statistics = lazy(() => import("./pages/Statistics"));
const RaceControl = lazy(() => import("./pages/RaceControl"));
const Penalties = lazy(() => import("./pages/Penalties"));
const Appeals = lazy(() => import("./pages/Appeals"));
const Regulations = lazy(() => import("./pages/Regulations"));
const Licenses = lazy(() => import("./pages/Licenses"));
const Exports = lazy(() => import("./pages/Exports"));
const Announcements = lazy(() => import("./pages/Announcements"));
const Twitch = lazy(() => import("./pages/Twitch"));
const Unavailability = lazy(() => import("./pages/Unavailability"));
const Endurance = lazy(() => import("./pages/Endurance"));
const AuditLog = lazy(() => import("./pages/AuditLog"));
const Stint = lazy(() => import("./pages/Stint"));

// Pagine già sviluppate; le altre mostrano "modulo non ancora sviluppato"
const READY = ["dashboard", "users", "health", "championships", "categories", "teams", "drivers", "calendar", "results", "standings", "statistics", "hall_of_fame", "race_control", "penalties", "appeals", "licenses", "regulations", "announcements", "exports", "twitch", "unavailability", "endurance", "registry", "staff", "audit", "settings"];

export default function App() {
  const { session, profile, loading, error, can, signOut, reload } = useAuth();
  const [page, setPage] = useState("dashboard");
  const [menuOpen, setMenuOpen] = useState(false);   // menu laterale su telefono
  const { games, game, setGameId } = useGame();
  // notifica toccata (anche mentre l'app si sta ancora aprendo): si apre la pagina indicata,
  // passando a F1 se la pagina è solo F1 (Race Control)
  const [outside, setOutside] = useState<string | null>(null);
  useOpenPage(setOutside);
  useEffect(() => {
    if (!outside || loading || !profile) return;
    const f1 = games.find((g) => g.code !== "lmu");
    if (outside === "race_control" && game?.code === "lmu" && f1) setGameId(f1.id);
    setPage(outside);
    setMenuOpen(false);
    setOutside(null);
  }, [outside, loading, profile, games, game, setGameId]);

  // la lingua salvata nel profilo vale su ogni computer
  useEffect(() => { if (profile?.language && profile.language !== getLang()) setLang(profile.language); }, [profile?.language]);


  if (loading) return <div className="center muted">Caricamento…</div>;
  if (!session) return <Login />;

  if (error) {
    return (
      <div className="login-wrap">
        <div className="card login">
          <h1>Errore di collegamento</h1>
          <p className="muted">Non riesco a leggere il tuo profilo dal database: {error}</p>
          <button className="btn primary" onClick={() => void reload()}>Riprova</button>
          <button className="btn" onClick={signOut}>Esci</button>
        </div>
      </div>
    );
  }
  if (!profile || !profile.active) return <PendingAccess onSignOut={signOut} />;
  if (profile.must_change_password) return <ChangePassword />;
  // I piloti hanno la loro area, separata dalla gestione
  if (profile.role === "driver") return <Suspense fallback={<div className="center muted">Caricamento…</div>}><PilotaApp /></Suspense>;

  // Il menu cambia in base al gioco scelto: si vede solo quello che serve per quel gioco.
  const isLmu = game?.code === "lmu";
  const F1_PAGES = ["championships", "categories", "drivers", "teams", "calendar", "results", "standings", "race_control", "penalties", "appeals", "licenses", "regulations", "exports"];
  const LMU_PAGES = ["drivers", "endurance", "stint"];
  const COMMON = ["announcements", "audit"];   // sotto "Generale": non dipendono dal gioco
  const visibleAll = MODULES.filter((m) => can(m.key, "view") && (isLmu ? LMU_PAGES : F1_PAGES).includes(m.key));
  const common = MODULES.filter((m) => can(m.key, "view") && COMMON.includes(m.key));
  const label = (key: string, l: string) => (isLmu && key === "endurance" ? "Special events e BoP" : l);
  const title = page === "dashboard" ? "Dashboard" : page === "settings" ? "Impostazioni" : page === "hall_of_fame" ? "Hall of Fame" : page === "statistics" ? "Statistiche" : page === "twitch" ? "Twitch" : page === "unavailability" ? "Indisponibilità" : page === "endurance" && isLmu ? "Special events" : page === "users" ? "Utenti" : page === "health" ? "Salute del sistema" : page === "registry" ? "Anagrafica iscritti" : page === "staff" ? "Staff e iscrizioni" : page === "stint" ? "Stint" : MODULES.find((m) => m.key === page)?.label ?? "";
  const pageGame = (p: string) => (LMU_PAGES.includes(p) && F1_PAGES.includes(p) ? "all" : LMU_PAGES.includes(p) ? "lmu" : F1_PAGES.includes(p) || ["statistics", "hall_of_fame"].includes(p) ? "f1" : "all");
  // Menu a gruppi espandibili: compaiono solo le voci che il ruolo dell'utente può vedere
  const mod = (k: string) => { const m = visibleAll.find((x) => x.key === k) ?? common.find((x) => x.key === k); return m ? [{ key: m.key, label: label(m.key, m.label) }] : []; };
  const extra = (ok: boolean, key: string, l: string) => (ok ? [{ key, label: l }] : []);
  const groups: NavGroup[] = isLmu ? [
    { key: "lmu", label: "Le Mans Ultimate", icon: "g_lmu", items: [...mod("endurance"), ...extra(can("endurance", "view"), "stint", "Stint"), ...mod("drivers")] },
    { key: "comms", label: "Comunicazione", icon: "g_comms", items: [...mod("announcements"), ...extra(can("calendar", "view"), "twitch", "Twitch")] },
    { key: "admin", label: "Amministrazione", icon: "g_admin", items: [...extra(can("drivers", "view"), "registry", "Anagrafica iscritti"), ...extra(profile.role === "admin", "staff", "Staff e iscrizioni"), ...mod("audit"), ...extra(profile.role === "admin", "health", "Salute del sistema"), ...extra(profile.role === "admin", "users", "Utenti e permessi")] },
  ] : [
    { key: "season", label: "Campionato", icon: "g_season", items: [...mod("calendar"), ...mod("results"), ...mod("standings"),
      ...extra(can("standings", "view"), "statistics", "Statistiche"), ...extra(can("standings", "view"), "hall_of_fame", "Hall of Fame")] },
    { key: "setup", label: "Iscrizioni e squadre", icon: "g_setup", items: [...mod("championships"), ...mod("categories"), ...mod("drivers"), ...mod("teams")] },
    { key: "rc", label: "Race Control", icon: "g_rc", items: [...mod("race_control"), ...mod("penalties"), ...mod("appeals"), ...mod("licenses"), ...mod("regulations")] },
    { key: "comms", label: "Comunicazione", icon: "g_comms", items: [...mod("announcements"), ...mod("exports"), ...extra(can("race_control", "view"), "unavailability", "Indisponibilità"), ...extra(can("calendar", "view"), "twitch", "Twitch")] },
    { key: "admin", label: "Amministrazione", icon: "g_admin", items: [...extra(can("drivers", "view"), "registry", "Anagrafica iscritti"), ...extra(profile.role === "admin", "staff", "Staff e iscrizioni"), ...mod("audit"), ...extra(profile.role === "admin", "health", "Salute del sistema"), ...extra(profile.role === "admin", "users", "Utenti e permessi")] },
  ];
  const roleLabel = profile.role === "admin" ? "Amministratore" : "Collaboratore";
  const avatar = (profile as { avatar?: string | null }).avatar ?? null;
  const go = (p: string) => { setPage(p); setMenuOpen(false); };
  const changeGame = (id: string) => {
    setGameId(id);
    const code = games.find((g) => g.id === id)?.code === "lmu" ? "lmu" : "f1";
    if (pageGame(page) !== "all" && pageGame(page) !== code) setPage("dashboard");
  };

  return (
    <div className={`app${menuOpen ? " menu-open" : ""}`}>
      <div className="menu-veil" onClick={() => setMenuOpen(false)} />
      <ToastHost />
      <a className="skip-link" href="#contenuto">Vai al contenuto</a>
      <BottomBar page={page} setPage={go} items={[{ key: "dashboard", label: "Home" }, ...visibleAll.filter((m) => m.key === "calendar" || m.key === "standings").map((m) => ({ key: m.key, label: m.key === "calendar" ? "Calendario" : "Classifiche" }))]} onMore={() => setMenuOpen(true)} />
      <aside className="sidebar">
        <img src={wordmark} alt="DSP eSport Community" className="side-logo" />
        {games.length > 0 && (
          <div className="game-seg" role="group" aria-label="Gioco">
            <span className="game-seg-label" aria-hidden="true">Gioco</span>
            {games.filter((g) => g.active || g.id === game?.id).map((g) => (
              <button key={g.id} className={g.id === game?.id ? "on" : ""} aria-pressed={g.id === game?.id} onClick={() => changeGame(g.id)}>{g.code === "lmu" ? "Le Mans Ultimate" : g.name}</button>
            ))}
          </div>
        )}
        <NavGroups top={[{ key: "dashboard", label: "Dashboard" }]} groups={groups} page={page} setPage={go} />
      </aside>
      <div className="main-col">
      <Toolbar title={title || "DSP eSport Manager"} section={groups.find((g) => g.items.some((i) => i.key === page))?.label} name={profile.display_name || accountLabel(profile.email)} email={accountLabel(profile.email)} roleLabel={roleLabel} avatar={avatar}
        onMenu={() => setMenuOpen(true)} onSettings={() => go("settings")} onSignOut={signOut} />
      <main className="content" id="contenuto" tabIndex={-1}>
        <UpdateBanner />
        <ErrorBoundary key={page} onHome={() => go("dashboard")}>
        <Suspense fallback={<PageLoading />}>
        {page === "dashboard" && <Dashboard go={setPage} />}
        {page === "settings" && <Settings roleLabel={roleLabel} />}
        {page === "users" && profile.role === "admin" && <Users />}
        {page === "health" && profile.role === "admin" && <SystemHealth go={go} />}
        {page === "championships" && can("championships", "view") && <Championships />}
        {page === "categories" && can("categories", "view") && <Categories />}
        {page === "teams" && can("teams", "view") && <Teams />}
        {page === "drivers" && can("drivers", "view") && <Drivers key={game?.id ?? ""} />}
        {page === "registry" && can("drivers", "view") && <Drivers registry />}
        {page === "staff" && profile.role === "admin" && <Staff />}
        {page === "calendar" && can("calendar", "view") && <Calendar />}
        {page === "results" && can("results", "view") && <Results />}
        {page === "standings" && can("standings", "view") && <Standings />}
        {page === "statistics" && can("standings", "view") && <Statistics go={go} />}
        {page === "race_control" && can("race_control", "view") && <RaceControl />}
        {page === "penalties" && can("penalties", "view") && <Penalties />}
        {page === "appeals" && can("appeals", "view") && <Appeals />}
        {page === "regulations" && can("regulations", "view") && <Regulations />}
        {page === "licenses" && can("licenses", "view") && <Licenses />}
        {page === "announcements" && can("announcements", "view") && <Announcements />}
        {page === "exports" && can("exports", "view") && <Exports />}
        {page === "hall_of_fame" && can("standings", "view") && <HallOfFame />}
        {page === "twitch" && can("calendar", "view") && <Twitch />}
        {page === "unavailability" && can("race_control", "view") && <Unavailability />}
        {page === "endurance" && can("endurance", "view") && <Endurance />}
        {page === "stint" && can("endurance", "view") && <Stint />}
        {page === "audit" && can("audit", "view") && <AuditLog />}
        {!READY.includes(page) && <Placeholder title={title} />}
        </Suspense>
        </ErrorBoundary>
      </main>
      </div>
    </div>
  );
}
