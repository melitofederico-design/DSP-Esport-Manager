import { useCallback, useEffect, useState } from "react";
import type { Row } from "./CrudPage";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import Modal from "./Modal";

// Indisponibilità segnalate dai piloti (regolamento 5.1) e assenze contate dal gestionale.
// Le sanzioni sono solo PROPOSTE: lo staff le conferma o le scarta.
export default function AbsencesPanel({ seasonId, categoryId, events, drivers }: { seasonId: string; categoryId: string; events: Row[]; drivers: Row[] }) {
  const { can } = useAuth();
  const [avail, setAvail] = useState<Row[]>([]);
  const [absences, setAbsences] = useState<Row[]>([]);
  const [proposals, setProposals] = useState<Row[]>([]);
  const [f, setF] = useState<Row>({ driver_id: "", event_id: "", declared_at: "", notes: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [tick, setTick] = useState(0);
  const eventIds = events.map((e) => e.id as string);

  const load = useCallback(async () => {
    if (!seasonId || !categoryId) return;
    const [av, ab, pr] = await Promise.all([
      eventIds.length ? supabase.from("availability").select("*").in("event_id", eventIds).order("declared_at") : Promise.resolve({ data: [] }),
      supabase.rpc("absence_list", { p_season: seasonId, p_category: categoryId }),
      supabase.rpc("absence_proposals", { p_season: seasonId, p_category: categoryId }),
    ]);
    setAvail((av.data ?? []) as Row[]);
    setAbsences((ab.data ?? []) as Row[]);
    setProposals((pr.data ?? []) as Row[]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonId, categoryId, eventIds.join(","), tick]);
  useEffect(() => { void load(); }, [load]);

  const nick = (id: unknown) => drivers.find((d) => d.id === id)?.nickname ?? "?";
  const round = (id: unknown) => events.find((e) => e.id === id)?.round_number ?? "?";

  const [adding, setAdding] = useState(false);
  async function addAvail() {
    if (!f.driver_id || !f.event_id) return setMsg({ ok: false, text: "Scegli pilota e gara." });
    const { error } = await supabase.from("availability").insert({
      driver_id: f.driver_id, event_id: f.event_id, notes: f.notes || null,
      ...(f.declared_at ? { declared_at: new Date(f.declared_at).toISOString() } : {}),
    });
    if (error) return setMsg({ ok: false, text: /duplicate|unique/i.test(error.message) ? "Questa indisponibilità è già registrata." : error.message });
    setF({ driver_id: "", event_id: "", declared_at: "", notes: "" }); setMsg(null); setAdding(false); setTick((t) => t + 1);
  }
  async function toggleAvail(a: Row) {
    const { error } = await supabase.from("availability").update({ status: a.status === "unavailable" ? "withdrawn" : "unavailable" }).eq("id", a.id);
    if (error) setMsg({ ok: false, text: error.message }); else setTick((t) => t + 1);
  }
  async function decide(p: Row, confirm: boolean) {
    const row: Row = confirm
      ? { season_id: seasonId, category_id: categoryId, event_id: p.event_id, driver_id: p.driver_id, outcome: p.kind === "staff_review" ? "no_action" : "sanction",
          licence_points: p.licence_points, back_of_grid_next: !!p.back_of_grid_next, standings_points: p.standings_points,
          reason: p.description, source_key: p.source_key }
      : { season_id: seasonId, category_id: categoryId, event_id: p.event_id, driver_id: p.driver_id, outcome: "no_action",
          reason: `Proposta scartata dallo staff: ${p.description}`, source_key: p.source_key };
    const { error } = await supabase.from("decisions").insert(row);
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: confirm ? "Sanzione registrata: la trovi anche in Penalità e nella patente." : "Proposta scartata (resta nello storico delle Penalità)." });
    setTick((t) => t + 1);
  }

  // Riepilogo assenze per pilota
  const perDriver = new Map<string, { name: string; total: number; unannounced: number; rounds: string[] }>();
  absences.forEach((a) => {
    const e = perDriver.get(a.driver_id) ?? { name: a.nickname, total: 0, unannounced: 0, rounds: [] as string[] };
    e.total++; if (!a.announced) e.unannounced++;
    e.rounds.push(`R${a.round_number}${a.announced ? "" : "*"}`);
    perDriver.set(a.driver_id, e);
  });
  const allowed = proposals[0]?.allowed ?? Math.floor(events.length * 0.3);

  return (
    <>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}

      <section className="crud">
        <div className="row between"><h3>Da valutare <span className="muted count">{proposals.length}</span></h3></div>
        <p className="small-note">Da Suzuka (14/12/2026) l'assenza non segnalata entro le 20:00 si sanziona da sola quando si salva il risultato della gara; il resto lo decide lo staff. Sanzioni suggerite dalla tabella penalità; assenze consentite: {allowed} (regolamento 1.3).</p>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Round</th><th>Pilota</th><th>Situazione</th><th>Sanzione suggerita</th><th></th></tr></thead>
            <tbody>
              {proposals.map((p) => (
                <tr key={p.source_key}>
                  <td>R{p.round_number}</td>
                  <td><strong>{p.nickname}</strong></td>
                  <td>{p.description}</td>
                  <td>{[p.licence_points ? `-${p.licence_points} patente` : "", p.back_of_grid_next ? "ultima posizione al prossimo GP" : "", p.standings_points ? `${p.standings_points} punti in classifica` : "", p.kind === "staff_review" ? "valutazione dello staff" : ""].filter(Boolean).join(" · ")}</td>
                  <td className="actions">
                    {can("penalties", "create") && <>
                      <button className="btn small primary" onClick={() => void decide(p, true)}>{p.kind === "staff_review" ? "Presa visione" : "Conferma"}</button>
                      <button className="btn small" onClick={() => void decide(p, false)}>Scarta</button>
                    </>}
                  </td>
                </tr>
              ))}
              {proposals.length === 0 && <tr><td colSpan={5} className="muted">Niente da valutare.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="crud">
        <div className="row between"><h3>Assenze per pilota <span className="muted count">{perDriver.size}</span></h3></div>
        <p className="small-note">Contate sui GP già caricati: Sprint e Gara dello stesso round valgono 1 assenza. * = ingiustificata (non segnalata, o segnalata dopo le 20:00 del giorno di gara).</p>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Pilota</th><th>Assenze</th><th>Ingiustificate</th><th>Round</th></tr></thead>
            <tbody>
              {[...perDriver.entries()].sort((a, b) => b[1].total - a[1].total).map(([id, e]) => (
                <tr key={id}>
                  <td><strong>{e.name}</strong></td>
                  <td><span className={`badge${e.total > allowed ? " off" : e.total === allowed ? " on" : ""}`}>{e.total} su {allowed} consentite</span></td>
                  <td>{e.unannounced || "—"}</td>
                  <td>{e.rounds.join(", ")}</td>
                </tr>
              ))}
              {perDriver.size === 0 && <tr><td colSpan={4} className="muted">Nessuna assenza.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="crud">
        <div className="row between"><h3>Indisponibilità segnalate <span className="muted count">{avail.length}</span></h3>
          {can("race_control", "create") && <button className="btn primary small" onClick={() => { setMsg(null); setAdding(true); }}>+ Registra indisponibilità</button>}</div>
        {adding && (
          <Modal kicker="Nuova" title="Indisponibilità" onClose={() => setAdding(false)}
            footer={<><button className="btn" onClick={() => setAdding(false)}>Annulla</button><button className="btn primary" onClick={() => void addAvail()}>Registra</button></>}>
          <div className="form-grid">
            <label>Pilota<select value={f.driver_id} onChange={(e) => setF({ ...f, driver_id: e.target.value })}><option value="">—</option>{drivers.map((d) => <option key={d.id} value={d.id}>{d.nickname}</option>)}</select></label>
            <label>Gara<select value={f.event_id} onChange={(e) => setF({ ...f, event_id: e.target.value })}><option value="">—</option>{events.map((e) => <option key={e.id} value={e.id}>R{e.round_number} · {e.title}</option>)}</select></label>
            <label>Segnalata il (vuoto = adesso)<input type="datetime-local" value={f.declared_at} onChange={(e) => setF({ ...f, declared_at: e.target.value })} /></label>
            <label>Note<input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
          </div>
          {msg && !msg.ok && <p className="alert">{msg.text}</p>}
          </Modal>
        )}
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Round</th><th>Pilota</th><th>Segnalata il</th><th>Stato</th><th>Note</th><th></th></tr></thead>
            <tbody>
              {avail.map((a) => (
                <tr key={a.id}>
                  <td>R{round(a.event_id)}</td>
                  <td>{nick(a.driver_id)}</td>
                  <td>{new Date(a.declared_at).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}</td>
                  <td><span className={`badge${a.status === "unavailable" ? " on" : ""}`}>{a.status === "unavailable" ? "Indisponibile" : "Ritirata (ha corso)"}</span></td>
                  <td className="clip">{a.notes ?? "—"}</td>
                  <td className="actions">{can("race_control", "update") && <button className="btn small" onClick={() => void toggleAvail(a)}>{a.status === "unavailable" ? "Ritira" : "Ripristina"}</button>}</td>
                </tr>
              ))}
              {avail.length === 0 && <tr><td colSpan={6} className="muted">Nessuna indisponibilità registrata.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
