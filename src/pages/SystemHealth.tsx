import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { agoText, applyAcks, evaluate, SOURCE_LABEL, summary, type Ack, type Health, type Item, type Level, type SysEvent } from "../lib/systemHealth";

// Salute del sistema (solo amministratori): semaforo di tutto ciò che lavora in automatico.
// Dati da dsp.system_health() (migrazione 0045), colori e soglie in src/lib/systemHealth.ts.
const DOT: Record<Level, string> = { ok: "🟢", warn: "🟡", bad: "🔴", off: "⚪" };
const LABEL: Record<Level, string> = { ok: "Funziona", warn: "Da tenere d'occhio", bad: "Non funziona", off: "Spento" };
const ORDER: Record<Level, number> = { bad: 0, warn: 1, ok: 2, off: 3 };
const COLOR: Record<Level, string> = { ok: "verde", warn: "gialla", bad: "rossa", off: "spenta" };
const day = (iso: string) => new Date(iso).toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// voci rese verdi a mano (migrazione 0058); se la tabella non c'è ancora, nessuna
async function loadAcks(): Promise<Ack[]> {
  const { data, error } = await supabase.from("health_acks").select("key, level, until, note, acked_name, acked_at");
  return error || !data ? [] : (data as Ack[]);
}

// "Rendi verde": per quanto tempo e perché
function AckForm({ item, onDone }: { item: Item; onDone: (msg: string) => void }) {
  const [days, setDays] = useState(7);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function save() {
    setBusy(true); setErr("");
    const { error } = await supabase.rpc("health_ack", { p_key: item.key, p_level: item.level, p_days: days, p_note: note.trim() || null });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    onDone(days === 1 ? `«${item.title}» è verde per 1 giorno.` : `«${item.title}» è verde per ${days} giorni.`);
  }
  return (
    <div className="health-ack-form">
      <label>Per quanto tempo
        <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={1}>1 giorno</option>
          <option value={7}>7 giorni</option>
          <option value={30}>30 giorni</option>
          <option value={90}>90 giorni</option>
        </select>
      </label>
      <label>Perché (facoltativo)
        <input value={note} maxLength={300} placeholder="es. già risolto su Discord" onChange={(e) => setNote(e.target.value)} />
      </label>
      {err && <p className="alert small">{err}</p>}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn small primary" disabled={busy} onClick={() => void save()}>{busy ? "Salvo…" : "Rendi verde"}</button>
        <button className="btn small" disabled={busy} onClick={() => onDone("")}>Annulla</button>
      </div>
    </div>
  );
}

