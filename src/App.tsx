import { useEffect, useState } from "react";
import { useAuth } from "./lib/auth";
import { MODULES } from "./lib/permissions";
import Login from "./components/Login";
import ChangePassword from "./components/ChangePassword";
import UpdateBanner from "./components/UpdateBanner";
import MobileBar from "./components/MobileBar";
import UpdateCheckButton from "./components/UpdateCheckButton";
import LanguagePicker from "./components/LanguagePicker";
import PendingAccess from "./components/PendingAccess";
import PilotaApp from "./pilota/PilotaApp";
import { getLang, setLang } from "./lib/i18n";
import Dashboard from "./pages/Dashboard";
import Users from "./pages/Users";
import Placeholder from "./pages/Placeholder";
import Championships from "./pages/Championships";
import Categories from "./pages/Categories";
import Teams from "./pages/Teams";
import Drivers from "./pages/Drivers";
import Calendar from "./pages/Calendar";
import Results from "./pages/Results";
import Standings from "./pages/Standings";
import HallOfFame from "./pages/HallOfFame";
import Statistics from "./pages/Statistics";
import RaceControl from "./pages/RaceControl";
import Penalties from "./pages/Penalties";
import Appeals from "./pages/Appeals";
import Regulations from "./pages/Regulations";
import Licenses from "./pages/Licenses";
import Exports from "./pages/Exports";
import Announcements from "./pages/Announcements";
import NavIcon from "./components/NavIcon";
import BottomBar from "./components/BottomBar";
import Twitch from "./pages/Twitch";
import Endurance from "./pages/Endurance";
import AuditLog from "./pages/AuditLog";
import Stint from "./pages/Stint";
import { startAutoStack } from "./lib/autoStack";
import { useGame } from "./lib/game";
import { useTheme } from "./lib/theme";
import wordmark from "./assets/dsp-logo-testo.jpg";

// Pagine già sviluppate; le altre mostrano "modulo non ancora sviluppato"
const READY = ["dashboard", "users", "championships", "categories", "teams", "drivers", "calendar", "results", "standings", "statistics", "hall_of_fame", "race_control", "penalties", "appeals", "licenses", "regulations", "announcements", "exports", "twitch", "endurance", "registry", "audit"];

