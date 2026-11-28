import { useCallback, useEffect, useMemo, useState } from "react";
import type { Row } from "./CrudPage";
import DiscordPublish from "./DiscordPublish";
import type { Table } from "../lib/exporter";
import { supabase } from "../lib/supabase";

// Piano stint di un evento Le Mans Ultimate: per ogni equipaggio, chi guida e per quanto tempo.
const hm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;

export default function LmuStints({ ev, crews, members, nick, color, canC, canU, canD, canPublish }: {
  ev: Row; crews: Row[]; members: Row[]; nick: (id: unknown) => string; color: (c?: string | null) => string;
  canC: boolean; canU: boolean; canD: boolean; canPublish: boolean;
}) {
  const [stints, setStints] = useState<Row[]>([]);
  const [err, setErr] = useState("");
  const [len, setLen] = useState<Record<string, number>>({});
  const total = ev.duration_hours ? Math.round(Number(ev.duration_hours) * 60) : 0;
  const ids = crews.map((c) => c.id as string).join(",");

  const load = useCallback(async () => {
    if (!crews.length) { setStints([]); return; }
    const { data, error } = await supabase.from("lmu_stints").select("*").in("crew_id", crews.map((c) => c.id)).order("sort_order");
    if (error) setErr(error.message); else { setErr(""); setStints((data ?? []) as Row[]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);
  useEffect(() => { void load(); }, [load]);

  const fail = (e: { message: string } | null) => { if (e) { setErr(e.message); return true; } return false; };
  const of = (c: Row) => stints.filter((s) => s.crew_id === c.id).sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
  const drv = (c: Row) => members.filter((m) => m.crew_id === c.id).sort((a, b) => Number(a.sort_order) - Number(b.sort_order));

  async function add(c: Row) {
    const list = of(c), ms = drv(c);
    const next = ms.length ? ms[list.length % ms.length].driver_id : null;
    if (!fail((await supabase.from("lmu_stints").insert({ crew_id: c.id, sort_order: list.length, driver_id: next, minutes: 60 })).error)) void load();
  }
  async function upd(s: Row, patch: Row) { if (!fail((await supabase.from("lmu_stints").update(patch).eq("id", s.id)).error)) void load(); }
  async function del(s: Row) { if (!fail((await supabase.from("lmu_stints").delete().eq("id", s.id)).error)) void load(); }
  async function generate(c: Row) {
    const ms = drv(c);
    if (!ms.length) return setErr("Aggiungi prima i piloti all'equipaggio.");
    if (!total) return setErr("Manca la durata dell'evento: impostala nell'evento (ore).");
    const each = Math.max(10, len[c.id as string] ?? 60);
    if (of(c).length && !window.confirm("Il piano di questo equipaggio verrà sostituito. Continuare?")) return;
    const rows: Row[] = [];
    let left = total, i = 0;
    while (left > 0 && i < 60) { const m = Math.min(each, left); rows.push({ crew_id: c.id, sort_order: i, driver_id: ms[i % ms.length].driver_id, minutes: m }); left -= m; i++; }
    if (fail((await supabase.from("lmu_stints").delete().eq("crew_id", c.id)).error)) return;
    if (!fail((await supabase.from("lmu_stints").insert(rows)).error)) void load();
  }

  const table = useMemo<Table>(() => {
    const rows: (string | number | null)[][] = [], colors: (string | null)[] = [];
    crews.forEach((c) => {
      let at = 0;
      stints.filter((s) => s.crew_id === c.id).sort((a, b) => Number(a.sort_order) - Number(b.sort_order)).forEach((s, i) => {
        rows.push([`${c.car_number ? `#${c.car_number} ` : ""}${c.name}`, i + 1, s.driver_id ? nick(s.driver_id) : "—", `${hm(at)} → ${hm(at + Number(s.minutes))}`, `${s.minutes} min`, (s.notes as string) ?? ""]);
        colors.push(color(c.class as string));
        at += Number(s.minutes);
      });
    });
    return { title: `Piano stint DSP · ${ev.name}`, subtitle: `Le Mans Ultimate${ev.duration_hours ? ` · ${Number(ev.duration_hours)} ore` : ""}`, columns: ["Equipaggio", "Stint", "Pilota", "Orario di gara", "Durata", "Note"], colorCol: 0, rows, colors };
  }, [crews, stints, ev, nick, color]);

  if (!crews.length) return <p className="muted">Crea prima gli equipaggi: il piano stint si fa per ogni equipaggio.</p>;
  return (
    <section>
      <p className="small-note">Per ogni equipaggio decidi chi guida e per quanto tempo. L'orario è dall'inizio della gara.{total ? ` Durata evento: ${hm(total)}.` : " Imposta la durata (ore) nell'evento per avere il controllo del totale."}</p>
      {err && <div className="notice err">{err}</div>}
      <div className="crews">
        {crews.map((c) => {
          const list = of(c), sum = list.reduce((a, s) => a + Number(s.minutes), 0);
          let at = 0;
          const diff = total ? sum - total : 0;
          return (
            <div key={c.id as string} className="card crew" style={{ borderTopColor: color(c.class as string) }}>
              <strong>{c.car_number ? `#${c.car_number} ` : ""}{c.name}</strong>
              <span className="muted small"> {c.class ?? ""}{c.slot ? ` · ${c.slot}` : ""}</span>
              {list.map((s, i) => {
                const start = at; at += Number(s.minutes);
                return (
                  <div key={s.id as string} className="row" style={{ alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                    <span style={{ width: 22 }}>{i + 1}</span>
                    <select disabled={!canU} value={(s.driver_id as string) ?? ""} onChange={(e) => void upd(s, { driver_id: e.target.value || null })}>
                      <option value="">—</option>
                      {drv(c).map((m) => <option key={m.id as string} value={m.driver_id as string}>{nick(m.driver_id)}</option>)}
                    </select>
                    <input type="number" min={5} max={600} step={5} style={{ width: 80 }} disabled={!canU} defaultValue={Number(s.minutes)}
                      onBlur={(e) => { const v = Number(e.target.value); if (v > 0 && v !== Number(s.minutes)) void upd(s, { minutes: v }); }} /> <span className="muted small">min</span>
                    <span className="muted small">{hm(start)} → {hm(at)}</span>
                    <input placeholder="Note (carburante, gomme…)" style={{ flex: 1, minWidth: 120 }} disabled={!canU} defaultValue={(s.notes as string) ?? ""}
                      onBlur={(e) => e.target.value !== ((s.notes as string) ?? "") && void upd(s, { notes: e.target.value || null })} />
                    {canD && <button className="btn small danger" onClick={() => void del(s)}>×</button>}
                  </div>
                );
              })}
              <p className="small-note" style={{ marginTop: 8 }}>
                Totale {hm(sum)}{total ? ` su ${hm(total)}` : ""}
                {diff !== 0 && <b style={{ color: "#c53030" }}> · {diff > 0 ? `${diff} min in più` : `mancano ${-diff} min`}</b>}
                {total > 0 && diff === 0 && list.length > 0 && <b style={{ color: "#1f9d55" }}> · torna</b>}
              </p>
              <div className="row" style={{ flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                {canC && <button className="btn small" onClick={() => void add(c)}>+ Stint</button>}
                {canC && canU && (
                  <>
                    <span className="muted small">Genera turni da</span>
                    <input type="number" min={10} step={5} style={{ width: 70 }} value={len[c.id as string] ?? 60} onChange={(e) => setLen({ ...len, [c.id as string]: Number(e.target.value) })} />
                    <span className="muted small">min a rotazione</span>
                    <button className="btn small" onClick={() => void generate(c)}>Genera</button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {canPublish && table.rows.length > 0 && <DiscordPublish table={table} topic="lmu" />}
    </section>
  );
}
