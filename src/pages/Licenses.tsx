import { dateRome } from "../lib/romeDate";
import { useCallback, useEffect, useState } from "react";
import type { Row } from "../components/CrudPage";
import DriverTag from "../components/DriverTag";
import { useAuth } from "../lib/auth";
import { useRows } from "../lib/options";
import { useSeasons } from "../lib/seasons";
import { supabase } from "../lib/supabase";
import Modal, { ConfirmModal } from "../components/Modal";

const KIND: Record<string, string> = {
  opening: "Saldo iniziale", decision: "Decisione dei giudici", warnings: "2 warning",
  recharge: "Ricarica", manual: "Rettifica manuale",
};

// Patente a punti (regolamento 9): saldo calcolato dai movimenti, massimo 8, a 0 sospensione per un GP e ripartenza da 3 (Tabella penalità 1.3)
export default function Licenses() {
  const { can, profile } = useAuth();
  const s = useSeasons();
  const drivers = useRows("drivers", "nickname");
  const [rows, setRows] = useState<Row[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [moves, setMoves] = useState<Row[]>([]);
  const [form, setForm] = useState<Row>({ delta: "", reason: "" });
  const [bulk, setBulk] = useState<Row[] | null>(null);   // anteprima della ricarica di inizio Season
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!s.seasonId) return;
    let alive = true;
    void supabase.rpc("licence_overview", { p_season: s.seasonId }).then(({ data, error }) => {
      if (!alive) return;
      if (error) setMsg({ ok: false, text: error.message });
      setRows((data ?? []) as Row[]);
    });
    return () => { alive = false; };
  }, [s.seasonId, tick]);

  const loadMoves = useCallback(async () => {
    if (!sel) { setMoves([]); return; }
    const { data } = await supabase.from("licence_movements").select("*").eq("driver_id", sel).order("created_at");
    setMoves((data ?? []) as Row[]);
  }, [sel, tick]);
  useEffect(() => { void loadMoves(); }, [loadMoves]);

  async function addMove() {
    const delta = Number(form.delta);
    if (!sel || !form.delta || isNaN(delta) || delta === 0) return setMsg({ ok: false, text: "Indica quanti punti aggiungere (es. 1) o togliere (es. -2)." });
    const { error } = await supabase.from("licence_movements").insert({ driver_id: sel, season_id: s.seasonId || null, delta, kind: "manual", reason: form.reason || null });
    if (error) return setMsg({ ok: false, text: error.message });
    setForm({ delta: "", reason: "" }); setTick((t) => t + 1);
  }

  // Ricarica di inizio Season (Tabella Penalità 1.3): parte da sola quando la stagione diventa attiva; da qui si controlla
  // o si completa. Il database la dà solo ai piloti ufficiali della Season precedente e mai due volte.
  async function recharge(apply: boolean) {
    const { data, error } = await supabase.rpc("licence_recharge", { p_season: s.seasonId, p_apply: apply });
    if (error) { setBulk(null); return setMsg({ ok: false, text: error.message }); }
    const todo = ((data ?? []) as Row[]).filter((x) => !x.already);
    if (!apply) {
      if (todo.length) return setBulk(todo);
      return setMsg({ ok: true, text: "Ricarica già fatta: nessun pilota deve ricevere il punto patente in questa stagione." });
    }
    setBulk(null);
    setMsg({ ok: true, text: `Ricarica fatta: ${todo.length} piloti (massimo 8 punti).` });
    setTick((t) => t + 1);
  }

  const alerts = rows.flatMap((r) => [
    ...(r.back_of_grid > 0 ? [`${r.nickname}: ${r.back_of_grid} partenz${r.back_of_grid > 1 ? "e" : "a"} dall'ultima posizione (reprimende o decisione)`] : []),
    ...(r.resets > 0 ? [`${r.nickname}: patente azzerata ${r.resets > 1 ? `${r.resets} volte` : ""} (ultima il ${dateRome(r.last_reset_at)}): sospeso per il GP successivo, ripartito da 3 punti`] : []),
  ]);
  const driverName = (id: unknown) => drivers.rows.find((d) => d.id === id)?.nickname ?? "?";

  return (
    <>
      <div className="page-head">
        <h2>Patenti a punti</h2>
        {profile?.role === "admin" && s.seasonId && <button className="btn" onClick={() => void recharge(false)}>Controlla la ricarica di inizio Season</button>}
      </div>
      <div className="filters">
        <label>Stagione
          <select value={s.seasonId} onChange={(e) => s.setSeasonId(e.target.value)}>
            {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      </div>
      <p className="small-note">Tabella penalità 1.3: 5 punti iniziali, massimo 8. A ogni nuova Season +1 a chi era pilota ufficiale nella Season precedente. A zero si salta un GP e poi si riparte da 3. Ogni 2 warning della stagione: -1 punto.</p>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
      {alerts.length > 0 && <div className="warn"><strong>Da applicare o verificare:</strong><ul>{alerts.map((a) => <li key={a}>{a}</li>)}</ul></div>}

      {bulk && (
        <ConfirmModal title="Dare il +1 di inizio Season?" danger={false} confirmLabel="Dai il +1"
          text={`Lo ricevono ${bulk.length} piloti ufficiali della Season precedente che non l'hanno ancora avuto: ${bulk.map((x) => x.nickname).join(", ")}. Nessuno supera 8 punti.`}
          onConfirm={() => void recharge(true)} onClose={() => setBulk(null)} />
      )}

      <section className="crud">
      <div className="row between"><h3>Piloti <span className="muted count">{rows.length}</span></h3></div>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Pilota</th><th>Patente</th><th>Punti persi</th><th>Warning</th><th>Reprimende</th><th>Ultime posizioni</th><th>Azzeramenti</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.driver_id}>
                <td><DriverTag name={r.nickname} /></td>
                <td>{r.balance === null ? <span className="muted">—</span> : <span className={`pp${r.balance <= 3 ? " low" : ""}`}>{r.balance} su 8</span>}</td>
                <td>{r.licence_lost || "—"}</td>
                <td>{r.warnings ? `${r.warnings}${r.warnings_pending ? " (1 in attesa del 2°)" : ""}` : "—"}</td>
                <td>{r.reprimands ? `${r.reprimands}${r.reprimands_pending ? " (1 in attesa della 2ª)" : ""}` : "—"}</td>
                <td>{r.back_of_grid || "—"}</td>
                <td>{r.resets || "—"}</td>
                <td className="actions"><button className="btn small" onClick={() => { setMsg(null); setSel(r.driver_id); }}>Movimenti</button></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={8} className="muted">Nessun dato.</td></tr>}
          </tbody>
        </table>
      </div>

      </section>

      {sel && (
        <Modal kicker="Patente a punti" title={`Movimenti di ${driverName(sel)}`} size="wide" onClose={() => setSel(null)}
          footer={<button className="btn" onClick={() => setSel(null)}>Chiudi</button>}>
          <div className="card table-wrap" style={{ marginBottom: 16 }}>
            <table>
              <thead><tr><th>Data</th><th>Tipo</th><th>Punti</th><th>Motivo</th></tr></thead>
              <tbody>
                {moves.map((m) => (
                  <tr key={m.id}>
                    <td>{new Date(m.created_at).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}</td>
                    <td>{KIND[m.kind] ?? m.kind}</td>
                    <td><strong>{m.delta > 0 ? `+${m.delta}` : m.delta}</strong></td>
                    <td className="clip" title={m.reason ?? ""}>{m.reason ?? "—"}</td>
                  </tr>
                ))}
                {moves.length === 0 && <tr><td colSpan={4} className="muted">Nessun movimento.</td></tr>}
              </tbody>
            </table>
          </div>
          {can("licenses", "create") && (
            <div className="sub-form">
              <h4 className="form-card-title">Nuova rettifica</h4>
              <div className="form-grid">
                <label>Punti da aggiungere o togliere<input type="number" value={form.delta} placeholder="es. 1 oppure -2" onChange={(e) => setForm({ ...form, delta: e.target.value })} /></label>
                <label>Motivo<input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></label>
              </div>
              {msg && !msg.ok && <p className="alert">{msg.text}</p>}
              <div className="row end" style={{ marginTop: 0 }}><button className="btn primary" onClick={() => void addMove()}>Aggiungi rettifica</button></div>
            </div>
          )}
          <p className="small-note" style={{ marginTop: 12 }}>I movimenti delle decisioni si cambiano dalla pagina Penalità (annullando la decisione); quelli dei warning si aggiornano da soli.</p>
        </Modal>
      )}
    </>
  );
}
