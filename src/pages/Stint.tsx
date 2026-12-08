import { useCallback, useEffect, useMemo, useState } from "react";
import type { Row } from "../components/CrudPage";
import DiscordPublish from "../components/DiscordPublish";
import type { Table } from "../lib/exporter";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import Modal, { ConfirmModal } from "../components/Modal";
import { useRows } from "../lib/options";
import { DEFAULTS, calcStints, fmtHms, fmtLap, parseLap, type StintParams } from "../lib/stintCalc";

// Modulo Stint: calcola quanti stint servono, quanti giri e quanto carburante, e chi guida quando.
// I numeri (tempo sul giro, consumo) si inseriscono a mano, per esempio copiandoli dal widget carburante di TinyPedal o dal gioco.
export default function Stint() {
  const { can } = useAuth();
  const canC = can("endurance", "create"), canU = can("endurance", "update"), canD = can("endurance", "delete");
  const [plans, setPlans] = useState<Row[]>([]);
  const [planId, setPlanId] = useState<string>("");     // "" = piano non salvato
  const [name, setName] = useState("Nuovo piano");
  const [eventId, setEventId] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [p, setP] = useState<StintParams>({ ...DEFAULTS });
  const [rev, setRev] = useState(0);                     // cambia quando si carica un piano: ricrea i campi
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const events = useRows("lmu_events", "week_start");
  const lmuDrivers = useRows("drivers", "nickname", (q) => q.eq("plays_lmu", true));

  const loadPlans = useCallback(async () => {
    const { data, error } = await supabase.from("lmu_stint_plans").select("*").order("updated_at", { ascending: false });
    if (error) setMsg({ ok: false, text: error.message }); else setPlans((data ?? []) as Row[]);
  }, []);
  useEffect(() => { void loadPlans(); }, [loadPlans]);

  const set = <K extends keyof StintParams>(k: K, v: StintParams[K]) => setP((x) => ({ ...x, [k]: v }));
  const num = (k: keyof StintParams) => (v: string) => { const n = Number(v.replace(",", ".")); set(k, (Number.isFinite(n) ? n : 0) as never); };
  const res = useMemo(() => calcStints(p), [p]);

  function openPlan(id: string) {
    setMsg(null); setRev((r) => r + 1);
    if (!id) { setPlanId(""); setName("Nuovo piano"); setEventId(""); setNotes(""); setP({ ...DEFAULTS }); return; }
    const r = plans.find((x) => x.id === id); if (!r) return;
    setPlanId(id); setName(r.name as string); setEventId((r.event_id as string) ?? ""); setNotes((r.notes as string) ?? "");
    setP({ ...DEFAULTS, ...((r.params as Partial<StintParams>) ?? {}) });
  }
  const [saving, setSaving] = useState<null | { asNew: boolean }>(null);
  const [askDel, setAskDel] = useState(false);
  async function save(asNew = false) {
    if (!name.trim()) return setMsg({ ok: false, text: "Dai un nome al piano." });
    const payload = { name: name.trim(), event_id: eventId || null, params: p, notes: notes.trim() || null };
    const q = planId && !asNew ? supabase.from("lmu_stint_plans").update(payload).eq("id", planId).select().single() : supabase.from("lmu_stint_plans").insert(payload).select().single();
    const { data, error } = await q;
    if (error) return setMsg({ ok: false, text: error.message });
    setPlanId((data as Row).id as string); setSaving(null); setMsg({ ok: true, text: "Piano salvato." }); void loadPlans();
  }
  async function remove() {
    setAskDel(false);
    if (!planId) return;
    const { error } = await supabase.from("lmu_stint_plans").delete().eq("id", planId);
    if (error) return setMsg({ ok: false, text: error.message });
    openPlan(""); void loadPlans();
  }

  const addDriver = (n: string) => { const v = n.trim(); if (v && !p.drivers.includes(v)) set("drivers", [...p.drivers, v]); };
  const moveDriver = (i: number, d: number) => { const a = [...p.drivers], j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; set("drivers", a); };

  const eventName = (events.rows.find((e) => e.id === eventId)?.name as string) ?? "";
  const table = useMemo<Table>(() => ({
    title: `Piano stint DSP · ${name}`,
    subtitle: `Le Mans Ultimate${eventName ? ` · ${eventName}` : ""} · ${fmtHms(p.raceMin * 60)} · ${res.stops} soste`,
    columns: ["Stint", "Pilota", "Giri", "Inizio", "Fine", `Consumo (${p.unit})`, "Sosta"],
    rows: res.stints.map((s) => [s.n, s.driver, s.laps, fmtHms(s.startSec), fmtHms(s.endSec), Math.round(s.fuel * 10) / 10, s.pitSec ? `${s.pitSec}s` : "—"]),
    colors: res.stints.map(() => null),
  }), [res, name, eventName, p.raceMin, p.unit]);

  const field = (label: string, k: keyof StintParams, unit?: string, step = "any") => (
    <label>{label}{unit ? <span className="muted small"> ({unit})</span> : null}
      <input key={`${rev}-${k}`} type="text" inputMode="decimal" defaultValue={String(p[k] as number)} disabled={!canU && !canC} onBlur={(e) => num(k)(e.target.value)} data-step={step} />
    </label>
  );

  return (
    <div>
      <div className="page-head">
        <h2>Stint</h2>
        <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
          {planId && canD && <button className="btn small danger" onClick={() => setAskDel(true)}>Elimina piano</button>}
          {planId && canC && <button className="btn small" onClick={() => { setMsg(null); setSaving({ asNew: true }); }}>Salva come nuovo</button>}
          {(planId ? canU : canC) && <button className="btn primary small" onClick={() => { setMsg(null); setSaving({ asNew: false }); }}>{planId ? "Salva modifiche" : "Salva piano"}</button>}
        </div>
      </div>
      <p className="small-note">Calcola quanti stint servono, quanti giri e quanto carburante, e chi guida quando. I valori (tempo sul giro, consumo) si copiano da TinyPedal o dal gioco: per ora si inseriscono a mano.</p>
      {msg && <div className={`notice ${msg.ok ? "ok" : "err"}`}>{msg.text}</div>}

      <div className="filters">
        <label>Piano
          <select value={planId} onChange={(e) => openPlan(e.target.value)}>
            <option value="">+ Nuovo piano (non salvato)</option>
            {plans.map((x) => <option key={x.id as string} value={x.id as string}>{x.name as string}</option>)}
          </select>
        </label>
      </div>

      {saving && (
        <Modal kicker={saving.asNew || !planId ? "Nuovo" : "Modifica"} title="Piano stint" onClose={() => setSaving(null)}
          footer={<><button className="btn" onClick={() => setSaving(null)}>Annulla</button><button className="btn primary" onClick={() => void save(saving.asNew)}>Salva</button></>}>
          <div className="form-grid">
            <label>Nome del piano *<input value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label>Evento (facoltativo)
              <select value={eventId} onChange={(e) => setEventId(e.target.value)}>
                <option value="">— nessuno —</option>
                {events.rows.map((e) => <option key={e.id as string} value={e.id as string}>{e.name as string}</option>)}
              </select>
            </label>
            <label className="wide">Note<textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="es. strategia gomme, meteo…" /></label>
          </div>
          {msg && !msg.ok && <p className="alert">{msg.text}</p>}
        </Modal>
      )}
      {askDel && <ConfirmModal title={`Eliminare il piano "${name}"?`} onConfirm={() => void remove()} onClose={() => setAskDel(false)} />}

      <div className="card panel stint-panel">
        <header className="panel-head"><h3>Gara e vettura</h3></header>
        <div className="panel-body">
        <div className="form-grid">
          {field("Durata gara", "raceMin", "minuti")}
          <label>Tempo medio sul giro <span className="muted small">(es. 3:30.5)</span>
            <input key={`${rev}-lap`} defaultValue={fmtLap(p.lapSec)} onBlur={(e) => set("lapSec", parseLap(e.target.value))} />
          </label>
          <label>Unità del consumo
            <select value={p.unit} onChange={(e) => set("unit", e.target.value as "L" | "%")}>
              <option value="L">Carburante (litri)</option>
              <option value="%">Energia virtuale (%) – Hypercar</option>
            </select>
          </label>
          {field("Consumo a giro", "perLap", p.unit)}
          {field("Serbatoio", "capacity", p.unit)}
          {field("Giri di riserva", "reserveLaps", "giri")}
          {field("Durata massima stint (0 = nessuno)", "maxStintMin", "minuti")}
        </div>
        </div>
      </div>

      <div className="card panel stint-panel">
        <header className="panel-head"><h3>Soste ai box</h3></header>
        <div className="panel-body">
        <div className="form-grid">
          {field("Tempo perso entrando e uscendo dai box", "pitLossSec", "secondi")}
          {field("Fermo alla piazzola (rifornimento + cambio pilota)", "stopSec", "secondi")}
          {field("Extra per cambio gomme", "tyreExtraSec", "secondi")}
          {field("Cambio gomme ogni N soste (0 = mai)", "tyresEvery", "soste")}
        </div>
        <label className="check" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={p.equal} onChange={(e) => set("equal", e.target.checked)} /> Stint di lunghezza uguale (stesso numero di soste, giri distribuiti)
        </label>
        </div>
      </div>

      <div className="card panel stint-panel">
        <header className="panel-head"><h3>Piloti (in ordine di guida)</h3></header>
        <div className="panel-body">
        {p.drivers.length === 0 && <p className="muted small">Nessun pilota: gli stint saranno numerati senza nome.</p>}
        {p.drivers.map((d, i) => (
          <div key={d} className="row" style={{ alignItems: "center", gap: 8, marginBottom: 6 }}>
            <span style={{ width: 22 }}>{i + 1}</span><strong style={{ flex: 1 }}>{d}</strong>
            <button className="btn small" onClick={() => moveDriver(i, -1)} aria-label="Su">▲</button>
            <button className="btn small" onClick={() => moveDriver(i, 1)} aria-label="Giù">▼</button>
            <button className="btn small danger" onClick={() => set("drivers", p.drivers.filter((x) => x !== d))} aria-label="Togli">×</button>
          </div>
        ))}
        <div className="row" style={{ flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 8 }}>
          <select value="" onChange={(e) => { addDriver(e.target.value); e.target.value = ""; }}>
            <option value="">+ Aggiungi pilota LMU…</option>
            {lmuDrivers.rows.filter((d) => !p.drivers.includes(d.nickname as string)).map((d) => <option key={d.id as string} value={d.nickname as string}>{d.nickname as string}</option>)}
          </select>
          <input id="stint-free" placeholder="oppure scrivi un nome" style={{ maxWidth: 220 }} />
          <button className="btn small" onClick={() => { const el = document.getElementById("stint-free") as HTMLInputElement; addDriver(el.value); el.value = ""; }}>Aggiungi</button>
        </div>
        <div className="form-grid" style={{ marginTop: 10 }}>{field("Massimo di guida per pilota (0 = nessun limite)", "maxDriveMin", "minuti")}</div>
        </div>
      </div>

      <div className="card panel stint-panel">
        <header className="panel-head"><h3>Risultato</h3></header>
        <div className="panel-body">
        {res.warnings.map((w) => <div key={w} className="notice err">{w}</div>)}
        {res.stints.length > 0 && (
          <>
            <div className="tiles" style={{ marginBottom: 12 }}>
              <div className="card tile"><span className="muted">Soste</span><strong style={{ fontSize: 24 }}>{res.stops}</strong></div>
              <div className="card tile"><span className="muted">Giri totali</span><strong style={{ fontSize: 24 }}>{res.totalLaps}</strong></div>
              <div className="card tile"><span className="muted">Giri per stint (max)</span><strong style={{ fontSize: 24 }}>{res.maxLapsPerStint}</strong></div>
              <div className="card tile"><span className="muted">Carburante totale</span><strong style={{ fontSize: 24 }}>{Math.round(res.totalFuel)} {p.unit}</strong></div>
              <div className="card tile"><span className="muted">Tempo ai box</span><strong style={{ fontSize: 24 }}>{fmtHms(res.pitTotalSec)}</strong></div>
              <div className="card tile"><span className="muted">Fine gara</span><strong style={{ fontSize: 24 }}>{fmtHms(res.finishSec)}</strong></div>
            </div>
            <div className="table-wrap" style={{ padding: 0 }}>
              <table>
                <thead><tr><th>Stint</th><th>Pilota</th><th>Giri</th><th>Inizio</th><th>Fine</th><th>Consumo</th><th>Sosta</th></tr></thead>
                <tbody>
                  {res.stints.map((s) => (
                    <tr key={s.n}>
                      <td data-label="Stint"><strong>{s.n}</strong></td>
                      <td data-label="Pilota">
                        <select value={p.assign[String(s.n)] ?? ""} onChange={(e) => { const a = { ...p.assign }; if (e.target.value) a[String(s.n)] = e.target.value; else delete a[String(s.n)]; set("assign", a); }}>
                          <option value="">{p.drivers.length ? `${s.driver} (automatico)` : "—"}</option>
                          {p.drivers.map((d) => <option key={d} value={d}>{d}</option>)}
                        </select>
                      </td>
                      <td data-label="Giri">{s.laps}</td>
                      <td data-label="Inizio">{fmtHms(s.startSec)}</td>
                      <td data-label="Fine">{fmtHms(s.endSec)}</td>
                      <td data-label="Consumo">{Math.round(s.fuel * 10) / 10} {p.unit}</td>
                      <td data-label="Sosta">{s.pitSec ? `${s.pitSec} s` : "arrivo"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {res.perDriver.length > 0 && p.drivers.length > 0 && (
              <p className="small-note" style={{ marginTop: 10 }}>
                Tempo di guida: {res.perDriver.map((d) => <span key={d.driver} style={{ marginRight: 14, color: d.over ? "var(--danger-text)" : undefined }}><b>{d.driver}</b> {fmtHms(d.sec)} ({d.stints} stint)</span>)}
              </p>
            )}
            {notes && <p className="small-note" style={{ marginTop: 8 }}>Note: {notes}</p>}
            {can("exports", "create") && <DiscordPublish table={table} topic="lmu" />}
          </>
        )}
        </div>
      </div>
    </div>
  );
}
