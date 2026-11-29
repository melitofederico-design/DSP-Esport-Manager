import { useCallback, useEffect, useMemo, useState } from "react";
import type { Row } from "./CrudPage";
import DiscordPublish from "./DiscordPublish";
import type { Table } from "../lib/exporter";
import { supabase } from "../lib/supabase";
import Modal, { ConfirmModal } from "./Modal";

// Albo d'oro Le Mans Ultimate: i migliori piazzamenti DSP negli special events (inseriti dallo staff).
const empty = (): Row => ({ id: "", year: new Date().getFullYear(), event_name: "", class: "", class_position: "", overall_position: "", crew_name: "", car_number: "", car_model: "", drivers: "", notes: "" });
const medal = (p: unknown) => (p === 1 ? "🥇" : p === 2 ? "🥈" : p === 3 ? "🥉" : "");

export default function LmuHonours({ canC, canU, canD, canPublish, color }: { canC: boolean; canU: boolean; canD: boolean; canPublish: boolean; color: (c?: string | null) => string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [form, setForm] = useState<Row | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await supabase.from("lmu_honours").select("*").order("year", { ascending: false }).order("class_position", { ascending: true, nullsFirst: false });
    if (error) setErr(error.message); else { setErr(""); setRows((data ?? []) as Row[]); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const num = (v: unknown) => (v === "" || v === null || v === undefined ? null : Number(v));
  async function save() {
    if (!form) return;
    if (!String(form.event_name).trim()) return setErr("Scrivi il nome dell'evento.");
    const payload = {
      year: Number(form.year), event_name: String(form.event_name).trim(), class: String(form.class || "").trim() || null,
      class_position: num(form.class_position), overall_position: num(form.overall_position),
      crew_name: String(form.crew_name || "").trim() || null, car_number: String(form.car_number || "").trim() || null,
      car_model: String(form.car_model || "").trim() || null,
      driver_names: String(form.drivers || "").split(",").map((x) => x.trim()).filter(Boolean),
      notes: String(form.notes || "").trim() || null,
    };
    const q = form.id ? supabase.from("lmu_honours").update(payload).eq("id", form.id) : supabase.from("lmu_honours").insert(payload);
    const { error } = await q;
    if (error) return setErr(error.message);
    setForm(null); void load();
  }
  const [toDel, setToDel] = useState<Row | null>(null);
  async function del(r: Row) {
    setToDel(null);
    const { error } = await supabase.from("lmu_honours").delete().eq("id", r.id);
    if (error) setErr(error.message); else void load();
  }

  const table = useMemo<Table>(() => ({
    title: "Albo d'oro DSP · Le Mans Ultimate", subtitle: "Migliori piazzamenti negli special events",
    columns: ["Anno", "Evento", "Classe", "Pos. classe", "Pos. assoluta", "Equipaggio", "Piloti"], colorCol: 2, posCol: 3,
    rows: rows.map((r) => [r.year as number, r.event_name as string, (r.class as string) ?? "", (r.class_position as number) ?? "", (r.overall_position as number) ?? "", `${r.car_number ? `#${r.car_number} ` : ""}${r.crew_name ?? ""}`.trim(), ((r.driver_names as string[]) ?? []).join(" · ")]),
    colors: rows.map((r) => color(r.class as string)),
  }), [rows, color]);

  const set = (k: string, v: unknown) => setForm((f) => ({ ...(f as Row), [k]: v }));
  return (
    <section className="crud">
      <div className="row between"><h3>Albo d'oro Le Mans Ultimate <span className="muted count">{rows.length}</span></h3>
        {canC && <button className="btn primary small" onClick={() => { setErr(""); setForm(empty()); }}>+ Nuovo piazzamento</button>}</div>
      <p className="small-note">I migliori piazzamenti di DSP negli special events, inseriti dallo staff.</p>
      {err && <div className="notice err">{err}</div>}
      {rows.length === 0 && <p className="muted">Ancora nessun piazzamento inserito.</p>}
      <div className="lmu-events">
        {rows.map((r) => (
          <div key={r.id as string} className="card lmu-event">
            <div className="lmu-event-main">
              <span className="class-tag" style={{ background: color(r.class as string) }}>{(r.class as string) || "—"}</span>
              <strong>{medal(r.class_position)} {r.event_name as string} · {r.year as number}</strong>
              <span className="muted small">
                {r.class_position ? `${r.class_position}° di classe` : ""}{r.overall_position ? ` · ${r.overall_position}° assoluto` : ""}
              </span>
              <span className="small">{r.car_number ? `#${r.car_number} ` : ""}{r.crew_name as string}{r.car_model ? ` · ${r.car_model}` : ""}</span>
              <span className="small">{((r.driver_names as string[]) ?? []).join(" · ")}</span>
              {r.notes ? <span className="muted small">{r.notes as string}</span> : null}
              {(canU || canD) && (
                <span className="row" style={{ gap: 8 }}>
                  {canU && <button className="btn small" onClick={() => { setErr(""); setForm({ ...r, drivers: ((r.driver_names as string[]) ?? []).join(", "), class_position: r.class_position ?? "", overall_position: r.overall_position ?? "" }); }}>Modifica</button>}
                  {canD && <button className="btn small danger" onClick={() => setToDel(r)}>Elimina</button>}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
      {form && (
        <Modal kicker={form.id ? "Modifica" : "Nuovo"} title="Piazzamento nell'albo d'oro" onClose={() => setForm(null)}
          footer={<>
            <button className="btn" onClick={() => setForm(null)}>Annulla</button>
            <button className="btn primary" onClick={() => void save()}>Salva</button>
          </>}>
          <div className="form-grid">
            <label>Anno<input type="number" value={form.year as number} onChange={(e) => set("year", e.target.value)} /></label>
            <label>Evento *<input value={form.event_name as string} onChange={(e) => set("event_name", e.target.value)} placeholder="es. 6 Hours Monza" /></label>
            <label>Classe<input value={form.class as string} onChange={(e) => set("class", e.target.value)} placeholder="Hypercar, LMGT3…" /></label>
            <label>Posizione di classe<input type="number" min={1} value={form.class_position as number} onChange={(e) => set("class_position", e.target.value)} /></label>
            <label>Posizione assoluta<input type="number" min={1} value={form.overall_position as number} onChange={(e) => set("overall_position", e.target.value)} /></label>
            <label>Equipaggio<input value={form.crew_name as string} onChange={(e) => set("crew_name", e.target.value)} /></label>
            <label>N° vettura<input value={form.car_number as string} onChange={(e) => set("car_number", e.target.value)} /></label>
            <label>Vettura<input value={form.car_model as string} onChange={(e) => set("car_model", e.target.value)} /></label>
            <label className="wide">Piloti (separati da virgola)<input value={form.drivers as string} onChange={(e) => set("drivers", e.target.value)} /></label>
            <label className="wide">Note<input value={form.notes as string} onChange={(e) => set("notes", e.target.value)} /></label>
          </div>
          {err && <p className="alert">{err}</p>}
        </Modal>
      )}
      {toDel && <ConfirmModal title={`Eliminare "${toDel.event_name} ${toDel.year}" dall'albo?`} onConfirm={() => void del(toDel)} onClose={() => setToDel(null)} />}
      {canPublish && rows.length > 0 && <DiscordPublish table={table} topic="lmu" />}
    </section>
  );
}
