import { useCallback, useEffect, useMemo, useState } from "react";
import DriverTag from "../components/DriverTag";
import type { Row } from "../components/CrudPage";
import { useAuth } from "../lib/auth";
import { useGame } from "../lib/game";
import { parseGap } from "../lib/gap";
import { itDate, useRows } from "../lib/options";
import { useSeasons } from "../lib/seasons";
import { supabase } from "../lib/supabase";

const ROLES = [
  { value: "official", label: "Pilota ufficiale" },
  { value: "wild_card", label: "Wild card" },
  { value: "substitute", label: "Sostituto" },
];
const STATUSES = [
  { value: "classified", label: "Classificato" },
  { value: "dnf", label: "Ritirato (DNF)" },
  { value: "dnp", label: "Non partito (DNP)" },
  { value: "dsq", label: "Squalificato (DSQ)" },
];
const ADJ = [
  { value: "time_penalty", label: "Penalità in secondi" },
  { value: "points", label: "Punti tolti o aggiunti" },
  { value: "disqualification", label: "Squalifica" },
];

type Line = {
  id?: string; version?: number; driver_id: string; team_id: string; role: string;
  gap_text: string; grid: string; pits: string; game_penalty: string; png_points: string; notes: string;
};

const emptyLine = (): Line => ({ driver_id: "", team_id: "", role: "official", gap_text: "", grid: "", pits: "", game_penalty: "", png_points: "", notes: "" });
const num = (v: string): number | null => (v.trim() === "" || isNaN(Number(v)) ? null : Number(v));

