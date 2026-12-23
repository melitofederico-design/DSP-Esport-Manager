import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

// Fila delle assenze di una gara (migrazione 0054): chi segna prima l'assenza viene sostituito per primo,
// i sostituti e le wild card sono abbinati in ordine di arrivo. Stessi dati del messaggio su Discord.
export type QueueRow = {
  kind: "absent" | "offer"; pos: number; driver_id: string; nickname: string; team_name: string | null; team_color: string | null;
  role: string; at: string; in_time: boolean | null; paired_driver_id: string | null; paired_nickname: string | null; notes: string | null;
};

const when = (iso: string) => new Date(iso).toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function useQueue(eventId: string | null, tick = 0) {
  const [rows, setRows] = useState<QueueRow[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!eventId) { setRows(null); return; }
    let alive = true;
    void supabase.rpc("absence_queue_of", { p_event: eventId }).then(({ data, error }) => {
      if (!alive) return;
      if (error) { setError(error.message); setRows([]); } else { setError(""); setRows((data ?? []) as QueueRow[]); }
    });
    return () => { alive = false; };
  }, [eventId, tick]);
  return { rows, error };
}

export default function AbsenceQueue({ rows, error, myDriverId, showNotes }: { rows: QueueRow[] | null; error?: string; myDriverId?: string | null; showNotes?: boolean }) {
  if (error) return <p className="alert">{error}</p>;
  if (!rows) return <p className="muted">Caricamento…</p>;
  const absent = rows.filter((r) => r.kind === "absent");
  const offers = rows.filter((r) => r.kind === "offer");
  const me = (id: string) => (myDriverId && id === myDriverId ? { fontWeight: 700 } : undefined);
  return (
    <div className="form-grid">
      <div>
        <h4 style={{ margin: "0 0 6px" }}>Assenti <span className="muted count">{absent.length}</span></h4>
        <p className="small-note" style={{ marginTop: 0 }}>Chi segna prima l'assenza viene sostituito per primo.</p>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>#</th><th>Pilota</th><th>Segnata il</th><th>Sostituito da</th>{showNotes && <th>Note</th>}</tr></thead>
            <tbody>
              {absent.map((r) => (
                <tr key={r.driver_id} style={me(r.driver_id)}>
                  <td>{r.pos}</td>
                  <td>{r.team_color && <span className="dot" style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, background: r.team_color, marginRight: 6 }} />}
                    <strong>{r.nickname}</strong>{r.team_name ? <span className="muted"> · {r.team_name}</span> : null}</td>
                  <td>{when(r.at)}{r.in_time === false && <span className="badge off" style={{ marginLeft: 6 }}>ingiustificata (dopo le 20:00)</span>}</td>
                  <td>{r.paired_nickname ? <strong>{r.paired_nickname}</strong> : <span className="muted">cerca sostituto</span>}</td>
                  {showNotes && <td className="clip">{r.notes ?? ""}</td>}
                </tr>
              ))}
              {!absent.length && <tr><td colSpan={showNotes ? 5 : 4} className="muted">Nessun assente.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <div>
        <h4 style={{ margin: "0 0 6px" }}>Pronti a sostituire <span className="muted count">{offers.length}</span></h4>
        <p className="small-note" style={{ marginTop: 0 }}>Sostituti e wild card, in ordine di arrivo.</p>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>#</th><th>Pilota</th><th>Disponibile dal</th><th>Al posto di</th></tr></thead>
            <tbody>
              {offers.map((r) => (
                <tr key={r.driver_id} style={me(r.driver_id)}>
                  <td>{r.pos}</td>
                  <td><strong>{r.nickname}</strong> <span className="badge">{r.role === "wild_card" ? "wild card" : "sostituto"}</span></td>
                  <td>{when(r.at)}</td>
                  <td>{r.paired_nickname ? <strong>{r.paired_nickname}</strong> : <span className="muted">in riserva</span>}</td>
                </tr>
              ))}
              {!offers.length && <tr><td colSpan={4} className="muted">Nessuno per ora.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
