import { useState } from "react";
import { useAuth } from "./lib/auth";
import { MODULES } from "./lib/permissions";
import Login from "./components/Login";
import ChangePassword from "./components/ChangePassword";
import UpdateBanner from "./components/UpdateBanner";
import Dashboard from "./pages/Dashboard";
import Users from "./pages/Users";
import Placeholder from "./pages/Placeholder";
import wordmark from "./assets/dsp-logo-testo.jpg";

export default function App() {
  const { session, profile, loading, error, can, signOut, reload } = useAuth();
  const [page, setPage] = useState("dashboard");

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
        <nav>
          <button className={page === "dashboard" ? "active" : ""} onClick={() => setPage("dashboard")}>Dashboard</button>
          {visible.map((m) => (
            <button key={m.key} className={page === m.key ? "active" : ""} onClick={() => setPage(m.key)}>{m.label}</button>
          ))}
          {profile.role === "admin" && (
            <button className={page === "users" ? "active" : ""} onClick={() => setPage("users")}>Utenti e permessi</button>
          )}
        </nav>
        <div className="side-user">
          <div>{profile.display_name || profile.email}</div>
          <small className="muted">{profile.role === "admin" ? "Amministratore" : "Collaboratore"}</small>
          <button className="btn small" onClick={signOut}>Esci</button>
        </div>
      </aside>
      <main className="content">
        <UpdateBanner />
        {page === "dashboard" && <Dashboard />}
        {page === "users" && profile.role === "admin" && <Users />}
        {page !== "dashboard" && page !== "users" && <Placeholder title={title} />}
      </main>
    </div>
  );
}
