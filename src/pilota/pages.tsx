import { FormEvent, useEffect, useMemo, useState } from "react";
import CalendarFeed from "../components/CalendarFeed";
import { describeDecision } from "../components/DecisionForm";
import DriverTag from "../components/DriverTag";
import TwitchStatus from "../components/TwitchStatus";
import { PODIUM } from "../lib/discord";
import { itDate } from "../lib/options";
import { openLink } from "../lib/twitch";
import Modal, { ConfirmModal } from "../components/Modal";
import { call, fmtDateTime, linesToUrls, useCall, type J } from "./api";
import type { PageKey } from "./PilotaApp";

type Ctx = { me: J | null; seasons: J[]; defaultSeason: string; go: (p: PageKey) => void };

const STATUS_EV: Record<string, string> = { scheduled: "In programma", completed: "Disputato", postponed: "Rinviato", cancelled: "Annullato" };
const RES: Record<string, string> = { dnf: "DNF", dnp: "DNP", dsq: "DSQ" };
const Msg = ({ m }: { m: { ok: boolean; text: string } | null }) => (m ? <p className={m.ok ? "ok" : "alert"}>{m.text}</p> : null);
const Pos = ({ p }: { p: number | string | null }) => {
  const pod = PODIUM[Number(p)];
  return pod ? <span className="podium" style={{ background: pod.bg, color: pod.fg }}>{p}</span> : <>{p ?? ""}</>;
};

