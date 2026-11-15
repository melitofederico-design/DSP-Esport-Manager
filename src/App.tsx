import { useState } from "react";
import { useAuth } from "./lib/auth";
import { MODULES } from "./lib/permissions";
import Login from "./components/Login";
import ChangePassword from "./components/ChangePassword";
import UpdateBanner from "./components/UpdateBanner";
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
import Licenses from "./pages/Licenses";
import Exports from "./pages/Exports";
import Twitch from "./pages/Twitch";
import Endurance from "./pages/Endurance";
import { useGame } from "./lib/game";
import { useTheme } from "./lib/theme";
import wordmark from "./assets/dsp-logo-testo.jpg";

// Pagine già sviluppate; le altre mostrano "modulo non ancora sviluppato"
const READY = ["dashboard", "users", "championships", "categories", "teams", "drivers", "calendar", "results", "standings", "statistics", "hall_of_fame", "race_control", "penalties", "licenses", "exports", "twitch", "endurance"];

export default function App() {
  const { session, profile, loading, error, can, signOut, reload } = useAuth();
  const [page, setPage] = useState("dashboard");
  const { games, game, setGameId } = useGame();
  const [theme, toggleTheme] = useTheme();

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
  if (!profile || !profile.active) {
    return (
      <div className="login-wrap">
        <div className="card login">
          <h1>Accesso non attivo</h1>
          <p className="muted">Il tuo account non è ancora abilitato. Contatta un amministratore DSP.</p>
          <button className="btn" onClick={signOut}>Esci</button>
        </div>
      </div>
    );
  }
  if (profile.must_change_password) return <ChangePassword />;

  const visible = MODULES.filter((m) => can(m.key, "view"));
  const title = page === "dashboard" ? "Dashboard" : page === "users" ? "Utenti" : MODULES.find((m) => m.key === page)?.label ?? "";

  return (
    <div className="app">
      <aside className="sidebar">
        <img src={wordmark} alt="DSP eSport Community" className="side-logo" />
        {games.length > 0 && (
          <label className="game-pick">Gioco
            <select value={game?.id ?? ""} onChange={(e) => setGameId(e.target.value)}>
              {games.filter((g) => g.active || g.id === game?.id).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
        )}
        <nav>
          <button className={page === "dashboard" ? "active" : ""} onClick={() => setPage("dashboard")}>Dashboard</button>
          {visible.map((m) => (
            <button key={m.key} className={page === m.key ? "active" : ""} onClick={() => setPage(m.key)}>{m.label}</button>
          ))}
          {can("standings", "view") && <>
            <button className={page === "statistics" ? "active" : ""} onClick={() => setPage("statistics")}>Statistiche</button>
            <button className={page === "hall_of_fame" ? "active" : ""} onClick={() => setPage("hall_of_fame")}>Hall of Fame</button>
          </>}
          {can("calendar", "view") && (
            <button className={page === "twitch" ? "active" : ""} onClick={() => setPage("twitch")}>Twitch</button>
          )}
          {profile.role === "admin" && (
            <button className={page === "users" ? "active" : ""} onClick={() => setPage("users")}>Utenti e permessi</button>
          )}
        </nav>
        <div className="side-user">
          <div>{profile.display_name || profile.email}</div>
          <small className="muted">{profile.role === "admin" ? "Amministratore" : "Collaboratore"}</small>
          <button className="btn small theme-toggle" onClick={toggleTheme}>{theme === "dark" ? "Passa al tema chiaro" : "Passa al tema scuro"}</button>
          <button className="btn small" onClick={signOut}>Esci</button>
        </div>
      </aside>
      <main className="content">
        <UpdateBanner />
        {page === "dashboard" && <Dashboard />}
        {page === "users" && profile.role === "admin" && <Users />}
        {page === "championships" && can("championships", "view") && <Championships />}
        {page === "categories" && can("categories", "view") && <Categories />}
        {page === "teams" && can("teams", "view") && <Teams />}
        {page === "drivers" && can("drivers", "view") && <Drivers />}
        {page === "calendar" && can("calendar", "view") && <Calendar />}
        {page === "results" && can("results", "view") && <Results />}
        {page === "standings" && can("standings", "view") && <Standings />}
        {page === "statistics" && can("standings", "view") && <Statistics />}
        {page === "race_control" && can("race_control", "view") && <RaceControl />}
        {page === "penalties" && can("penalties", "view") && <Penalties />}
        {page === "licenses" && can("licenses", "view") && <Licenses />}
        {page === "exports" && can("exports", "view") && <Exports />}
        {page === "hall_of_fame" && can("standings", "view") && <HallOfFame />}
        {page === "twitch" && can("calendar", "view") && <Twitch />}
        {page === "endurance" && can("endurance", "view") && <Endurance />}
        {!READY.includes(page) && <Placeholder title={title} />}
      </main>
    </div>
  );
}
