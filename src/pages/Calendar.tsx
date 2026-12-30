import { useEffect, useState } from "react";
import CalendarFeed from "../components/CalendarFeed";
import CrudPage from "../components/CrudPage";
import { dayDate, EventStatus, isPast, nextEventId, whenText } from "../components/EventBits";
import { useAuth } from "../lib/auth";
import { useGame } from "../lib/game";
import { labelOf, nameOf, useRows } from "../lib/options";
import { useSeasons } from "../lib/seasons";
import { supabase } from "../lib/supabase";
import { openLink } from "../lib/twitch";

const KINDS = [
  { value: "race", label: "Gara" },
  { value: "test", label: "Test" },
  { value: "break", label: "Pausa" },
  { value: "show", label: "Show / diretta" },
  { value: "other", label: "Altro" },
];
const EVENT_STATUS = [
  { value: "scheduled", label: "In programma" },
  { value: "completed", label: "Disputato" },
  { value: "postponed", label: "Rinviato" },
  { value: "cancelled", label: "Annullato" },
];

export default function Calendar() {
  const { game } = useGame();
  const { can } = useAuth();
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState(0);          // ricarica gli eventi dopo "Disputato"
  const [marking, setMarking] = useState("");
  const [markErr, setMarkErr] = useState("");
  const canMark = can("calendar", "update");
  // Segna un evento come disputato con un tocco (prima bisognava aprire la modifica e cambiare lo stato).
  // Le gare diventano "Disputato" anche da sole quando il risultato della gara è ufficiale.
  async function markDone(id: string) {
    setMarking(id); setMarkErr("");
    const { error } = await supabase.from("events").update({ status: "completed" }).eq("id", id);
    setMarking("");
    if (error) setMarkErr(`Non è stato possibile segnare l'evento come disputato: ${error.message}`);
    else setDone((d) => d + 1);
  }
  const [categoryId, setCategoryId] = useState("");
  const s = useSeasons();
  const champId = s.season?.championship_id as string | undefined;
  const cats = useRows("categories", "sort_order", (q) => q.eq("championship_id", champId), champId, !!champId);
  const circuits = useRows("circuits", "name", undefined, tick);
  const [twitchLogin, setTwitchLogin] = useState("");
  useEffect(() => { supabase.from("twitch_settings").select("channel_login").eq("id", 1).maybeSingle().then(({ data }) => setTwitchLogin((data?.channel_login as string) ?? "")); }, []);
  const cat = cats.rows.some((c) => c.id === categoryId) ? categoryId : "";
  // eventi della stagione: servono a evidenziare il prossimo (stesso filtro della tabella)
  const evs = useRows("events", "starts_on", (q) => (cat ? q.eq("season_id", s.seasonId).or(`category_id.eq.${cat},category_id.is.null`) : q.eq("season_id", s.seasonId)),
    `${s.seasonId}:${cat}:${done}`, !!s.seasonId);
  const nextId = nextEventId(evs.rows);
  const next = evs.rows.find((e) => e.id === nextId);

  return (
    <>
      <h2>Calendario ed eventi{game ? ` – ${game.name}` : ""}</h2>
      <div className="filters">
        <label>Stagione
          <select value={s.seasonId} onChange={(e) => s.setSeasonId(e.target.value)}>
            {s.options.length === 0 && <option value="">— nessuna stagione —</option>}
            {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      </div>
      <div className="pills" role="group" aria-label="Categoria">
        <button className={cat === "" ? "active" : ""} aria-pressed={cat === ""} onClick={() => setCategoryId("")}>Tutte</button>
        {cats.rows.map((c) => (
          <button key={c.id} className={cat === c.id ? "active" : ""} aria-pressed={cat === c.id} onClick={() => setCategoryId(c.id)}>{c.code}</button>
        ))}
      </div>
      {next && (
        <div className="card next-event">
          <span className="next-event-kicker">Prossimo evento · {whenText(next.starts_on)}</span>
          <strong className="next-event-title">{next.round_number ? `R${next.round_number} · ` : ""}{String(next.title)}{next.has_sprint ? " + Sprint" : ""}</strong>
          <span className="muted">{dayDate(next.starts_on, next.ends_on)}{next.start_time ? ` · ${String(next.start_time).slice(0, 5)}` : ""}{next.circuit_id ? ` · ${nameOf(circuits.rows, next.circuit_id)}` : ""}{next.category_id ? ` · ${nameOf(cats.rows, next.category_id, "code")}` : ""}</span>
        </div>
      )}
      {markErr && <p className="alert">{markErr}</p>}
      <CalendarFeed scopes={[...cats.rows.map((c) => ({ code: String(c.code).toLowerCase(), label: `Solo ${c.code}` })), { code: "tutto", label: "Tutto DSP (F1, F2 e Le Mans Ultimate)" }]} />
      <CrudPage
        title="Eventi" table="events" module="calendar" orderBy="starts_on" newLabel="Nuovo evento"
        ready={!!s.seasonId} reloadKey={`${s.seasonId}:${cat}:${done}`}
        rowClass={(r) => (r.id === nextId ? "row-next" : isPast(r) || r.status === "cancelled" ? "row-past" : undefined)}
        scope={(q) => (cat ? q.eq("season_id", s.seasonId).or(`category_id.eq.${cat},category_id.is.null`) : q.eq("season_id", s.seasonId))}
        defaults={{ season_id: s.seasonId, category_id: cat || undefined, kind: "race", status: "scheduled", start_time: s.season?.race_start_time ?? undefined }}
        fields={[
          { key: "title", label: "Titolo", required: true },
          { key: "kind", label: "Tipo", type: "select", options: KINDS, required: true },
          { key: "round_number", label: "Round (numero)", type: "number" },
          { key: "has_sprint", label: "Weekend con Sprint Race", type: "checkbox" },
          { key: "category_id", label: "Categoria", type: "select", options: cats.rows.map((c) => ({ value: c.id, label: `${c.code} – ${c.name}` })), emptyLabel: "Tutte le categorie" },
          { key: "circuit_id", label: "Circuito", type: "select", options: circuits.rows.map((c) => ({ value: c.id, label: c.name })), emptyLabel: "— nessuno —" },
          { key: "starts_on", label: "Data (o inizio)", type: "date", required: true },
          { key: "ends_on", label: "Fine (solo se dura più giorni)", type: "date" },
          { key: "start_time", label: "Orario (ora italiana)", type: "time" },
          { key: "status", label: "Stato", type: "select", options: EVENT_STATUS, required: true },
          { key: "stream_url", label: "Link diretta (vuoto = canale DSP Live TV)", help: "Inizia con https://" },
          { key: "vod_url", label: "Link video registrato", help: "Si compila da solo a fine diretta; si può correggere" },
          { key: "notes", label: "Note", type: "textarea" },
        ]}
        columns={[
          { key: "starts_on", label: "Data", render: (r) => <span className="nowrap">{dayDate(r.starts_on, r.ends_on)}</span> },
          { key: "start_time", label: "Ora", render: (r) => (r.start_time ? String(r.start_time).slice(0, 5) : "—") },
          { key: "round_number", label: "Round", render: (r) => (r.round_number ? <span className="badge">R{r.round_number}</span> : "—") },
          { key: "title", label: "Evento", render: (r) => <span className="cell-group">{r.title}{r.has_sprint && <span className="badge on sprint">Sprint</span>}{r.id === nextId && <span className="badge info sprint">Prossimo</span>}</span> },
          { key: "circuit_id", label: "Circuito", render: (r) => nameOf(circuits.rows, r.circuit_id) },
          { key: "kind", label: "Tipo", render: (r) => labelOf(KINDS, r.kind) },
          { key: "category_id", label: "Categoria", render: (r) => (r.category_id ? <span className="badge on">{nameOf(cats.rows, r.category_id, "code")}</span> : <span className="muted">Tutte</span>) },
          { key: "status", label: "Stato", render: (r) => {
            const open = r.status === "scheduled" || r.status === "postponed";
            const late = open && isPast(r);   // passato ma ancora "in programma": va aggiornato
            return (
              <span className="status-cell">
                {late ? <span className="badge warning" title="La data è passata: segnalo come disputato, rinviato o annullato">! Da aggiornare</span> : <EventStatus status={r.status as string} />}
                {canMark && open && <button className="btn small" disabled={marking === r.id} title="Segna l'evento come disputato" onClick={() => void markDone(r.id as string)}>{marking === r.id ? "…" : "✓ Disputato"}</button>}
              </span>
            );
          } },
          { key: "vod_url", label: "Twitch", render: (r) => (
            r.vod_url ? <button className="btn small" onClick={() => void openLink(r.vod_url)}>▶ Video</button>
            : r.kind === "race" && r.status === "scheduled" && (r.stream_url || twitchLogin)
              ? <button className="btn small" onClick={() => void openLink(r.stream_url || `https://www.twitch.tv/${twitchLogin}`)}>● Diretta</button>
              : "—") },
        ]}
      />
      <CrudPage
        title="Circuiti" table="circuits" module="calendar" orderBy="name" newLabel="Nuovo circuito"
        onChanged={() => setTick((t) => t + 1)}
        fields={[
          { key: "name", label: "Nome", required: true },
          { key: "country", label: "Paese" },
          { key: "race_laps", label: "Giri della gara vera", type: "number", help: "Giri del Gran Premio reale: da qui l'app calcola i giri delle gare del campionato (es. 50% → metà, per eccesso). Per i circuiti F1 noti (anche quelli degli anni passati) si compila da solo al salvataggio." },
          { key: "notes", label: "Note", type: "textarea" },
        ]}
        columns={[
          { key: "name", label: "Nome" },
          { key: "country", label: "Paese" },
          { key: "race_laps", label: "Giri gara vera" },
        ]}
      />
    </>
  );
}
