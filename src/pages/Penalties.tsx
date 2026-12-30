import { dateRome } from "../lib/romeDate";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Row } from "../components/CrudPage";
import DecisionForm, { describeDecision } from "../components/DecisionForm";
import { useAuth } from "../lib/auth";
import { useGame } from "../lib/game";
import { useRows } from "../lib/options";
import { buildSessionOptions } from "../lib/sessionOptions";
import { useSeasons } from "../lib/seasons";
import { supabase } from "../lib/supabase";
import { HowTo } from "../components/PhoneFold";

// Registro delle penalità: tutte le decisioni dei giudici della stagione (anche quelle senza
// segnalazione, es. assenze), con riepilogo per pilota e filtri per gara e pilota.
// Le decisioni sulle segnalazioni si prendono in Race Control; qui si controlla e si corregge il quadro d'insieme.
export default function Penalties() {
  const { can } = useAuth();
  const { game } = useGame();
  const s = useSeasons();
  const champId = s.season?.championship_id as string | undefined;
  const cats = useRows("categories", "sort_order", (q) => q.eq("championship_id", champId), champId, !!champId);
  const [categoryId, setCategoryId] = useState("");
  const cat = cats.rows.some((c) => c.id === categoryId) ? categoryId : (cats.rows[0]?.id as string | undefined) ?? "";
  const events = useRows("events", "starts_on", (q) => q.eq("season_id", s.seasonId).eq("category_id", cat).eq("kind", "race"), `${s.seasonId}:${cat}`, !!s.seasonId && !!cat);
  const eventIds = events.rows.map((e) => e.id as string);
  const sessions = useRows("sessions", "created_at", (q) => q.in("event_id", eventIds), eventIds.join(","), eventIds.length > 0);
  const drivers = useRows("drivers", "nickname");
  const reports = useRows("incident_reports", "code", (q) => q.in("event_id", eventIds), eventIds.join(","), eventIds.length > 0);
  const [rows, setRows] = useState<Row[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [adding, setAdding] = useState(false);
  const [eventId, setEventId] = useState("");
  const [fEvent, setFEvent] = useState("");
  const [fDriver, setFDriver] = useState("");
  const [msg, setMsg] = useState("");
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    if (!s.seasonId || !cat) { setRows([]); return; }
    const { data, error } = await supabase.from("decisions").select("*").eq("season_id", s.seasonId).eq("category_id", cat).order("decided_at", { ascending: false });
    if (error) setMsg(error.message);
    setRows((data ?? []) as Row[]);
  }, [s.seasonId, cat, tick]);
  useEffect(() => { void load(); }, [load]);

  const nick = (id: unknown) => drivers.rows.find((d) => d.id === id)?.nickname ?? "?";
  const ev = (id: unknown) => events.rows.find((e) => e.id === id);
  // Tutte le gare del calendario, non solo quelle con un risultato già caricato
  const sessionOptions = useMemo(() => buildSessionOptions(events.rows, sessions.rows), [sessions.rows, events.rows]);

  const matches = (r: Row) => (!fEvent || r.event_id === fEvent) && (!fDriver || r.driver_id === fDriver);
  const active = rows.filter((r) => r.status === "active" && matches(r));
  const shown = showAll ? rows.filter(matches) : active;
  const driversInRows = useMemo(() => {
    const ids = [...new Set(rows.map((r) => r.driver_id as string))];
    return ids.map((id) => ({ id, nickname: String(drivers.rows.find((d) => d.id === id)?.nickname ?? "?") }))
      .sort((a, b) => a.nickname.localeCompare(b.nickname, "it"));
  }, [rows, drivers.rows]);

  // Riepilogo per pilota: somma delle sole decisioni attive (le annullate non contano)
  const summary = useMemo(() => {
    const m = new Map<string, { id: string; n: number; secs: number; pos: number; dsq: number; lic: number; warn: number; rep: number; bog: number; pts: number }>();
    for (const r of active) {
      if (r.outcome !== "sanction") continue;
      const k = r.driver_id as string;
      const x = m.get(k) ?? { id: k, n: 0, secs: 0, pos: 0, dsq: 0, lic: 0, warn: 0, rep: 0, bog: 0, pts: 0 };
      x.n += 1;
      x.secs += Number(r.time_penalty_seconds ?? 0);
      x.pos += Number(r.position_penalty ?? 0);
      x.dsq += r.disqualified ? 1 : 0;
      x.lic += Number(r.licence_points ?? 0);
      x.warn += r.warning ? 1 : 0;
      x.rep += r.reprimand ? 1 : 0;
      x.bog += r.back_of_grid_next ? 1 : 0;
      x.pts += Number(r.standings_points ?? 0);
      m.set(k, x);
    }
    return [...m.values()].sort((a, b) => b.n - a.n || String(nick(a.id)).localeCompare(String(nick(b.id)), "it"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, drivers.rows]);

  async function toggle(d: Row) {
    const { error } = await supabase.from("decisions").update({ status: d.status === "active" ? "cancelled" : "active" }).eq("id", d.id);
    if (error) setMsg(error.message); else setTick((t) => t + 1);
  }
  const dash = (n: number, suffix = "") => (n ? `${n}${suffix}` : "—");

  return (
    <>
      <h2>Penalità{game ? ` – ${game.name}` : ""}</h2>
      <div className="filters">
        <label>Stagione
          <select value={s.seasonId} onChange={(e) => s.setSeasonId(e.target.value)}>
            {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label>Gara
          <select value={fEvent} onChange={(e) => setFEvent(e.target.value)}>
            <option value="">Tutte le gare</option>
            {events.rows.map((e) => <option key={e.id} value={e.id}>R{e.round_number ?? "?"} · {e.title}</option>)}
          </select>
        </label>
        <label>Pilota
          <select value={fDriver} onChange={(e) => setFDriver(e.target.value)}>
            <option value="">Tutti i piloti</option>
            {driversInRows.map((d) => <option key={d.id} value={d.id}>{d.nickname}</option>)}
          </select>
        </label>
        <label className="check" style={{ alignSelf: "center" }}><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />Mostra anche le annullate</label>
      </div>
      <div className="pills" role="group" aria-label="Categoria">
        {cats.rows.map((c) => <button key={c.id} className={cat === c.id ? "active" : ""} aria-pressed={cat === c.id} onClick={() => { setCategoryId(c.id); setFEvent(""); setFDriver(""); }}>{c.code}</button>)}
      </div>
      <HowTo>
        Registro di tutte le penalità della stagione, con il totale per pilota. Le decisioni sulle segnalazioni si prendono in Race Control;
        qui le controlli, le annulli o ne registri una che non nasce da una segnalazione (es. punti tolti per assenze).
        Ogni decisione aggiorna da sola risultato, classifica e patente; annullarla le riporta com'erano e resta nello storico.
      </HowTo>
      {msg && <p className="alert">{msg}</p>}

      {can("penalties", "create") && (
        <div style={{ marginBottom: 14 }}>
          <button className="btn primary" onClick={() => setAdding(true)}>+ Decisione senza segnalazione</button>
          {adding && (
            <DecisionForm title="Decisione senza segnalazione" seasonId={s.seasonId} categoryId={cat} eventId={eventId || undefined} drivers={[]} allDrivers={drivers.rows}
              sessions={sessionOptions} onCancel={() => setAdding(false)}
              onSaved={() => { setAdding(false); setTick((t) => t + 1); void sessions.reload(); }}>
              <label>Gara di riferimento (facoltativa)
                <select value={eventId} onChange={(e) => setEventId(e.target.value)}>
                  <option value="">— nessuna (es. punti tolti per assenze) —</option>
                  {events.rows.map((e) => <option key={e.id} value={e.id}>R{e.round_number} · {e.title}</option>)}
                </select>
              </label>
            </DecisionForm>
          )}
        </div>
      )}

      <section className="crud">
        <h3>Totale per pilota <span className="muted count">solo decisioni attive{fEvent ? " della gara scelta" : ""}</span></h3>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Pilota</th><th>Decisioni</th><th>Secondi</th><th>Posizioni</th><th>Squalifiche</th><th>Punti patente</th><th>Warning</th><th>Reprimende</th><th>Ultima pos.</th><th>Punti classifica</th></tr></thead>
            <tbody>
              {summary.map((x) => (
                <tr key={x.id}>
                  <td><strong>{nick(x.id)}</strong></td>
                  <td>{x.n}</td>
                  <td>{dash(x.secs, " s")}</td>
                  <td>{dash(x.pos)}</td>
                  <td>{dash(x.dsq)}</td>
                  <td>{x.lic ? `-${x.lic}` : "—"}</td>
                  <td>{dash(x.warn)}</td>
                  <td>{dash(x.rep)}</td>
                  <td>{dash(x.bog)}</td>
                  <td>{x.pts ? `${x.pts > 0 ? "+" : ""}${x.pts}` : "—"}</td>
                </tr>
              ))}
              {summary.length === 0 && <tr><td colSpan={10} className="muted">Nessuna sanzione attiva.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="crud">
        <h3>Registro delle decisioni <span className="muted count">{shown.length}</span></h3>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Data</th><th>Gara</th><th>Segnalazione</th><th>Pilota</th><th>Decisione</th><th>Motivo</th><th>Stato</th><th></th></tr></thead>
            <tbody>
              {shown.map((d) => (
                <tr key={d.id} style={d.status === "cancelled" ? { opacity: 0.55 } : undefined}>
                  <td>{dateRome(d.decided_at)}</td>
                  <td>{d.event_id ? `R${ev(d.event_id)?.round_number ?? "?"} ${ev(d.event_id)?.title ?? ""}` : "—"}</td>
                  <td>{reports.rows.find((r) => r.id === d.report_id)?.code ?? "—"}</td>
                  <td><strong>{nick(d.driver_id)}</strong></td>
                  <td>{describeDecision(d)}</td>
                  <td className="clip" title={d.reason ?? ""}>{d.reason ?? "—"}</td>
                  <td><span className={`badge${d.status === "active" ? " on" : ""}`}>{d.status === "active" ? "Attiva" : "Annullata"}</span></td>
                  <td className="actions">{can("penalties", "update") && <button className="btn small" onClick={() => void toggle(d)}>{d.status === "active" ? "Annulla" : "Riattiva"}</button>}</td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={8} className="muted">Nessuna decisione.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
