import { useAuth } from "../lib/auth";

export default function Dashboard() {
  const { profile } = useAuth();
  return (
    <>
      <h2>Ciao{profile?.display_name ? `, ${profile.display_name}` : ""}</h2>
      <div className="grid">
        <div className="card stat"><span className="muted">Ruolo</span><strong>{profile?.role === "admin" ? "Amministratore" : "Collaboratore"}</strong></div>
        <div className="card stat"><span className="muted">Versione</span><strong>Fase 3 – Risultati e classifiche</strong></div>
      </div>
      <div className="card">
        <h3>Stato del gestionale</h3>
        <p className="muted">
          Attivi: accesso, utenti e permessi, campionati e stagioni, categorie, team, piloti e iscrizioni,
          calendario. Gli amministratori possono modificare a mano qualsiasi dato; ogni modifica resta nel
          registro operazioni. Risultati, classifiche e Race Control arrivano nelle fasi successive.
        </p>
      </div>
    </>
  );
}
