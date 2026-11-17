import { useEffect, useState } from "react";
import type { Row } from "../components/CrudPage";
import TrackOutline from "../components/TrackOutline";
import TwitchStatus from "../components/TwitchStatus";
import { useAuth } from "../lib/auth";
import { useGame } from "../lib/game";
import { itDate } from "../lib/options";
import { supabase } from "../lib/supabase";

export default function Dashboard() {
  const { profile, can } = useAuth();
  const { game } = useGame();
  const isLmu = game?.code === "lmu";
  const [next, setNext] = useState<Row | null>(null);
  const [lmu, setLmu] = useState<Row[]>([]);
  useEffect(() => {
    if (!can("endurance", "view")) return;
    void (async () => {
      const from = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
      const { data: ev } = await supabase.from("lmu_events").select("*").eq("status", "scheduled").gte("week_start", from).order("week_start").limit(2);
      const rows = (ev ?? []) as Row[];
      if (!rows.length) return setLmu([]);
      const ids = rows.map((e) => e.id);
      const [{ data: at }, { data: cr }] = await Promise.all([
        supabase.from("lmu_attendance").select("event_id, status").in("event_id", ids),
        supabase.from("lmu_crews").select("event_id").in("event_id", ids),
      ]);
      setLmu(rows.map((e) => ({
        ...e,
        yes: ((at ?? []) as Row[]).filter((a) => a.event_id === e.id && a.status === "yes").length,
        maybe: ((at ?? []) as Row[]).filter((a) => a.event_id === e.id && a.status === "maybe").length,
        crews: ((cr ?? []) as Row[]).filter((c) => c.event_id === e.id).length,
      })));
    })();
  }, [can]);
  useEffect(() => {
    if (!can("calendar", "view")) return;
    supabase.rpc("twitch_next_race").then(({ data }) => setNext(((data ?? []) as Row[])[0] ?? null));
  }, [can]);

  return (
    <>
      <h2>Ciao{profile?.display_name ? `, ${profile.display_name}` : ""}</h2>
      <div className="grid twitch-grid">
        <TwitchStatus compact />
        {!isLmu && can("calendar", "view") && (
          <div className="card race-tile">
            <h3>Prossima gara</h3>
            {next ? (
              <>
                <div className="race-tile-body">
                  <div>
                    <p><strong>{next.categoria} · R{next.round_number} {next.gp}</strong></p>
                    <p className="muted small">{itDate(next.starts_on)}{next.start_time ? ` · ore ${String(next.start_time).slice(0, 5)}` : ""}{next.circuito ? ` · ${next.circuito}` : ""}</p>
                  </div>
                  <TrackOutline names={[next.circuito as string, next.gp as string]} />
                </div>
              </>
            ) : <p className="muted">Nessuna gara in programma.</p>}
          </div>
        )}
        {isLmu && lmu.length === 0 && <div className="card"><h3>Special events</h3><p className="muted">Nessun evento in programma.</p></div>}
        {isLmu && lmu.map((e) => (
          <div key={e.id} className="card lmu-dash race-tile">
            <span className="muted small">Le Mans Ultimate · special event</span>
            <div className="race-tile-body">
              <div>
                <h3>{e.name}</h3>
                <p className="muted small">{e.race_day ? itDate(e.race_day) : `Settimana del ${itDate(e.week_start)}`}{(e.slots ?? []).length ? ` · ${e.slots.join(", ")}` : " · orari non ancora pubblicati"}</p>
                <p><strong>{e.yes}</strong> ci sono · <strong>{e.maybe}</strong> forse · <strong>{e.crews}</strong> equipaggi</p>
              </div>
              <TrackOutline names={[e.track as string, e.name as string]} />
            </div>
          </div>
        ))}
        <div className="card stat"><span className="muted">Ruolo</span><strong>{profile?.role === "admin" ? "Amministratore" : "Collaboratore"}</strong></div>
      </div>
      <div className="card">
        <h3>Promemoria</h3>
        <p className="muted">
          Gli amministratori possono modificare a mano qualsiasi dato; ogni modifica resta nel registro operazioni.
          {isLmu ? "Presenze ed equipaggi si pubblicano su Discord dalla pagina Special events."
            : "Quando un risultato diventa ufficiale, risultato e classifiche partono da soli sui canali Discord impostati."}
        </p>
      </div>
    </>
  );
}