export default function App() {
  const { session, profile, loading, error, can, signOut, reload } = useAuth();
  const [page, setPage] = useState("dashboard");
  const [menuOpen, setMenuOpen] = useState(false);   // menu laterale su telefono
  const { games, game, setGameId } = useGame();
  const [theme, toggleTheme] = useTheme();

  // la lingua salvata nel profilo vale su ogni computer
  useEffect(() => { if (profile?.language && profile.language !== getLang()) setLang(profile.language); }, [profile?.language]);

  // su telefono le tabelle troppo larghe diventano schede
  useEffect(() => startAutoStack(), []);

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
  if (profile.role === "driver") return <PilotaApp />;

  // Il menu cambia in base al gioco scelto: si vede solo quello che serve per quel gioco.
  const isLmu = game?.code === "lmu";
  const F1_PAGES = ["championships", "categories", "drivers", "teams", "calendar", "results", "standings", "race_control", "penalties", "appeals", "licenses", "regulations", "exports"];
  const LMU_PAGES = ["drivers", "endurance", "stint"];
  const COMMON = ["announcements", "audit"];   // sotto "Generale": non dipendono dal gioco
  // Tab visibili anche ai piloti (consultazione): le stesse che i piloti vedono nella loro area.
  const PILOT_VISIBLE = ["calendar", "standings", "endurance"];
  const visibleAll = MODULES.filter((m) => can(m.key, "view") && (isLmu ? LMU_PAGES : F1_PAGES).includes(m.key));
  const visible = visibleAll.filter((m) => !PILOT_VISIBLE.includes(m.key));
  const visiblePilot = visibleAll.filter((m) => PILOT_VISIBLE.includes(m.key));
  const common = MODULES.filter((m) => can(m.key, "view") && COMMON.includes(m.key));
  const label = (key: string, l: string) => (isLmu && key === "endurance" ? "Special events" : l);
  const title = page === "dashboard" ? "Dashboard" : page === "users" ? "Utenti" : page === "registry" ? "Anagrafica iscritti" : page === "stint" ? "Stint" : MODULES.find((m) => m.key === page)?.label ?? "";
  const pageGame = (p: string) => (LMU_PAGES.includes(p) && F1_PAGES.includes(p) ? "all" : LMU_PAGES.includes(p) ? "lmu" : F1_PAGES.includes(p) || ["statistics", "hall_of_fame"].includes(p) ? "f1" : "all");
  const changeGame = (id: string) => {
    setGameId(id);
    const code = games.find((g) => g.id === id)?.code === "lmu" ? "lmu" : "f1";
    if (pageGame(page) !== "all" && pageGame(page) !== code) setPage("dashboard");
  };

  return (
    <div className={`app${menuOpen ? " menu-open" : ""}`}>
      <MobileBar title={title || "DSP eSport Manager"} onMenu={() => setMenuOpen(true)} />
      <div className="menu-veil" onClick={() => setMenuOpen(false)} />
      <BottomBar page={page} setPage={(p) => { setPage(p); setMenuOpen(false); }} visible={visibleAll.map((m) => m.key)} onMore={() => setMenuOpen(true)} />
      <aside className="sidebar">
        <img src={wordmark} alt="DSP eSport Community" className="side-logo" />
        {games.length > 0 && (
          <div className="game-seg" role="group" aria-label="Gioco">
            {games.filter((g) => g.active || g.id === game?.id).map((g) => (
              <button key={g.id} className={g.id === game?.id ? "on" : ""} aria-pressed={g.id === game?.id} onClick={() => changeGame(g.id)}>{g.code === "lmu" ? "Le Mans Ultimate" : g.name}</button>
            ))}
          </div>
        )}
        <nav onClick={(e) => { if ((e.target as HTMLElement).closest("button")) setMenuOpen(false); }}>
          <button className={page === "dashboard" ? "active" : ""} onClick={() => setPage("dashboard")}><NavIcon k="dashboard" />Dashboard</button>
          {(visiblePilot.length > 0 || !isLmu) && <div className="nav-sep">Visibile anche ai piloti</div>}
          {visiblePilot.map((m) => (
            <button key={m.key} className={page === m.key ? "active" : ""} onClick={() => setPage(m.key)}><NavIcon k={m.key} />{label(m.key, m.label)}</button>
          ))}
          {!isLmu && can("standings", "view") && <>
            <button className={page === "statistics" ? "active" : ""} onClick={() => setPage("statistics")}><NavIcon k="statistics" />Statistiche</button>
            <button className={page === "hall_of_fame" ? "active" : ""} onClick={() => setPage("hall_of_fame")}><NavIcon k="hall_of_fame" />Hall of Fame</button>
          </>}
          {(visible.length > 0 || (isLmu && can("endurance", "view"))) && <div className="nav-sep">Gestione (solo staff)</div>}
          {visible.map((m) => (
            <button key={m.key} className={page === m.key ? "active" : ""} onClick={() => setPage(m.key)}><NavIcon k={m.key} />{label(m.key, m.label)}</button>
          ))}
          {isLmu && can("endurance", "view") && (
            <button className={page === "stint" ? "active" : ""} onClick={() => setPage("stint")}><NavIcon k="stint" />Stint</button>
          )}
          {(common.length > 0 || profile.role === "admin" || can("drivers", "view") || can("calendar", "view")) && <div className="nav-sep">Generale</div>}
          {can("drivers", "view") && (
            <button className={page === "registry" ? "active" : ""} onClick={() => setPage("registry")}><NavIcon k="registry" />Anagrafica iscritti</button>
          )}
          {common.map((m) => (
            <button key={m.key} className={page === m.key ? "active" : ""} onClick={() => setPage(m.key)}><NavIcon k={m.key} />{m.label}</button>
          ))}
          {can("calendar", "view") && (
            <button className={page === "twitch" ? "active" : ""} onClick={() => setPage("twitch")}><NavIcon k="twitch" />Twitch</button>
          )}
          {profile.role === "admin" && (
            <button className={page === "users" ? "active" : ""} onClick={() => setPage("users")}><NavIcon k="users" />Utenti e permessi</button>
          )}
        </nav>
        <div className="side-user">
          <div>{profile.display_name || profile.email}</div>
          <small className="muted">{profile.role === "admin" ? "Amministratore" : "Collaboratore"}</small>
          <LanguagePicker saveToProfile />
          <UpdateCheckButton />
          <button className="btn small theme-toggle" onClick={toggleTheme}>{theme === "dark" ? "Passa al tema chiaro" : "Passa al tema scuro"}</button>
          <button className="btn small" onClick={signOut}>Esci</button>
        </div>
      </aside>
      <main className="content">
        <UpdateBanner />
        {page === "dashboard" && <Dashboard go={setPage} />}
        {page === "users" && profile.role === "admin" && <Users />}
        {page === "championships" && can("championships", "view") && <Championships />}
        {page === "categories" && can("categories", "view") && <Categories />}
        {page === "teams" && can("teams", "view") && <Teams />}
        {page === "drivers" && can("drivers", "view") && <Drivers key={game?.id ?? ""} />}
        {page === "registry" && can("drivers", "view") && <Drivers registry />}
        {page === "calendar" && can("calendar", "view") && <Calendar />}
        {page === "results" && can("results", "view") && <Results />}
        {page === "standings" && can("standings", "view") && <Standings />}
        {page === "statistics" && can("standings", "view") && <Statistics />}
        {page === "race_control" && can("race_control", "view") && <RaceControl />}
        {page === "penalties" && can("penalties", "view") && <Penalties />}
        {page === "appeals" && can("appeals", "view") && <Appeals />}
        {page === "regulations" && can("regulations", "view") && <Regulations />}
        {page === "licenses" && can("licenses", "view") && <Licenses />}
        {page === "announcements" && can("announcements", "view") && <Announcements />}
        {page === "exports" && can("exports", "view") && <Exports />}
        {page === "hall_of_fame" && can("standings", "view") && <HallOfFame />}
        {page === "twitch" && can("calendar", "view") && <Twitch />}
        {page === "endurance" && can("endurance", "view") && <Endurance />}
        {page === "stint" && can("endurance", "view") && <Stint />}
        {page === "audit" && can("audit", "view") && <AuditLog />}
        {!READY.includes(page) && <Placeholder title={title} />}
      </main>
    </div>
  );
}
