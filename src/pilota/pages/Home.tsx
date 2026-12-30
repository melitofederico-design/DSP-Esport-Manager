import { describeDecision } from "../../components/DecisionForm";
import TwitchStatus from "../../components/TwitchStatus";
import { itDate } from "../../lib/options";
import { fmtDateTime, useCall, type J } from "../api";
import { type Ctx } from "../shared";
import { fmtPts } from "../../lib/points";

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
        {mine ? `${fmtPts(mine.points)} punti · ${mine.wins ?? 0} vittorie` : "Ancora nessun punto"}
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
      <p className="decision-event"><strong>{d.category_code ? `${d.category_code} · ` : ""}{d.round ? `R${d.round} ` : ""}{d.event ?? ""}</strong></p>
      <p className="decision-text">{d.outcome === "no_action" ? "Nessuna azione" : describeDecision(d)}</p>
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
      <header className="dash-head">
        <div>
          <span className="dash-date">{new Date().toLocaleDateString("it-IT", { timeZone: "Europe/Rome", weekday: "long", day: "numeric", month: "long" })}</span>
          <h2>Ciao{me?.driver?.nickname ? `, ${me.driver.nickname}` : ""}</h2>
        </div>
      </header>
      <section className={`hero hero-driver${n ? "" : " hero-empty"}`} aria-label="Prossima gara">
        <div className="hero-main">
          <span className="hero-kicker">Prossima gara{n ? ` · ${n.categoria} · Round ${n.round_number}` : ""}</span>
          <h3>{n ? n.gp : "Nessuna gara in programma"}</h3>
          {n && <span className="hero-sub">{itDate(n.starts_on)}{n.start_time ? ` · ore ${String(n.start_time).slice(0, 5)}` : ""}{n.circuito ? ` · ${n.circuito}` : ""}</span>}
        </div>
      </section>
      <div className="quick-actions" role="group" aria-label="Azioni rapide">
        {n && <button className="btn" onClick={() => ctx.go("availability")}>Non ci sarò</button>}
        <button className="btn" onClick={() => ctx.go("reports")}>+ Nuova segnalazione</button>
        <button className="btn" onClick={() => ctx.go("lmu")}>Le Mans Ultimate: presenze</button>
      </div>
      <div className="grid twitch-grid">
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
        <div className="card table-wrap crud-cards">
          <table>
            <thead><tr><th>Stagione</th><th>Categoria</th><th>Team</th><th>N°</th><th>Titolo</th></tr></thead>
            <tbody>
              {(me?.entries ?? []).map((e: J, i: number) => (
                <tr key={i}>
                  <td data-label="Stagione">{e.championship} · {e.season}</td>
                  <td data-label="Categoria"><strong>{e.category_code}</strong> {e.category_name}</td>
                  <td data-label="Team">{e.team ? <span className="team-mark"><span className="team-bar" style={{ background: e.team_color ?? "var(--neutral)" }} />{e.team}</span> : "—"}</td>
                  <td data-label="N°" className="num">{e.race_number ?? "—"}</td>
                  <td data-label="Titolo">{e.role === "wild_card" ? "Wild card" : "Pilota ufficiale"}{e.status !== "active" ? ` · ${e.status === "withdrawn" ? "Ritirato" : "Sedile vacante"}` : ""}</td>
                </tr>
              ))}
              {!(me?.entries ?? []).length && <tr className="empty-row"><td colSpan={5} className="muted">Nessuna iscrizione: lo staff ti iscrive alle stagioni.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