export default function Results() {
  const { can } = useAuth();
  const { game } = useGame();
  const gid = game?.id;
  const s = useSeasons();
  const champId = s.season?.championship_id as string | undefined;
  const cats = useRows("categories", "sort_order", (q) => q.eq("championship_id", champId), champId, !!champId);
  const [categoryId, setCategoryId] = useState("");
  const cat = cats.rows.some((c) => c.id === categoryId) ? categoryId : (cats.rows[0]?.id as string | undefined) ?? "";
  const events = useRows("events", "starts_on", (q) => q.eq("season_id", s.seasonId).eq("category_id", cat).eq("kind", "race"), `${s.seasonId}:${cat}`, !!s.seasonId && !!cat);
  const drivers = useRows("drivers", "nickname");
  const teams = useRows("teams", "name", (q) => q.eq("game_id", gid), gid, !!gid);
  const entries = useRows("entries", "race_number", (q) => q.eq("season_id", s.seasonId).eq("category_id", cat), `${s.seasonId}:${cat}`, !!s.seasonId && !!cat);

  const [eventId, setEventId] = useState("");
  const event = events.rows.find((e) => e.id === eventId) ?? null;
  const [kind, setKind] = useState<"race" | "sprint">("race");
  const [session, setSession] = useState<Row | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [meta, setMeta] = useState<Row>({});
  const [classif, setClassif] = useState<Row[]>([]);
  const [adjs, setAdjs] = useState<Row[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [adjForm, setAdjForm] = useState<Row>({ result_id: "", kind: "time_penalty", seconds: "", points: "", reason: "" });

  useEffect(() => {
    if (!events.rows.some((e) => e.id === eventId)) {
      const past = events.rows.filter((e) => e.status === "completed");
      setEventId(((past[past.length - 1] ?? events.rows[0])?.id as string) ?? "");
    }
  }, [events.rows, eventId]);
  useEffect(() => { if (kind === "sprint" && event && !event.has_sprint) setKind("race"); }, [event, kind]);

  const load = useCallback(async () => {
    setMsg(null);
    if (!eventId) { setSession(null); setLines([]); setClassif([]); setAdjs([]); return; }
    const { data: ss } = await supabase.from("sessions").select("*").eq("event_id", eventId).eq("kind", kind).maybeSingle();
    setSession(ss ?? null);
    setMeta(ss ?? {});
    if (!ss) { setLines([]); setClassif([]); setAdjs([]); return; }
    const [{ data: rs }, { data: cl }] = await Promise.all([
      supabase.from("results").select("*").eq("session_id", ss.id).order("finish_order"),
      supabase.rpc("session_classification", { p_session: ss.id }),
    ]);
    const res = (rs ?? []) as Row[];
    setLines(res.map((r) => ({
      id: r.id, version: r.version, driver_id: r.driver_id, team_id: r.team_id ?? "", role: r.role,
      gap_text: r.gap_text ?? "", grid: r.grid?.toString() ?? "", pits: r.pits?.toString() ?? "",
      game_penalty: r.game_penalty ?? "", png_points: r.png_points?.toString() ?? "", notes: r.notes ?? "",
    })));
    setClassif((cl ?? []) as Row[]);
    if (res.length) {
      const { data: ad } = await supabase.from("result_adjustments").select("*").in("result_id", res.map((r) => r.id)).order("created_at");
      setAdjs((ad ?? []) as Row[]);
    } else setAdjs([]);
  }, [eventId, kind]);
  useEffect(() => { void load(); }, [load]);

  const driverName = (id: unknown) => drivers.rows.find((d) => d.id === id)?.nickname ?? "?";
  const team = (id: unknown) => teams.rows.find((t) => t.id === id);
  const official = session?.status === "official";
  const canEdit = official ? can("results", "approve") : can("results", session ? "update" : "create");

  // Avvisi (non bloccanti) sulle righe in modifica
  const warnings = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    lines.forEach((l, i) => {
      if (!l.driver_id) { out.push(`Riga ${i + 1}: manca il pilota.`); return; }
      if (seen.has(l.driver_id)) out.push(`${driverName(l.driver_id)} compare due volte.`);
      seen.add(l.driver_id);
      if (l.gap_text && !parseGap(l.gap_text, i === 0)) out.push(`Riga ${i + 1}: distacco "${l.gap_text}" non riconosciuto.`);
      const e = entries.rows.find((x) => x.driver_id === l.driver_id);
      if (l.role !== "substitute" && !e) out.push(`${driverName(l.driver_id)} non è iscritto in questa categoria: è un sostituto o una wild card?`);
      if (l.role === "official" && e && l.team_id && e.team_id && e.team_id !== l.team_id) out.push(`${driverName(l.driver_id)} corre con un team diverso dal suo: controlla il titolo.`);
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, entries.rows, drivers.rows]);

  async function createSession() {
    if (!event) return;
    setBusy(true);
    const { data, error } = await supabase.from("sessions").insert({ event_id: event.id, kind }).select("*").single();
    if (error) { setBusy(false); return setMsg({ ok: false, text: error.message }); }
    // Precompila con gli iscritti della categoria: si riordinano e si correggono dopo
    const pre = entries.rows.filter((e) => e.driver_id && e.status === "active")
      .map((e, i) => ({ session_id: data.id, finish_order: i + 1, driver_id: e.driver_id, team_id: e.team_id, role: e.role === "wild_card" ? "wild_card" : "official", status: "dnp", gap_text: "DNP" }));
    if (pre.length) {
      const r = await supabase.from("results").insert(pre);
      if (r.error) setMsg({ ok: false, text: r.error.message });
    }
    setBusy(false);
    await load();
  }

  function move(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= lines.length) return;
    const n = [...lines];
    [n[i], n[j]] = [n[j], n[i]];
    setLines(n);
  }
  const setLine = (i: number, patch: Partial<Line>) => setLines(lines.map((l, k) => (k === i ? { ...l, ...patch } : l)));

  async function save() {
    if (!session) return;
    if (lines.some((l) => !l.driver_id)) return setMsg({ ok: false, text: "Ogni riga deve avere un pilota (o eliminala)." });
    setBusy(true);
    setMsg(null);
    try {
      const sm = await supabase.from("sessions").update({
        pole_driver_id: meta.pole_driver_id || null, pole_time: meta.pole_time || null,
        fastest_lap_driver_id: meta.fastest_lap_driver_id || null, fastest_lap_time: meta.fastest_lap_time || null,
        driver_of_the_race_id: meta.driver_of_the_race_id || null, winner_time: meta.winner_time || null, notes: meta.notes || null,
      }).eq("id", session.id).eq("version", session.version).select("id");
      if (sm.error) throw new Error(sm.error.message);
      if (!sm.data?.length) throw new Error("Il risultato è stato modificato da un altro utente: ricarica la pagina.");

      const { data: current } = await supabase.from("results").select("id").eq("session_id", session.id);
      const keep = new Set(lines.filter((l) => l.id).map((l) => l.id));
      const removed = ((current ?? []) as Row[]).filter((r) => !keep.has(r.id)).map((r) => r.id);
      if (removed.length) {
        const d = await supabase.from("results").delete().in("id", removed);
        if (d.error) throw new Error(d.error.message);
      }
      // Ordini temporanei alti per evitare conflitti durante il riordino
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        const g = parseGap(l.gap_text, i === 0);
        const row = {
          session_id: session.id, finish_order: i + 1, driver_id: l.driver_id, team_id: l.team_id || null, role: l.role,
          status: g?.status ?? "classified", gap_ms: g?.gapMs ?? null, laps_behind: g?.lapsBehind ?? 0, gap_text: l.gap_text || null,
          grid: num(l.grid), pits: num(l.pits), game_penalty: l.game_penalty || null, png_points: num(l.png_points), notes: l.notes || null,
        };
        const r = l.id ? await supabase.from("results").update(row).eq("id", l.id) : await supabase.from("results").insert(row);
        if (r.error) throw new Error(`Riga ${i + 1} (${driverName(l.driver_id)}): ${r.error.message}`);
      }
      setMsg({ ok: true, text: "Risultato salvato. Classifica ricalcolata." });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function setOfficial(v: boolean) {
    if (!session) return;
    const r = await supabase.from("sessions").update({ status: v ? "official" : "provisional" }).eq("id", session.id).select("id");
    if (r.error) return setMsg({ ok: false, text: r.error.message });
    await load();
  }

  async function addAdj() {
    if (!adjForm.result_id) return setMsg({ ok: false, text: "Scegli il pilota a cui si riferisce la decisione." });
    const row = {
      result_id: adjForm.result_id, kind: adjForm.kind, reason: adjForm.reason || null,
      seconds: adjForm.kind === "time_penalty" ? num(String(adjForm.seconds)) : null,
      points: adjForm.kind === "points" ? num(String(adjForm.points)) : null,
    };
    if (row.kind === "time_penalty" && row.seconds === null) return setMsg({ ok: false, text: "Indica i secondi." });
    if (row.kind === "points" && row.points === null) return setMsg({ ok: false, text: "Indica i punti (negativi per toglierli)." });
    const r = await supabase.from("result_adjustments").insert(row);
    if (r.error) return setMsg({ ok: false, text: r.error.message });
    setAdjForm({ result_id: "", kind: "time_penalty", seconds: "", points: "", reason: "" });
    await load();
  }
  async function toggleAdj(a: Row) {
    const r = await supabase.from("result_adjustments").update({ active: !a.active }).eq("id", a.id).select("id");
    if (r.error) return setMsg({ ok: false, text: r.error.message });
    await load();
  }

  const mismatch = classif.filter((c) => c.png_points !== null && c.png_points !== c.points && c.adjustment_points === 0 && c.penalty_seconds === 0 && c.status !== "dsq");
  const lineOptions = lines.map((l) => ({ id: l.id, name: driverName(l.driver_id) })).filter((x) => x.id);

  return (
    <>
      <h2>Risultati{game ? ` – ${game.name}` : ""}</h2>
      <div className="filters">
        <label>Stagione
          <select value={s.seasonId} onChange={(e) => s.setSeasonId(e.target.value)}>
            {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label>Gara
          <select value={eventId} onChange={(e) => setEventId(e.target.value)}>
            {events.rows.length === 0 && <option value="">— nessuna gara —</option>}
            {events.rows.map((e) => <option key={e.id} value={e.id}>R{e.round_number ?? "?"} · {e.title} · {itDate(e.starts_on)}</option>)}
          </select>
        </label>
      </div>
      <div className="pills" role="group" aria-label="Categoria">
        {cats.rows.map((c) => (
          <button key={c.id} className={cat === c.id ? "active" : ""} aria-pressed={cat === c.id} onClick={() => setCategoryId(c.id)}>{c.code}</button>
        ))}
      </div>
      {event?.has_sprint && (
        <div className="tabs">
          <button className={kind === "sprint" ? "active" : ""} onClick={() => setKind("sprint")}>Sprint</button>
          <button className={kind === "race" ? "active" : ""} onClick={() => setKind("race")}>Gara</button>
        </div>
      )}

      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}

      {event && !session && (
        <div className="card">
          <p>Nessun risultato caricato per {kind === "sprint" ? "la Sprint" : "la Gara"} di {event.title}.</p>
          <p className="small-note">Il risultato parte con tutti gli iscritti della categoria: li metti nell'ordine d'arrivo e completi i distacchi come nel PNG.
            La lettura automatica del PNG arriva con il prossimo aggiornamento.</p>
          {can("results", "create") && <button className="btn primary" disabled={busy} onClick={() => void createSession()}>Crea risultato</button>}
        </div>
      )}

      {session && (
        <>
          <div className="row between" style={{ flexWrap: "wrap", marginBottom: 12 }}>
            <span className={`badge${official ? " on" : ""}`}>{official ? "Ufficiale" : "Provvisorio"}</span>
            {can("results", "approve") && (
              <button className="btn" onClick={() => void setOfficial(!official)}>{official ? "Riporta a provvisorio" : "Rendi ufficiale"}</button>
            )}
          </div>

          <section className="crud">
            <h3>Ordine d'arrivo (come nel PNG)</h3>
            {warnings.length > 0 && <div className="warn"><strong>Avvisi (non bloccanti):</strong><ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>}
            <div className="card table-wrap">
              <table>
                <thead><tr><th>#</th><th>Pilota</th><th>Team</th><th>Titolo</th><th>Distacco</th><th>Griglia</th><th>Pit</th><th>Pen. gioco</th><th>Punti PNG</th><th></th></tr></thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={l.id ?? `n${i}`}>
                      <td><strong>{i + 1}</strong></td>
                      <td>
                        <select value={l.driver_id} disabled={!canEdit} onChange={(e) => {
                          const en = entries.rows.find((x) => x.driver_id === e.target.value);
                          setLine(i, { driver_id: e.target.value, team_id: l.team_id || en?.team_id || "" });
                        }}>
                          <option value="">—</option>
                          {drivers.rows.map((d) => <option key={d.id} value={d.id}>{d.nickname}</option>)}
                        </select>
                      </td>
                      <td>
                        <select value={l.team_id} disabled={!canEdit} onChange={(e) => setLine(i, { team_id: e.target.value })}>
                          <option value="">—</option>
                          {teams.rows.map((t) => <option key={t.id} value={t.id}>{t.short_name ?? t.name}</option>)}
                        </select>
                      </td>
                      <td>
                        <select value={l.role} disabled={!canEdit} onChange={(e) => setLine(i, { role: e.target.value })}>
                          {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                        </select>
                      </td>
                      <td><input style={{ width: 110 }} value={l.gap_text} disabled={!canEdit} placeholder={i === 0 ? "45:33,511" : "+6,348"} onChange={(e) => setLine(i, { gap_text: e.target.value })} /></td>
                      <td><input style={{ width: 60 }} value={l.grid} disabled={!canEdit} onChange={(e) => setLine(i, { grid: e.target.value })} /></td>
                      <td><input style={{ width: 50 }} value={l.pits} disabled={!canEdit} onChange={(e) => setLine(i, { pits: e.target.value })} /></td>
                      <td><input style={{ width: 90 }} value={l.game_penalty} disabled={!canEdit} placeholder="+5 Sec" onChange={(e) => setLine(i, { game_penalty: e.target.value })} /></td>
                      <td><input style={{ width: 60 }} value={l.png_points} disabled={!canEdit} onChange={(e) => setLine(i, { png_points: e.target.value })} /></td>
                      <td className="actions">
                        {canEdit && <>
                          <button className="btn small" aria-label="Sposta su" onClick={() => move(i, -1)}>↑</button>
                          <button className="btn small" aria-label="Sposta giù" onClick={() => move(i, 1)}>↓</button>
                          <button className="btn small danger" onClick={() => setLines(lines.filter((_, k) => k !== i))}>Togli</button>
                        </>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {canEdit && (
              <div className="row" style={{ marginTop: 10, flexWrap: "wrap" }}>
                <button className="btn" onClick={() => setLines([...lines, emptyLine()])}>+ Aggiungi riga</button>
              </div>
            )}
          </section>

          <section className="crud">
            <h3>Pole, giro veloce, pilota del giorno</h3>
            <div className="form-grid">
              <label>Pole position
                <select value={meta.pole_driver_id ?? ""} disabled={!canEdit} onChange={(e) => setMeta({ ...meta, pole_driver_id: e.target.value })}>
                  <option value="">—</option>
                  {lines.map((l) => <option key={l.driver_id} value={l.driver_id}>{driverName(l.driver_id)}</option>)}
                </select>
              </label>
              <label>Tempo pole<input value={meta.pole_time ?? ""} disabled={!canEdit} onChange={(e) => setMeta({ ...meta, pole_time: e.target.value })} /></label>
              {kind === "race" && <>
                <label>Giro veloce
                  <select value={meta.fastest_lap_driver_id ?? ""} disabled={!canEdit} onChange={(e) => setMeta({ ...meta, fastest_lap_driver_id: e.target.value })}>
                    <option value="">—</option>
                    {lines.map((l) => <option key={l.driver_id} value={l.driver_id}>{driverName(l.driver_id)}</option>)}
                  </select>
                </label>
                <label>Tempo giro veloce<input value={meta.fastest_lap_time ?? ""} disabled={!canEdit} onChange={(e) => setMeta({ ...meta, fastest_lap_time: e.target.value })} /></label>
              </>}
              <label>Driver of the Race
                <select value={meta.driver_of_the_race_id ?? ""} disabled={!canEdit} onChange={(e) => setMeta({ ...meta, driver_of_the_race_id: e.target.value })}>
                  <option value="">—</option>
                  {lines.map((l) => <option key={l.driver_id} value={l.driver_id}>{driverName(l.driver_id)}</option>)}
                </select>
              </label>
              <label>Tempo del vincitore<input value={meta.winner_time ?? ""} disabled={!canEdit} onChange={(e) => setMeta({ ...meta, winner_time: e.target.value })} /></label>
            </div>
            {canEdit && <button className="btn primary" disabled={busy} onClick={() => void save()}>Salva risultato</button>}
          </section>

          <section className="crud">
            <h3>Classifica calcolata</h3>
            {mismatch.length > 0 && (
              <div className="warn"><strong>Punti diversi dal PNG:</strong><ul>{mismatch.map((m) => <li key={m.result_id}>{driverName(m.driver_id)}: calcolati {m.points}, nel PNG {m.png_points}</li>)}</ul></div>
            )}
            <div className="card table-wrap">
              <table>
                <thead><tr><th>Pos.</th><th>Pilota</th><th>Titolo</th><th>Stato</th><th>Pen. giudici</th><th>Punti</th></tr></thead>
                <tbody>
                  {classif.map((c) => (
                    <tr key={c.result_id}>
                      <td><strong>{c.final_position ?? "—"}</strong></td>
                      <td><DriverTag name={driverName(c.driver_id)} color={team(c.team_id)?.color} /></td>
                      <td>{ROLES.find((r) => r.value === c.role)?.label}</td>
                      <td>{STATUSES.find((x) => x.value === c.status)?.label}</td>
                      <td>{[c.penalty_seconds ? `+${c.penalty_seconds} s` : "", c.adjustment_points ? `${c.adjustment_points > 0 ? "+" : ""}${c.adjustment_points} pt` : ""].filter(Boolean).join(" · ") || "—"}</td>
                      <td><strong>{c.points}</strong>{c.bonus_points ? <span className="muted"> (+{c.bonus_points} bonus)</span> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="crud">
            <h3>Decisioni dei giudici</h3>
            <p className="small-note">Non cambiano il risultato caricato: la classifica si ricalcola da sola. Una decisione annullata (es. ricorso accolto) resta nello storico.</p>
            <div className="card table-wrap">
              <table>
                <thead><tr><th>Pilota</th><th>Decisione</th><th>Motivo</th><th>Stato</th><th></th></tr></thead>
                <tbody>
                  {adjs.map((a) => {
                    const l = lines.find((x) => x.id === a.result_id);
                    return (
                      <tr key={a.id}>
                        <td>{l ? driverName(l.driver_id) : "?"}</td>
                        <td>{a.kind === "time_penalty" ? `+${a.seconds} s` : a.kind === "points" ? `${a.points > 0 ? "+" : ""}${a.points} punti` : "Squalifica"}</td>
                        <td className="clip">{a.reason ?? "—"}</td>
                        <td><span className={`badge${a.active ? " on" : ""}`}>{a.active ? "Attiva" : "Annullata"}</span></td>
                        <td className="actions">{can("penalties", "update") && <button className="btn small" onClick={() => void toggleAdj(a)}>{a.active ? "Annulla" : "Riattiva"}</button>}</td>
                      </tr>
                    );
                  })}
                  {adjs.length === 0 && <tr><td colSpan={5} className="muted">Nessuna decisione.</td></tr>}
                </tbody>
              </table>
            </div>
            {can("penalties", "create") && lineOptions.length > 0 && (
              <div className="form-grid" style={{ marginTop: 12 }}>
                <label>Pilota
                  <select value={adjForm.result_id} onChange={(e) => setAdjForm({ ...adjForm, result_id: e.target.value })}>
                    <option value="">—</option>
                    {lineOptions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </label>
                <label>Decisione
                  <select value={adjForm.kind} onChange={(e) => setAdjForm({ ...adjForm, kind: e.target.value })}>
                    {ADJ.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
                  </select>
                </label>
                {adjForm.kind === "time_penalty" && <label>Secondi<input type="number" value={adjForm.seconds} onChange={(e) => setAdjForm({ ...adjForm, seconds: e.target.value })} /></label>}
                {adjForm.kind === "points" && <label>Punti (negativi per toglierli)<input type="number" value={adjForm.points} onChange={(e) => setAdjForm({ ...adjForm, points: e.target.value })} /></label>}
                <label className="wide">Motivo<textarea rows={2} value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} /></label>
                <div><button className="btn primary" onClick={() => void addAdj()}>Aggiungi decisione</button></div>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