// Stagione + categoria (le categorie del pilota per prime)
function useSeasonCategory(ctx: Ctx) {
  const [season, setSeason] = useState(ctx.defaultSeason);
  useEffect(() => { if (!season && ctx.defaultSeason) setSeason(ctx.defaultSeason); }, [ctx.defaultSeason, season]);
  const lookup = useCall<J>("pilota_lookup", season ? { p_season: season } : null);
  const myCats: string[] = (ctx.me?.entries ?? []).filter((e: J) => e.season_id === season).map((e: J) => e.category_id);
  const cats: J[] = lookup.data?.categories ?? [];
  const [category, setCategory] = useState("");
  useEffect(() => {
    if (cats.length && !cats.some((c) => c.id === category)) setCategory(cats.find((c) => myCats.includes(c.id))?.id ?? cats[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cats.map((c) => c.id).join(",")]);
  const picker = (
    <div className="filters">
      <label>Stagione
        <select value={season} onChange={(e) => setSeason(e.target.value)}>
          {ctx.seasons.map((s) => <option key={s.id} value={s.id}>{s.championship} · {s.name}</option>)}
        </select>
      </label>
      <div className="pills" role="group" aria-label="Categoria">
        {cats.map((c) => <button key={c.id} className={category === c.id ? "active" : ""} onClick={() => setCategory(c.id)}>{c.code}</button>)}
      </div>
    </div>
  );
  const team = (id: string) => (lookup.data?.teams ?? []).find((t: J) => t.id === id);
  return { season, category, cats, picker, team, lookup: lookup.data };
}

// Il mio campionato: posizione, punti e distacco dal primo per una categoria della stagione
function MyStanding({ entry, meId, go }: { entry: J; meId: string; go: Ctx["go"] }) {
  const drv = useCall<J[]>("driver_standings", { p_season: entry.season_id, p_category: entry.category_id });
  const rows: J[] = (drv.data ?? []).filter((d: J) => d.listed || Number(d.points ?? 0) > 0);
  const mine = rows.find((d: J) => d.driver_id === meId);
  const leader = rows[0];
  const gap = mine && leader ? Number(leader.points ?? 0) - Number(mine.points ?? 0) : null;
  return (
    <div className="card licence-card">
      <span className="muted small">{entry.category_code} · {entry.season}</span>
      <strong className="licence-big">{mine?.rank_position ? `${mine.rank_position}°` : "—"}<small> in classifica</small></strong>
      <span className="muted small">
        {mine ? `${mine.points} punti · ${mine.wins ?? 0} vittorie` : "Ancora nessun punto"}
        {gap !== null && gap > 0 ? ` · ${gap} dal primo` : gap === 0 ? " · sei in testa" : ""}
      </span>
      <button className="btn small" onClick={() => go("standings")}>Classifiche</button>
    </div>
  );
}

// Ultima decisione dei giudici che mi riguarda
function LastDecision({ go }: { go: Ctx["go"] }) {
  const lic = useCall<J>("pilota_licence", {});
  const d: J | undefined = (lic.data?.decisions ?? [])[0];
  if (!d) return null;
  return (
    <div className="card">
      <span className="muted small">Ultima decisione dei giudici · {fmtDateTime(d.decided_at)}</span>
      <p style={{ margin: "6px 0" }}><strong>{d.category_code ? `${d.category_code} · ` : ""}{d.round ? `R${d.round} ` : ""}{d.event ?? ""}</strong></p>
      <p style={{ margin: "0 0 8px" }}>{d.outcome === "no_action" ? "Nessuna azione" : describeDecision(d)}</p>
      <button className="btn small" onClick={() => go("licence")}>Patente e decisioni</button>
    </div>
  );
}

// ------------------------------------------------------------------ La mia area
export function Home(ctx: Ctx) {
  const next = useCall<J[]>("twitch_next_race", {});
  const n = next.data?.[0];
  const me = ctx.me;
  return (
    <>
      <h2>Ciao{me?.driver?.nickname ? `, ${me.driver.nickname}` : ""}</h2>
      <div className="grid twitch-grid">
        <div className="card">
          <h3>Prossima gara</h3>
          {n ? (<><p><strong>{n.categoria} · R{n.round_number} {n.gp}</strong></p>
            <p className="muted small">{itDate(n.starts_on)}{n.start_time ? ` · ore ${String(n.start_time).slice(0, 5)}` : ""}{n.circuito ? ` · ${n.circuito}` : ""}</p>
            <div className="row" style={{ flexWrap: "wrap" }}>
              <button className="btn small" onClick={() => ctx.go("availability")}>Non ci sarò</button>
            </div></>) : <p className="muted">Nessuna gara in programma.</p>}
        </div>
        <TwitchStatus compact />
        {me?.driver?.id && (me?.entries ?? []).filter((e: J) => e.season_status === "active" && e.status === "active")
          .map((e: J) => <MyStanding key={`${e.season_id}-${e.category_id}`} entry={e} meId={me.driver.id} go={ctx.go} />)}
        {(me?.licence ?? []).map((l: J) => (
          <div key={l.season_id} className="card licence-card">
            <span className="muted small">Patente a punti · {l.season}</span>
            <strong className="licence-big">{l.balance}<small> su 8</small></strong>
            <span className="muted small">Warning: {l.warnings ?? 0} · Reprimende: {l.reprimands ?? 0}</span>
            <button className="btn small" onClick={() => ctx.go("licence")}>Dettagli</button>
          </div>
        ))}
        <LastDecision go={ctx.go} />
      </div>
      <section className="crud">
        <h3>Le mie iscrizioni</h3>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Stagione</th><th>Categoria</th><th>Team</th><th>N°</th><th>Titolo</th></tr></thead>
            <tbody>
              {(me?.entries ?? []).map((e: J, i: number) => (
                <tr key={i}>
                  <td>{e.championship} · {e.season}</td>
                  <td><strong>{e.category_code}</strong> {e.category_name}</td>
                  <td>{e.team ? <span className="team-mark"><span className="team-bar" style={{ background: e.team_color ?? "#666" }} />{e.team}</span> : "—"}</td>
                  <td>{e.race_number ?? "—"}</td>
                  <td>{e.role === "wild_card" ? "Wild card" : "Pilota ufficiale"}{e.status !== "active" ? ` · ${e.status === "withdrawn" ? "Ritirato" : "Sedile vacante"}` : ""}</td>
                </tr>
              ))}
              {!(me?.entries ?? []).length && <tr><td colSpan={5} className="muted">Nessuna iscrizione: lo staff ti iscrive alle stagioni.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <button className="btn" onClick={() => ctx.go("reports")}>+ Nuova segnalazione</button>
        <button className="btn" onClick={() => ctx.go("lmu")}>Le Mans Ultimate: presenze</button>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ Calendario
export function CalendarPage(ctx: Ctx) {
  const sc = useSeasonCategory(ctx);
  const cal = useCall<J[]>("pilota_calendar", sc.season ? { p_season: sc.season } : null);
  const [all, setAll] = useState(false);
  const code = sc.cats.find((c) => c.id === sc.category)?.code;
  const rows = (cal.data ?? []).filter((e: J) => all || !e.category_id || e.category_id === sc.category);
  return (
    <>
      <h2>Calendario</h2>
      {sc.picker}
      <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Tutte le categorie</label>
      <CalendarFeed scopes={[...sc.cats.map((c) => ({ code: String(c.code).toLowerCase(), label: `Solo ${c.code}` })), { code: "tutto", label: "Tutto DSP (F1, F2 e Le Mans Ultimate)" }]} />
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Data</th><th>Ora</th><th>Cat.</th><th>Round</th><th>Evento</th><th>Circuito</th><th>Stato</th><th>Twitch</th></tr></thead>
          <tbody>
            {rows.map((e: J) => (
              <tr key={e.id} className={e.status !== "scheduled" ? "muted-row" : ""}>
                <td>{itDate(e.starts_on)}{e.ends_on && e.ends_on !== e.starts_on ? ` – ${itDate(e.ends_on)}` : ""}</td>
                <td>{e.start_time ? String(e.start_time).slice(0, 5) : ""}</td>
                <td>{e.category_code ?? "Tutte"}</td>
                <td>{e.round ? `R${e.round}` : ""}</td>
                <td><strong>{e.title}</strong>{e.has_sprint ? " (Sprint)" : ""}</td>
                <td>{e.circuit ?? ""}</td>
                <td>{STATUS_EV[e.status] ?? e.status}</td>
                <td>{e.vod_url ? <button className="btn small" onClick={() => void openLink(e.vod_url)}>▶ Video</button> : e.stream_url ? <button className="btn small" onClick={() => void openLink(e.stream_url)}>● Diretta</button> : ""}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={8} className="muted">Nessun evento.</td></tr>}
          </tbody>
        </table>
      </div>
      {code && <p className="small-note">Orari in ora italiana.</p>}
    </>
  );
}

// ------------------------------------------------------------------ Risultati ufficiali
export function ResultsPage(ctx: Ctx) {
  const sc = useSeasonCategory(ctx);
  const sessions = useCall<J[]>("pilota_sessions", sc.season && sc.category ? { p_season: sc.season, p_category: sc.category } : null);
  const [sid, setSid] = useState("");
  useEffect(() => { const l = sessions.data ?? []; if (l.length && !l.some((s: J) => s.id === sid)) setSid(l[0].id); }, [sessions.data, sid]);
  const cls = useCall<J[]>("pilota_classification", sid ? { p_session: sid } : null);
  const s = (sessions.data ?? []).find((x: J) => x.id === sid);
  const myId = ctx.me?.driver?.id;
  return (
    <>
      <h2>Risultati di gara</h2>
      {sc.picker}
      <p className="small-note">Solo i risultati ufficiali.</p>
      <label>Gara
        <select value={sid} onChange={(e) => setSid(e.target.value)}>
          {(sessions.data ?? []).map((x: J) => <option key={x.id} value={x.id}>R{x.round} {x.title} · {x.kind === "sprint" ? "Sprint" : "Gara"}</option>)}
          {!(sessions.data ?? []).length && <option value="">— nessun risultato caricato —</option>}
        </select>
      </label>
      {s && <p className="muted small">{[s.pole ? `Pole: ${s.pole}${s.pole_time ? ` (${s.pole_time})` : ""}` : "", s.fastest_lap ? `Giro veloce: ${s.fastest_lap}${s.fastest_lap_time ? ` (${s.fastest_lap_time})` : ""}` : "", s.driver_of_the_race ? `Driver of the Race: ${s.driver_of_the_race}` : ""].filter(Boolean).join(" · ")}</p>}
      {cls.error && <p className="alert">{cls.error}</p>}
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Pos.</th><th>Pilota</th><th>Team</th><th>Griglia</th><th>Pit</th><th>Distacco</th><th>Pen. giudici</th><th>Punti</th></tr></thead>
          <tbody>
            {(cls.data ?? []).map((r: J) => (
              <tr key={r.result_id} className={r.driver_id === myId ? "me-row" : ""}>
                <td><Pos p={r.final_position ?? RES[r.status] ?? ""} /></td>
                <td><DriverTag name={r.nickname} color={r.team_color} /></td>
                <td>{r.team ? <span className="team-mark"><span className="team-bar" style={{ background: r.team_color ?? "#666" }} />{r.team}</span> : ""}</td>
                <td>{r.grid ?? ""}</td>
                <td>{r.pits ?? ""}</td>
                <td>{r.status === "classified" ? r.gap_text ?? "" : RES[r.status]}</td>
                <td>{r.penalty_seconds ? `+${r.penalty_seconds}s` : ""}</td>
                <td><strong>{r.points}</strong></td>
              </tr>
            ))}
            {sid && !(cls.data ?? []).length && !cls.error && <tr><td colSpan={8} className="muted">Nessun dato.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ Classifiche
export function StandingsPage(ctx: Ctx) {
  const sc = useSeasonCategory(ctx);
  const args = sc.season && sc.category ? { p_season: sc.season, p_category: sc.category } : null;
  const drv = useCall<J[]>("driver_standings", args);
  const tms = useCall<J[]>("team_standings", args);
  const [tab, setTab] = useState<"drivers" | "teams">("drivers");
  const myId = ctx.me?.driver?.id;
  return (
    <>
      <h2>Classifiche</h2>
      {sc.picker}
      <div className="tabs">
        <button className={tab === "drivers" ? "active" : ""} onClick={() => setTab("drivers")}>Classifica piloti</button>
        <button className={tab === "teams" ? "active" : ""} onClick={() => setTab("teams")}>Classifica costruttori</button>
      </div>
      <div className="card table-wrap">
        {tab === "drivers" ? (
          <table>
            <thead><tr><th>Pos.</th><th>Pilota</th><th>N°</th><th>Team</th><th>Vittorie</th><th>Gare</th><th>Punti</th></tr></thead>
            <tbody>
              {(drv.data ?? []).filter((r: J) => r.listed).map((r: J) => {
                const t = sc.team(r.team_id);
                return (
                  <tr key={r.driver_id} className={r.driver_id === myId ? "me-row" : ""}>
                    <td><Pos p={r.rank_position} /></td>
                    <td><DriverTag name={r.nickname} color={t?.color} /></td>
                    <td>{r.race_number ?? ""}</td>
                    <td>{t ? <span className="team-mark"><span className="team-bar" style={{ background: t.color ?? "#666" }} />{t.name}</span> : ""}</td>
                    <td>{r.wins}</td><td>{r.starts}</td><td><strong>{r.points}</strong></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table>
            <thead><tr><th>Pos.</th><th>Team</th><th>Punti</th></tr></thead>
            <tbody>
              {(tms.data ?? []).map((r: J) => (
                <tr key={r.team_id}><td><Pos p={r.rank_position} /></td><td><DriverTag name={r.name} color={r.color} /></td><td><strong>{r.points}</strong></td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="small-note">Calcolate dai risultati caricati e dalle decisioni dei giudici.</p>
    </>
  );
}

// ------------------------------------------------------------------ Le mie statistiche
const STAT_LABELS: [string, string][] = [
  ["points", "Punti"], ["races", "Gare"], ["sprints", "Sprint"], ["wins", "Vittorie"], ["podiums", "Podi"], ["top10", "Top 10"],
  ["poles", "Pole"], ["fastest_laps", "Giri veloci"], ["driver_of_the_race", "Driver of the Race"], ["avg_finish", "Arrivo medio"],
  ["avg_grid", "Griglia media"], ["positions_gained", "+/- pos."], ["dnf", "DNF"], ["dnp", "DNP"], ["judge_penalties", "Pen. giudici"],
];
export function StatsPage(ctx: Ctx) {
  const sc = useSeasonCategory(ctx);
  const st = useCall<J>("pilota_stats", sc.season && sc.category ? { p_season: sc.season, p_category: sc.category } : null);
  return (
    <>
      <h2>Le mie statistiche</h2>
      {sc.picker}
      {st.data ? (
        <div className="stat-grid">
          {STAT_LABELS.map(([k, l]) => (
            <div key={k} className="card stat"><span className="muted">{l}</span><strong>{st.data[k] ?? 0}</strong></div>
          ))}
        </div>
      ) : <p className="muted">Nessun dato.</p>}
    </>
  );
}

// ------------------------------------------------------------------ Patente e decisioni
const KIND: Record<string, string> = { opening: "Saldo iniziale", decision: "Decisione dei giudici", warnings: "Warning", recharge: "Ricarica", manual: "Rettifica manuale" };
const APPEAL_ST: Record<string, string> = { open: "Reclamo in corso", upheld: "Reclamo accolto", rejected: "Reclamo respinto" };
export function Licence(ctx: Ctx) {
  const lic = useCall<J>("pilota_licence", {});
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [appealing, setAppealing] = useState<J | null>(null);
  async function appeal(d: J) {
    const text = (draft[d.id] ?? "").trim();
    if (!text) return setMsg({ ok: false, text: "Scrivi il motivo del reclamo." });
    setBusy(d.id);
    try { await call("pilota_submit_appeal", { p_decision: d.id, p_text: text }); setMsg({ ok: true, text: "Reclamo inviato allo staff." }); setDraft({ ...draft, [d.id]: "" }); setAppealing(null); lic.reload(); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy("");
  }
  return (
    <>
      <div className="page-head"><h2>Patente e decisioni</h2></div>
      <div className="grid twitch-grid">
        {(ctx.me?.licence ?? []).map((l: J) => (
          <div key={l.season_id} className="card licence-card">
            <span className="muted small">{l.season}</span>
            <strong className="licence-big">{l.balance}<small> su 8</small></strong>
            <span className="muted small">Warning: {l.warnings ?? 0} · Reprimende: {l.reprimands ?? 0}</span>
          </div>
        ))}
      </div>
      <p className="small-note">Regolamento 9: 5 punti iniziali, massimo 8. A zero scatta la squalifica per il GP successivo e si riparte da 2. Ogni 2 warning della stagione: -1 punto.</p>
      <Msg m={msg} />
      <section className="crud">
        <div className="row between"><h3>Decisioni dei giudici <span className="muted count">{(lic.data?.decisions ?? []).length}</span></h3></div>
        {(lic.data?.decisions ?? []).map((d: J) => (
          <div key={d.id} className="card decision-card">
            <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <strong>{d.category_code ? `${d.category_code} · ` : ""}{d.round ? `R${d.round} ` : ""}{d.event ?? ""}{d.report_code ? ` · ${d.report_code}` : ""}</strong>
              <span className="muted small">{fmtDateTime(d.decided_at)}</span>
            </div>
            <p><strong>{d.outcome === "no_action" ? "Nessuna azione" : describeDecision(d)}</strong></p>
            {d.reason && <p className="decision-reason">{d.reason}</p>}
            {d.appeal ? (
              <div className="card" style={{ background: "var(--panel)", marginTop: 6 }}>
                <span className={`badge${d.appeal.status === "upheld" ? " on" : ""}`}>{APPEAL_ST[d.appeal.status] ?? d.appeal.status}</span>
                <p className="decision-reason" style={{ marginTop: 6 }}>Il tuo reclamo: {d.appeal.text}</p>
                {d.appeal.response && <p className="decision-reason ok-text">Risposta dello staff: {d.appeal.response}</p>}
              </div>
            ) : d.can_appeal ? (
              <div className="row between" style={{ flexWrap: "wrap", marginTop: 4 }}>
                <span className="small-note" style={{ margin: 0 }}>Puoi reclamare entro il {fmtDateTime(d.appeal_deadline)}.</span>
                <button className="btn small" onClick={() => { setMsg(null); setAppealing(d); }}>Reclama</button>
              </div>
            ) : (
              <p className="small-note">Reclamo non più possibile: sono passate più di 48 ore dalla decisione.</p>
            )}
          </div>
        ))}
        {!(lic.data?.decisions ?? []).length && <p className="muted">Nessuna decisione.</p>}
      </section>
      {appealing && (
        <Modal kicker="Reclamo" title={`${appealing.category_code ? `${appealing.category_code} · ` : ""}${appealing.round ? `R${appealing.round} ` : ""}${appealing.event ?? ""}`} busy={busy === appealing.id} onClose={() => setAppealing(null)}
          footer={<><button className="btn" onClick={() => setAppealing(null)}>Annulla</button><button className="btn primary" disabled={busy === appealing.id} onClick={() => void appeal(appealing)}>Invia reclamo</button></>}>
          <div className="info-box" style={{ marginBottom: 14 }}><span className="muted small">Decisione</span><strong>{appealing.outcome === "no_action" ? "Nessuna azione" : describeDecision(appealing)}</strong>{appealing.reason && <span className="small">{appealing.reason}</span>}</div>
          <label>Motivo del reclamo *<textarea rows={4} value={draft[appealing.id] ?? ""} onChange={(e) => setDraft({ ...draft, [appealing.id]: e.target.value })} /></label>
          <p className="small-note" style={{ margin: 0 }}>Entro il {fmtDateTime(appealing.appeal_deadline)}. Lo staff risponde nella tua area.</p>
          {msg && !msg.ok && <p className="alert">{msg.text}</p>}
        </Modal>
      )}
      <section className="crud">
        <div className="row between"><h3>Movimenti della patente</h3></div>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Quando</th><th>Stagione</th><th>Tipo</th><th>Punti</th><th>Motivo</th></tr></thead>
            <tbody>
              {(lic.data?.movements ?? []).map((m: J, i: number) => (
                <tr key={i}><td>{fmtDateTime(m.created_at)}</td><td>{m.season ?? ""}</td><td>{KIND[m.kind] ?? m.kind}</td>
                  <td><strong className={m.delta < 0 ? "neg" : "pos"}>{m.delta > 0 ? `+${m.delta}` : m.delta}</strong></td><td>{m.reason ?? ""}</td></tr>
              ))}
              {!(lic.data?.movements ?? []).length && <tr><td colSpan={5} className="muted">Nessun dato.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

// ------------------------------------------------------------------ Indisponibilità
export function Availability(_ctx: Ctx) {
  const av = useCall<J>("pilota_availability", {});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const mineIds = new Set((av.data?.mine ?? []).map((m: J) => m.event_id));
  const [declaring, setDeclaring] = useState<J | null>(null);
  const [canceling, setCanceling] = useState<string | null>(null);
  async function declare(id: string) {
    try { await call("pilota_set_availability", { p_event: id, p_notes: notes[id] ?? null }); setMsg({ ok: true, text: "Indisponibilità registrata." }); setDeclaring(null); av.reload(); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }
  async function cancel(id: string) {
    setCanceling(null);
    try { await call("pilota_cancel_availability", { p_id: id }); setMsg({ ok: true, text: "Indisponibilità annullata." }); av.reload(); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }
  return (
    <>
      <div className="page-head"><h2>Indisponibilità</h2></div>
      <p className="small-note">Regolamento 5.1: va segnalata entro le 20:00 del giorno di gara. Data e ora della segnalazione restano registrate.</p>
      <Msg m={msg} />
      <section className="crud">
        <div className="row between"><h3>Prossime gare <span className="muted count">{(av.data?.events ?? []).length}</span></h3></div>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Data</th><th>Gara</th><th>Entro</th><th></th></tr></thead>
            <tbody>
              {(av.data?.events ?? []).map((e: J) => (
                <tr key={e.id}>
                  <td>{itDate(e.starts_on)}{e.start_time ? ` · ${String(e.start_time).slice(0, 5)}` : ""}</td>
                  <td><strong>{e.category_code} · R{e.round} {e.title}</strong></td>
                  <td>{fmtDateTime(e.deadline)}</td>
                  <td className="actions">{mineIds.has(e.id) ? <span className="badge on">Segnalata</span> : <button className="btn small primary" onClick={() => { setMsg(null); setDeclaring(e); }}>Non ci sarò</button>}</td>
                </tr>
              ))}
              {!(av.data?.events ?? []).length && <tr><td colSpan={4} className="muted">Nessuna gara in programma.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <section className="crud">
        <div className="row between"><h3>Le mie indisponibilità <span className="muted count">{(av.data?.mine ?? []).length}</span></h3></div>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Gara</th><th>Segnalata il</th><th>Entro le 20:00</th><th>Note</th><th></th></tr></thead>
            <tbody>
              {(av.data?.mine ?? []).map((m: J) => (
                <tr key={m.id}>
                  <td>{m.category_code} · R{m.round} {m.title} ({itDate(m.starts_on)})</td>
                  <td>{fmtDateTime(m.declared_at)}</td>
                  <td>{m.in_time ? <span className="badge on">Sì</span> : <span className="badge off">No</span>}</td>
                  <td className="clip">{m.notes ?? ""}</td>
                  <td className="actions">{m.can_cancel && <button className="btn small" onClick={() => setCanceling(m.id)}>Annulla</button>}</td>
                </tr>
              ))}
              {!(av.data?.mine ?? []).length && <tr><td colSpan={5} className="muted">Nessuna indisponibilità registrata.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      {declaring && (
        <Modal kicker="Indisponibilità" title={`${declaring.category_code} · R${declaring.round} ${declaring.title}`} onClose={() => setDeclaring(null)}
          footer={<><button className="btn" onClick={() => setDeclaring(null)}>Annulla</button><button className="btn primary" onClick={() => void declare(declaring.id)}>Non ci sarò</button></>}>
          <p className="muted" style={{ marginTop: 0 }}>{itDate(declaring.starts_on)}{declaring.start_time ? ` · ore ${String(declaring.start_time).slice(0, 5)}` : ""} · da segnalare entro {fmtDateTime(declaring.deadline)}.</p>
          <label>Motivo (facoltativo)<input value={notes[declaring.id] ?? ""} onChange={(x) => setNotes({ ...notes, [declaring.id]: x.target.value })} /></label>
          {msg && !msg.ok && <p className="alert">{msg.text}</p>}
        </Modal>
      )}
      {canceling && <ConfirmModal title="Annullare l'indisponibilità?" text="Risulterai disponibile per la gara." confirmLabel="Annulla indisponibilità" danger={false}
        onConfirm={() => void cancel(canceling)} onClose={() => setCanceling(null)} />}
    </>
  );
}

// ------------------------------------------------------------------ Le Mans Ultimate
const LMU_ST = [{ v: "yes", l: "Ci sono", c: "#1f9d55" }, { v: "maybe", l: "Forse", c: "#d69e2e" }, { v: "no", l: "No", c: "#c53030" }];
export function Lmu(_ctx: Ctx) {
  const ev = useCall<J[]>("pilota_lmu", {});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState<{ e: J; status: string; class: string; slots: string[]; notes: string } | null>(null);
  async function save(e: J, patch: J) {
    const cur = { status: e.mine?.status ?? "yes", class: e.mine?.class ?? null, slots: e.mine?.slots ?? [], notes: e.mine?.notes ?? null, ...patch };
    try {
      await call("pilota_set_lmu", { p_event: e.id, p_status: cur.status, p_class: cur.class || null, p_slots: cur.slots, p_notes: cur.notes });
      setMsg({ ok: true, text: "Presenza salvata." }); setEditing(null); ev.reload();
    } catch (x) { setMsg({ ok: false, text: (x as Error).message }); }
  }
  return (
    <>
      <div className="page-head"><h2>Le Mans Ultimate – special events</h2></div>
      <Msg m={msg} />
      <div className="lmu-crews">
        {(ev.data ?? []).map((e: J) => (
          <div key={e.id} className={`card crew${e.status !== "scheduled" ? " past" : ""}`}>
            <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <h3 style={{ margin: 0 }}>{e.name}</h3>
              {e.official_url && <button className="btn small" onClick={() => void openLink(e.official_url)}>Pagina ufficiale</button>}
            </div>
            <p className="muted small">{e.race_day ? itDate(e.race_day) : `Settimana del ${itDate(e.week_start)}`}{e.duration_hours ? ` · ${Number(e.duration_hours)} ore` : ""}{e.track ? ` · ${e.track}` : ""} · {e.counts?.yes ?? 0} ci sono, {e.counts?.maybe ?? 0} forse</p>
            {e.status === "scheduled" ? (
              <div className="row between" style={{ flexWrap: "wrap" }}>
                {(() => { const st = LMU_ST.find((x) => x.v === e.mine?.status); return st
                  ? <span className="status-pill on" style={{ background: st.c, borderColor: st.c }}>{st.l}{e.mine?.class ? ` · ${e.mine.class}` : ""}{(e.mine?.slots ?? []).length ? ` · ${(e.mine.slots as string[]).join(", ")}` : ""}</span>
                  : <span className="muted small">Non hai ancora risposto.</span>; })()}
                <button className="btn small primary" onClick={() => { setMsg(null); setEditing({ e, status: e.mine?.status ?? "yes", class: e.mine?.class ?? "", slots: e.mine?.slots ?? [], notes: e.mine?.notes ?? "" }); }}>{e.mine ? "Modifica presenza" : "Rispondi"}</button>
              </div>
            ) : <span className="badge">{STATUS_EV[e.status] ?? e.status}</span>}
            {(e.crews ?? []).length > 0 && (
              <div>
                <span className="muted small">Equipaggi DSP</span>
                {(e.crews as J[]).map((c, i) => (
                  <p key={i} className={c.is_mine ? "ok-text" : ""}><strong>{c.name}</strong>{c.car_number ? ` #${c.car_number}` : ""}{c.class ? ` · ${c.class}` : ""}{c.car_model ? ` · ${c.car_model}` : ""}{c.slot ? ` · ${c.slot}` : ""}: {(c.members ?? []).join(", ")}</p>
                ))}
              </div>
            )}
          </div>
        ))}
        {!(ev.data ?? []).length && <p className="muted">Nessun evento in programma.</p>}
      </div>
      {editing && (
        <Modal kicker="Presenza" title={editing.e.name} onClose={() => setEditing(null)}
          footer={<><button className="btn" onClick={() => setEditing(null)}>Annulla</button>
            <button className="btn primary" onClick={() => void save(editing.e, { status: editing.status, class: editing.class || null, slots: editing.slots, notes: editing.notes || null })}>Salva</button></>}>
          <div className="row" style={{ flexWrap: "wrap", marginBottom: 16 }}>
            {LMU_ST.map((st) => (
              <button key={st.v} className={`status-pill${editing.status === st.v ? " on" : ""}`} style={editing.status === st.v ? { background: st.c, borderColor: st.c } : { borderColor: st.c }}
                onClick={() => setEditing({ ...editing, status: st.v })}>{st.l}</button>
            ))}
          </div>
          {editing.status !== "no" && (
            <div className="form-grid">
              <label>Classe
                <select value={editing.class} onChange={(x) => setEditing({ ...editing, class: x.target.value })}>
                  <option value="">—</option>
                  {(editing.e.classes ?? []).map((c: string) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label>Note<input value={editing.notes} onChange={(x) => setEditing({ ...editing, notes: x.target.value })} /></label>
              <fieldset className="topics">
                <legend>Fasce orarie</legend>
                {(editing.e.slots ?? []).length ? (editing.e.slots as string[]).map((sl) => (
                  <label key={sl} className="check"><input type="checkbox" checked={editing.slots.includes(sl)}
                    onChange={(x) => setEditing({ ...editing, slots: x.target.checked ? [...editing.slots, sl] : editing.slots.filter((y) => y !== sl) })} /> {sl}</label>
                )) : <span className="muted small">Orari non ancora pubblicati.</span>}
              </fieldset>
            </div>
          )}
          {msg && !msg.ok && <p className="alert">{msg.text}</p>}
        </Modal>
      )}
    </>
  );
}

// ------------------------------------------------------------------ Segnalazioni e difese
const SESSIONS = [{ v: "race", l: "Gara" }, { v: "sprint", l: "Sprint" }, { v: "qualifying", l: "Qualifica" }, { v: "other", l: "Altro" }];
const REP_ST: Record<string, string> = { open: "Aperta", decided: "Decisa", dismissed: "Archiviata" };
export function Reports(_ctx: Ctx) {
  const evs = useCall<J[]>("pilota_report_events", {});
  const mine = useCall<J[]>("pilota_reports", {});
  const [f, setF] = useState({ event: "", session: "race", lap: "", corner: "", involved: [] as string[], description: "", media: "" });
  const [def, setDef] = useState<Record<string, { text: string; media: string }>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [defending, setDefending] = useState<J | null>(null);
  const ev = (evs.data ?? []).find((e: J) => e.id === f.event);
  const late = ev && new Date(ev.report_deadline).getTime() < Date.now();
  const sorted = useMemo(() => mine.data ?? [], [mine.data]);

  async function submit(x: FormEvent) {
    x.preventDefault();
    if (!f.event) return setMsg({ ok: false, text: "Scegli la gara." });
    if (!f.involved.length) return setMsg({ ok: false, text: "Scegli almeno un pilota segnalato." });
    if (!f.description.trim()) return setMsg({ ok: false, text: "Scrivi la tua versione dei fatti." });
    setBusy(true);
    try {
      const code = await call<string>("pilota_submit_report", { p_event: f.event, p_session_kind: f.session, p_lap: f.lap, p_corner: f.corner,
        p_involved: f.involved, p_description: f.description, p_media: linesToUrls(f.media) });
      setMsg({ ok: true, text: `Segnalazione inviata: codice ${code}.` });
      setF({ event: "", session: "race", lap: "", corner: "", involved: [], description: "", media: "" });
      setNewOpen(false);
      mine.reload();
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  }
  async function defend(r: J) {
    const d = def[r.id] ?? { text: "", media: "" };
    if (!d.text.trim()) return setMsg({ ok: false, text: "Scrivi la tua versione dei fatti." });
    try {
      await call("pilota_submit_defense", { p_report: r.id, p_text: d.text, p_media: linesToUrls(d.media) });
      setMsg({ ok: true, text: "Difesa inviata." }); setDef({ ...def, [r.id]: { text: "", media: "" } }); setDefending(null); mine.reload();
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }

  return (
    <>
      <div className="page-head">
        <h2>Segnalazioni</h2>
        <button className="btn primary" onClick={() => { setMsg(null); setNewOpen(true); }}>+ Nuova segnalazione</button>
      </div>
      <Msg m={msg} />
      {newOpen && (
        <Modal kicker="Nuova" title="Segnalazione" size="wide" busy={busy} onClose={() => setNewOpen(false)}
          footer={<><button className="btn" disabled={busy} onClick={() => setNewOpen(false)}>Annulla</button>
            <button className="btn primary" form="new-report" type="submit" disabled={busy}>{busy ? "Invio…" : late ? "Invia comunque" : "Invia segnalazione"}</button></>}>
          <form id="new-report" className="form-grid" onSubmit={submit}>
          <label>Gara *
            <select value={f.event} onChange={(e) => setF({ ...f, event: e.target.value, involved: [] })}>
              <option value="">— scegli —</option>
              {(evs.data ?? []).map((e: J) => <option key={e.id} value={e.id}>{e.category_code} · R{e.round} {e.title} ({itDate(e.starts_on)})</option>)}
            </select>
          </label>
          <label>Sessione
            <select value={f.session} onChange={(e) => setF({ ...f, session: e.target.value })}>
              {SESSIONS.filter((s) => s.v !== "sprint" || ev?.has_sprint).map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
            </select>
          </label>
          <label>Giro<input value={f.lap} onChange={(e) => setF({ ...f, lap: e.target.value })} /></label>
          <label>Curva<input value={f.corner} onChange={(e) => setF({ ...f, corner: e.target.value })} /></label>
          {ev && (
            <fieldset className="topics">
              <legend>Piloti segnalati *</legend>
              {(ev.drivers ?? []).map((d: J) => (
                <label key={d.id} className="check"><input type="checkbox" checked={f.involved.includes(d.id)}
                  onChange={(x) => setF({ ...f, involved: x.target.checked ? [...f.involved, d.id] : f.involved.filter((y) => y !== d.id) })} /> {d.nickname}</label>
              ))}
            </fieldset>
          )}
          <label className="wide">Descrizione / versione dei fatti *<textarea rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
          <label className="wide">Link clip video/immagini (uno per riga)<textarea rows={2} value={f.media} onChange={(e) => setF({ ...f, media: e.target.value })} /></label>
          <p className="small-note wide">Un video allegato viene guardato anche dall'IA che aiuta i giudici; se ce ne sono più di uno, viene letto solo il primo.</p>
          {ev && <p className={`small-note wide${late ? " alert-text" : ""}`}>Scadenza (regolamento 7.3): {fmtDateTime(ev.report_deadline)}{late ? " – scaduta: lo staff valuterà" : ""}</p>}
        </form>
          {msg && !msg.ok && <p className="alert">{msg.text}</p>}
        </Modal>
      )}
      <section className="crud">
        <div className="row between"><h3>Le mie segnalazioni e quelle che mi riguardano <span className="muted count">{sorted.length}</span></h3></div>
        {sorted.map((r: J) => (
          <div key={r.id} className="card decision-card">
            <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <strong>{r.code} · {r.category_code} R{r.round} {r.event}</strong>
              <span className={`badge${r.status === "open" ? " on" : ""}`}>{REP_ST[r.status] ?? r.status}</span>
            </div>
            <p className="muted small">{r.i_reported ? "Segnalata da me" : `Segnalato da ${r.reporter ?? "?"}`} · Coinvolti: {r.involved ?? ""} · {fmtDateTime(r.submitted_at)}{r.lap ? ` · giro ${r.lap}` : ""}{r.corner ? ` · curva ${r.corner}` : ""}</p>
            <p className="decision-reason">{r.description}</p>
            {(r.media_urls ?? []).map((u: string) => <button key={u} className="btn small" onClick={() => void openLink(u)}>Clip</button>)}
            {(r.my_defenses ?? []).map((d: J, i: number) => <p key={i} className="ok-text">La mia difesa ({fmtDateTime(d.submitted_at)}): {d.text}</p>)}
            {r.i_am_involved && r.status === "open" && (
              <div className="row between" style={{ flexWrap: "wrap" }}>
                <span className="small-note" style={{ margin: 0 }}>Scadenza difesa: {fmtDateTime(r.defense_deadline)}</span>
                <button className="btn small primary" onClick={() => { setMsg(null); setDefending(r); }}>Scrivi la difesa</button>
              </div>
            )}
          </div>
        ))}
        {!sorted.length && <p className="muted">Nessuna segnalazione.</p>}
      </section>
      {defending && (() => {
        const r = defending;
        const lateD = new Date(r.defense_deadline).getTime() < Date.now();
        return (
          <Modal kicker="Difesa" title={`${r.code} · ${r.category_code} R${r.round} ${r.event}`} onClose={() => setDefending(null)}
            footer={<><button className="btn" onClick={() => setDefending(null)}>Annulla</button><button className="btn primary" onClick={() => void defend(r)}>{lateD ? "Invia comunque" : "Invia difesa"}</button></>}>
            <div className="info-box" style={{ marginBottom: 14 }}><span className="muted small">Segnalazione</span><span>{r.description}</span></div>
            <label>La mia difesa *<textarea rows={4} value={def[r.id]?.text ?? ""} onChange={(e) => setDef({ ...def, [r.id]: { text: e.target.value, media: def[r.id]?.media ?? "" } })} /></label>
            <label>Link clip video/immagini (uno per riga)<textarea rows={2} value={def[r.id]?.media ?? ""} onChange={(e) => setDef({ ...def, [r.id]: { text: def[r.id]?.text ?? "", media: e.target.value } })} /></label>
            <p className="small-note">Un video allegato viene guardato anche dall'IA che aiuta i giudici; se ce ne sono più di uno, viene letto solo il primo.</p>
            <p className={`small-note${lateD ? " alert-text" : ""}`} style={{ margin: 0 }}>Scadenza difesa: {fmtDateTime(r.defense_deadline)}{lateD ? " – scaduta: lo staff valuterà" : ""}</p>
            {msg && !msg.ok && <p className="alert">{msg.text}</p>}
          </Modal>
        );
      })()}
    </>
  );
}

// ------------------------------------------------------------------ Hall of Fame
export function Hall(_ctx: Ctx) {
  const h = useCall<J>("pilota_hall_of_fame", {});
  const years = useMemo(() => {
    const m = new Map<string, J[]>();
    (h.data?.titles ?? []).forEach((t: J) => { const k = `${t.year}${t.season_label ? ` · ${t.season_label}` : ""}`; m.set(k, [...(m.get(k) ?? []), t]); });
    return [...m.entries()];
  }, [h.data]);
  return (
    <>
      <h2>Hall of Fame</h2>
      <div className="grid twitch-grid">
        <div className="card">
          <h3>Vittorie di sempre</h3>
          <table>
            <tbody>
              {(h.data?.wins ?? []).slice(0, 15).map((w: J, i: number) => <tr key={i}><td><Pos p={i + 1} /></td><td>{w.name}</td><td><strong>{w.total}</strong></td></tr>)}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h3>Albo d'oro</h3>
          {years.map(([y, ts]) => (
            <div key={y} className="hof-year">
              <strong>{y}</strong>
              {ts.map((t, i) => <p key={i} className="small">{t.category_code} · {t.kind === "driver" ? "Campione piloti" : "Campione costruttori"}: {t.kind === "driver" ? (t.driver_names ?? []).join(", ") : t.team_name}{t.status === "to_verify" ? " (da verificare)" : ""}</p>)}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
