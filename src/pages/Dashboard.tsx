import { useAuth } from "../lib/auth";

export default function Dashboard() {
  const { profile } = useAuth();
  return (
    <>
      <h2>Ciao{profile?.display_name ? `, ${profile.display_name}` : ""}</h2>
      <div className="grid">
        <div className="card stat"><span className="muted">Ruolo</span><strong>{profile?.role === "admin" ? "Amministratore" : "Collaboratore"}</strong></div>
        <div className="card stat"><span className="muted">Versione</span><strong>Fase 1 – Fondamenta</strong></div>
      </div>
      <div className="card">
        <h3>Stato del gestionale</h3>
        <p className="muted">
          Accesso, utenti e permessi individuali sono attivi. I moduli sportivi (campionati, piloti,
          calendario, risultati, classifiche, Race Control) arrivano nelle fasi successive.
        </p>
      </div>
    </>
  );
}
