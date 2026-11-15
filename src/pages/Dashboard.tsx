import { useEffect, useState } from "react";
import type { Row } from "../components/CrudPage";
import TwitchStatus from "../components/TwitchStatus";
import { useAuth } from "../lib/auth";
import { itDate } from "../lib/options";
import { supabase } from "../lib/supabase";

export default function Dashboard() {
  const { profile, can } = useAuth();
  const [next, setNext] = useState<Row | null>(null);
  useEffect(() => {
    if (!can("calendar", "view")) return;
    supabase.rpc("twitch_next_race").then(({ data }) => setNext(((data ?? []) as Row[])[0] ?? null));
  }, [can]);

  return (
    <>
      <h2>Ciao{profile?.display_name ? `, ${profile.display_name}` : ""}</h2>
      <div className="grid twitch-grid">
        <TwitchStatus compact />
        {can("calendar", "view") && (
          <div className="card">
            <h3>Prossima gara</h3>
            {next ? (
              <>
                <p><strong>{next.categoria} · R{next.round_number} {next.gp}</strong></p>
                <p className="muted small">{itDate(next.starts_on)}{next.start_time ? ` · ore ${String(next.start_time).slice(0, 5)}` : ""}{next.circuito ? ` · ${next.circuito}` : ""}</p>
              </>
            ) : <p className="muted">Nessuna gara in programma.</p>}
          </div>
        )}
        <div className="card stat"><span className="muted">Ruolo</span><strong>{profile?.role === "admin" ? "Amministratore" : "Collaboratore"}</strong></div>
      </div>
      <div className="card">
        <h3>Promemoria</h3>
        <p className="muted">
          Gli amministratori possono modificare a mano qualsiasi dato; ogni modifica resta nel registro operazioni.
          Quando un risultato diventa ufficiale, risultato e classifiche partono da soli sui canali Discord impostati.
        </p>
      </div>
    </>
  );
}