export default function SystemHealth({ go }: { go?: (page: string) => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [events, setEvents] = useState<SysEvent[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [acking, setAcking] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    setBusy(true); setErr("");
    const [{ data, error }, acks] = await Promise.all([supabase.rpc("system_health"), loadAcks()]);
    setBusy(false);
    if (error) { setErr(error.message); return; }
    const h = data as Health;
    if (!h || !Array.isArray(h.jobs)) { setErr("risposta inattesa dal database"); return; }
    setNow(Date.now());
    setItems(applyAcks(evaluate(h, Date.now()), acks, Date.now()).sort((a, b) => ORDER[a.level] - ORDER[b.level]));
    setCheckedAt(h.checked_at);
    setEvents(h.events?.recent ?? []);
  }, []);
  // si aggiorna da sola ogni minuto mentre la pagina è aperta
  useEffect(() => { void load(); const t = setInterval(() => void load(), 60_000); return () => clearInterval(t); }, [load]);

  const s = items ? summary(items) : null;
  async function unack(i: Item) {
    const { error } = await supabase.rpc("health_unack", { p_key: i.key });
    setMsg(error ? error.message : `«${i.title}» torna del suo colore.`);
    void load();
  }
  return (
    <>
      <h2>Salute del sistema</h2>
      <p className="small-note">Lo stato di ciò che lavora in automatico: sincronizzazioni, funzioni server, IA, Discord, aggiornamenti, spazio e qualità dei dati. Si aggiorna da sola ogni minuto.</p>
      <div className="row" style={{ alignItems: "center", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
        <button className="btn small" disabled={busy} onClick={() => void load()}>{busy ? "Controllo…" : "Ricontrolla"}</button>
        {checkedAt && <span className="muted small">Ultimo controllo {agoText(checkedAt, now)}</span>}
      </div>
      <p className="muted small" style={{ marginTop: -6 }}>Una voce gialla o rossa per un problema già noto o risolto fuori dall'app si può rendere verde a mano con «Rendi verde…»: resta verde fino alla scadenza scelta, ma torna rossa se nel frattempo peggiora.</p>
      {msg && <p className="ok">{msg}</p>}
      {err && <p className="alert">Non è stato possibile leggere lo stato del sistema: {err}</p>}
      {!items && !err && <p className="muted">Controllo in corso…</p>}
      {s && (
        <div className={`card health-summary lv-${s.level}`}>
          <span className="health-dot" aria-hidden="true">{DOT[s.level]}</span>
          <div>
            <strong>{s.text}</strong>
            <span className="muted small">{s.bad ? `${s.bad} non ${s.bad === 1 ? "funziona" : "funzionano"}` : ""}{s.bad && s.warn ? " · " : ""}{s.warn ? `${s.warn} da tenere d'occhio` : ""}{!s.bad && !s.warn ? "Nessun problema trovato." : ""}</span>
          </div>
        </div>
      )}
      {items && (
        <div className="health-grid">
          {items.map((i) => (
            <div key={i.key} className={`card health-item lv-${i.level}`}>
              <div className="health-head">
                <span className="health-dot" aria-hidden="true">{DOT[i.level]}</span>
                <h3>{i.title}</h3>
                <span className={`badge health-badge lv-${i.level}`}>{LABEL[i.level]}</span>
              </div>
              <p className="small" style={{ margin: "6px 0 0" }}>{i.text}</p>
              {i.advice && <p className="muted small" style={{ margin: "6px 0 0" }}>→ {i.advice}</p>}
              {i.key === "quality" && i.level === "warn" && go && <button className="btn small" style={{ marginTop: 8 }} onClick={() => go("audit")}>Apri i Controlli</button>}
              {i.manual && (
                <p className="small health-manual" style={{ margin: "8px 0 0" }}>
                  {i.manual.worse
                    ? `Era stata resa verde a mano, ma è peggiorata: ora è ${COLOR[i.level]}.`
                    : i.manual.by
                      ? `Resa verde a mano da ${i.manual.by} (era ${COLOR[i.manual.from]}) fino al ${day(i.manual.until)}.`
                      : `Resa verde a mano (era ${COLOR[i.manual.from]}) fino al ${day(i.manual.until)}.`}
                  {i.manual.note ? <> · Motivo: <em>{i.manual.note}</em></> : null}
                </p>
              )}
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                {(i.level === "warn" || i.level === "bad") && acking !== i.key && <button className="btn small" style={{ marginTop: 8 }} onClick={() => { setAcking(i.key); setMsg(""); }}>Rendi verde…</button>}
                {i.manual && <button className="btn small" style={{ marginTop: 8 }} onClick={() => void unack(i)}>Togli il verde a mano</button>}
              </div>
              {acking === i.key && <AckForm item={i} onDone={(m) => { setAcking(null); if (m) { setMsg(m); void load(); } }} />}
              {i.key === "requests" && i.text.includes("in attesa") && !i.text.startsWith("Nessuna") && go && <button className="btn small" style={{ marginTop: 8 }} onClick={() => go("registry")}>Apri Anagrafica iscritti</button>}
            </div>
          ))}
        </div>
      )}
      {items && (
        <div className="card health-events">
          <h3>Ultimi eventi delle funzioni server</h3>
          {events.length === 0 ? <p className="muted small" style={{ margin: 0 }}>Nessun evento registrato.</p> : (
            <ul>
              {events.map((e, i) => (
                <li key={`${e.at}-${i}`} className={`lv-${e.level === "error" ? "bad" : e.level === "warning" ? "warn" : "ok"}`}>
                  <span className="health-dot" aria-hidden="true">{e.level === "error" ? "🔴" : e.level === "warning" ? "🟡" : "🔵"}</span>
                  <span className="muted small ev-when">{agoText(e.at, now)}</span>
                  <span className="ev-src">{SOURCE_LABEL[e.source] ?? e.source}</span>
                  <span className="small ev-msg">{e.message}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="muted small" style={{ marginTop: 14 }}>Non sono inclusi i registri interni di Supabase né i crediti residui di Groq: per leggerli servirebbero chiavi segrete nell'app.</p>
    </>
  );
}

// Riga per la dashboard (solo amministratori): riepilogo + link alla pagina
export function SystemHealthLine({ go }: { go: (page: string) => void }) {
  const [s, setS] = useState<ReturnType<typeof summary> | null>(null);
  useEffect(() => {
    let alive = true;
    void Promise.all([supabase.rpc("system_health"), loadAcks()]).then(([{ data, error }, acks]) => {
      // risposta inattesa (es. funzione non ancora aggiornata): la riga semplicemente non compare
      if (alive && !error && data && Array.isArray((data as Health).jobs)) setS(summary(applyAcks(evaluate(data as Health), acks)));
    });
    return () => { alive = false; };
  }, []);
  if (!s) return null;
  return (
    <button className={`card health-line lv-${s.level}`} onClick={() => go("health")}>
      <span aria-hidden="true">{DOT[s.level]}</span>
      <span><strong>Sistema:</strong> {s.text.toLowerCase()}</span>
      <span className="muted small">Salute del sistema →</span>
    </button>
  );
}
