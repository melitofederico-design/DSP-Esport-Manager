import { useEffect, useMemo, useState } from "react";
import DiscordPublish from "./DiscordPublish";
import DriverTag from "./DriverTag";
import Modal from "./Modal";
import ZoomImage from "./ZoomImage";
import { renderTablesPng } from "../lib/discord";
import { saveBytes, savedText, type Table } from "../lib/exporter";
import { itDate } from "../lib/options";
import { fmtPts } from "../lib/points";
import { supabase } from "../lib/supabase";
import { BOARDS, careerTables, compareCareers, compareTable, leaderboard, minutesText, MIN_RACES_FOR_AVERAGES, pct, seasonText,
  type CareerRow, type DriverCareer, type TeamCareer } from "../lib/career";

// Statistiche di carriera (dentro la pagina Statistiche, per non duplicare moduli):
// - scheda di un pilota o di un team su tutte le stagioni;
// - record di sempre con i numeri gara per gara dell'app (titoli e vittorie storiche restano nella Hall of Fame).
// Dati: dsp.driver_career / team_career / career_totals / career_drivers / career_teams (migrazione 0048).
// Lo stesso componente è usato nell'area pilota ("La mia carriera"): niente moduli doppi.

type Opt = { id: string; label: string; color?: string | null };
const Tile = ({ label, value, hint }: { label: string; value: string | number; hint?: string }) => (
  <div className="card tile career-tile" title={hint}><span className="muted">{label}</span><strong>{value}</strong></div>
);

// ------------------------------------------------------------------ scheda carriera (pilota o team)
// discord = false nell'area pilota: i piloti scaricano l'immagine ma non pubblicano nei canali DSP
export function CareerView({ driverId, onDriver, go, discord = true }: { driverId: string; onDriver: (id: string) => void; go?: (page: string) => void; discord?: boolean }) {
  const [mode, setMode] = useState<"driver" | "team">("driver");
  const [drivers, setDrivers] = useState<Opt[]>([]);
  const [teams, setTeams] = useState<Opt[]>([]);
  const [teamId, setTeamId] = useState("");
  const [career, setCareer] = useState<DriverCareer | null>(null);
  const [team, setTeam] = useState<TeamCareer | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [vsId, setVsId] = useState("");           // confronto con un altro pilota
  const [vs, setVs] = useState<DriverCareer | null>(null);

  useEffect(() => {
    void supabase.rpc("career_drivers").then(({ data }) => setDrivers(((data ?? []) as { driver_id: string; nickname: string; active: boolean }[])
      .map((d) => ({ id: d.driver_id, label: d.active ? d.nickname : `${d.nickname} (non più attivo)` }))));
    void supabase.rpc("career_teams").then(({ data }) => setTeams(((data ?? []) as { team_id: string; name: string; color: string | null }[])
      .map((t) => ({ id: t.team_id, label: t.name, color: t.color }))));
  }, []);

  useEffect(() => {
    if (mode !== "driver" || !driverId) { setCareer(null); return; }
    let alive = true; setBusy(true); setErr("");
    void supabase.rpc("driver_career", { p_driver: driverId }).then(({ data, error }) => {
      if (!alive) return;
      setBusy(false);
      if (error) setErr(error.message); else setCareer(data as DriverCareer | null);
    });
    return () => { alive = false; };
  }, [driverId, mode]);

  useEffect(() => {
    if (mode !== "driver" || !vsId || vsId === driverId) { setVs(null); return; }
    let alive = true;
    void supabase.rpc("driver_career", { p_driver: vsId }).then(({ data, error }) => {
      if (!alive) return;
      if (error) setErr(error.message); else setVs(data as DriverCareer | null);
    });
    return () => { alive = false; };
  }, [vsId, driverId, mode]);

  useEffect(() => {
    if (mode !== "team" || !teamId) { setTeam(null); return; }
    let alive = true; setBusy(true); setErr("");
    void supabase.rpc("team_career", { p_team: teamId }).then(({ data, error }) => {
      if (!alive) return;
      setBusy(false);
      if (error) setErr(error.message); else setTeam(data as TeamCareer | null);
    });
    return () => { alive = false; };
  }, [teamId, mode]);

  return (
    <div className="career">
      <div className="filters">
        <div className="seg" role="group" aria-label="Carriera di">
          <button className={mode === "driver" ? "on" : ""} onClick={() => setMode("driver")}>Pilota</button>
          <button className={mode === "team" ? "on" : ""} onClick={() => setMode("team")}>Team</button>
        </div>
        {mode === "driver" ? (
          <label>Pilota
            <select value={driverId} onChange={(e) => onDriver(e.target.value)}>
              <option value="">— scegli un pilota —</option>
              {drivers.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
          </label>
        ) : (
          <label>Team
            <select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              <option value="">— scegli un team —</option>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </label>
        )}
        {mode === "driver" && driverId && (
          <label>Confronta con
            <select value={vsId} onChange={(e) => setVsId(e.target.value)}>
              <option value="">— nessuno —</option>
              {drivers.filter((d) => d.id !== driverId).map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
          </label>
        )}
      </div>
      {err && <p className="alert">{err}</p>}
      {busy && <p className="muted">Caricamento…</p>}
      {mode === "driver" && !driverId && <p className="muted">Scegli un pilota, oppure clicca un nome nella scheda Stagione o nei Record.</p>}
      {mode === "driver" && career && !busy && vs && vsId !== driverId && <CareerCompare a={career} b={vs} discord={discord} onClose={() => setVsId("")} />}
      {mode === "driver" && career && !busy && <DriverCareerCard c={career} go={go} discord={discord} />}
      {mode === "team" && !teamId && <p className="muted">Scegli un team.</p>}
      {mode === "team" && team && !busy && <TeamCareerCard t={team} onDriver={(id) => { setMode("driver"); onDriver(id); }} />}
    </div>
  );
}

function DriverCareerCard({ c, go, discord }: { c: DriverCareer; go?: (page: string) => void; discord: boolean }) {
  const t = c.totals;
  const driverTitles = c.titles.filter((x) => x.kind === "driver"), teamTitles = c.titles.filter((x) => x.kind === "constructor");
  const allRaces = t.races + t.dnp;
  return (
    <>
      <div className="career-head">
        <h3>{c.driver.nickname}{!c.driver.active && <span className="badge" style={{ marginLeft: 8 }}>non più attivo</span>}</h3>
        <span className="muted small">
          {c.driver.aliases.length > 0 && <>Conosciuto anche come {c.driver.aliases.join(", ")} · </>}
          {t.first_race ? `Prima gara con l'app: ${itDate(t.first_race)}` : "Nessuna gara ufficiale nell'app"}
        </span>
      </div>
      <CareerShare tables={careerTables(c)} discord={discord} />

      <div className="tiles career-tiles">
        <Tile label="Titoli piloti" value={driverTitles.length} />
        <Tile label="Titoli costruttori" value={teamTitles.length} />
        <Tile label="Vittorie totali" value={c.wins_history_total + t.wins} hint={`${c.wins_history_total} dallo storico 2017–2025 + ${t.wins} dal 2026`} />
        <Tile label="Gare (dal 2026)" value={t.races} />
        <Tile label="Podi" value={t.podiums} />
        <Tile label="Pole" value={t.poles} />
        <Tile label="Giri veloci" value={t.fastest_laps} />
        <Tile label="Punti" value={fmtPts(t.points)} />
      </div>

      <div className="home-cols">
        <div className="card">
          <h3>Palmarès</h3>
          {c.titles.length === 0 && <p className="muted small">Nessun titolo collegato a questo pilota.</p>}
          {c.titles.map((x, i) => (
            <div key={i} className="news-row" style={{ flexDirection: "row", gap: 10, alignItems: "baseline" }}>
              <span aria-hidden="true">🏆</span>
              <strong style={{ flex: 1 }}>{x.kind === "driver" ? "Campione piloti" : "Campione costruttori"} {x.category} · {seasonText(x.year, x.season_label)}</strong>
              <span className="muted small">{x.team ?? ""}{x.to_verify ? " · da verificare" : ""}</span>
            </div>
          ))}
          {c.wins_history.length > 0 && (
            <p className="muted small" style={{ margin: "10px 0 0" }}>
              Vittorie 2017–2025: {c.wins_history.map((w) => `${seasonText(w.year, w.season_label)} · ${w.category}: ${w.wins}`).join("  |  ")}
            </p>
          )}
          <p className="muted small" style={{ margin: "8px 0 0" }}>
            Titoli e vittorie storiche vengono dalla Hall of Fame. Se mancano, il nome storico non è ancora collegato a questo pilota.
            {go && <> <button className="link tap" onClick={() => go("hall_of_fame")}>Apri la Hall of Fame</button></>}
          </p>
        </div>

        <div className="card">
          <h3>Numeri dal 2026</h3>
          <dl className="kv career-kv">
            <dt>Gare / sprint</dt><dd>{t.races} / {t.sprints}</dd>
            <dt>Vittorie · podi · top 10</dt><dd>{t.wins} · {t.podiums} · {t.top10}</dd>
            <dt>Driver of the Race</dt><dd>{t.dotr}</dd>
            <dt>Arrivo medio · griglia media</dt><dd>{t.avg_finish ?? "—"} · {t.avg_grid ?? "—"}</dd>
            <dt>Posizioni guadagnate</dt><dd>{t.positions_gained > 0 ? `+${t.positions_gained}` : t.positions_gained}</dd>
            <dt>Ritiri · squalifiche</dt><dd>{t.dnf} · {t.dsq}</dd>
            <dt>Presenze</dt><dd>{allRaces ? `${pct(t.races, allRaces)}% (${t.dnp} assenze)` : "—"}</dd>
            <dt>Come ufficiale · wild card · sostituto</dt><dd>{t.as_official} · {t.as_wild_card} · {t.as_substitute}</dd>
          </dl>
          <p className="muted small" style={{ margin: "8px 0 0" }}>Solo risultati ufficiali. Gli anni prima del 2026 hanno solo titoli e vittorie.</p>
        </div>
      </div>

      {c.seasons.length > 0 && (
        <div className="card table-wrap crud-cards" style={{ marginTop: 16 }}>
          <table>
            <thead><tr><th>Stagione</th><th>Cat.</th><th>Team</th><th>Pos.</th><th>Punti</th><th>Gare</th><th>Vitt.</th><th>Podi</th></tr></thead>
            <tbody>
              {c.seasons.map((s) => (
                <tr key={`${s.season_id}-${s.category_id}`}>
                  <td data-label="Stagione">{s.season}</td><td data-label="Cat.">{s.category}</td>
                  <td data-label="Team">{s.team ? <DriverTag name={s.team} color={s.team_color ?? undefined} /> : "—"}</td>
                  <td data-label="Pos.">{s.position ? `${s.position}°` : "—"}</td><td data-label="Punti">{fmtPts(s.points)}</td><td data-label="Gare">{s.races}</td><td data-label="Vitt.">{s.wins}</td><td data-label="Podi">{s.podiums}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="home-cols" style={{ marginTop: 16 }}>
        {(c.lmu.events.length > 0 || c.lmu.honours.length > 0) && (
          <div className="card">
            <h3>Le Mans Ultimate</h3>
            {c.lmu.minutes > 0 && <p className="small" style={{ margin: "0 0 6px" }}>Guida totale: <strong>{minutesText(c.lmu.minutes)}</strong></p>}
            {c.lmu.events.map((e, i) => (
              <div key={i} className="news-row" style={{ flexDirection: "row", gap: 10 }}>
                <strong style={{ flex: 1 }}>{e.event}</strong>
                <span className="muted small">{[e.crew, e.class, e.car_number ? `#${e.car_number}` : null, e.minutes ? minutesText(e.minutes) : null].filter(Boolean).join(" · ")}</span>
              </div>
            ))}
            {c.lmu.honours.map((h, i) => (
              <p key={i} className="small" style={{ margin: "6px 0 0" }}>🏅 {h.year} {h.event}: {h.class_position ? `${h.class_position}° di classe` : ""}{h.overall_position ? ` · ${h.overall_position}° assoluto` : ""}</p>
            ))}
          </div>
        )}
        {c.discipline && (
          <div className="card">
            <h3>Penalità e patente</h3>
            <dl className="kv career-kv">
              <dt>Decisioni con sanzione</dt><dd>{c.discipline.decisions}</dd>
              <dt>Penalità in tempo · posizioni</dt><dd>{c.discipline.time_penalties} · {c.discipline.position_penalties}</dd>
              <dt>Warning · reprimende · squalifiche</dt><dd>{c.discipline.warnings} · {c.discipline.reprimands} · {c.discipline.disqualifications}</dd>
              <dt>Punti patente persi</dt><dd>{c.discipline.licence_points_lost}</dd>
              <dt>Patente attuale</dt><dd>{c.discipline.licence_balance ?? "—"}{c.discipline.licence_resets ? ` (azzeramenti: ${c.discipline.licence_resets})` : ""}</dd>
            </dl>
            <p className="muted small" style={{ margin: "8px 0 0" }}>Visibile solo allo staff con "Penalità → Vedi" e al pilota stesso.</p>
          </div>
        )}
      </div>
    </>
  );
}

function TeamCareerCard({ t, onDriver }: { t: TeamCareer; onDriver: (id: string) => void }) {
  const dt = t.titles.filter((x) => x.kind === "driver"), ct = t.titles.filter((x) => x.kind === "constructor");
  return (
    <>
      <div className="career-head"><h3><DriverTag name={t.team.name} color={t.team.color ?? undefined} /></h3></div>
      <div className="tiles career-tiles">
        <Tile label="Titoli costruttori" value={ct.length} />
        <Tile label="Titoli piloti" value={dt.length} />
        <Tile label="Vittorie (dal 2026)" value={t.totals.wins} />
        <Tile label="Podi" value={t.totals.podiums} />
        <Tile label="Punti" value={fmtPts(t.totals.points)} />
      </div>
      <div className="home-cols">
        <div className="card">
          <h3>Albo d'oro</h3>
          {t.titles.length === 0 && <p className="muted small">Nessun titolo con questo nome di scuderia nella Hall of Fame.</p>}
          {t.titles.map((x, i) => (
            <div key={i} className="news-row" style={{ flexDirection: "row", gap: 10 }}>
              <span aria-hidden="true">🏆</span>
              <strong style={{ flex: 1 }}>{x.kind === "driver" ? "Piloti" : "Costruttori"} {x.category} · {seasonText(x.year, x.season_label)}</strong>
              <span className="muted small">{x.drivers.join(" e ")}</span>
            </div>
          ))}
        </div>
        <div className="card">
          <h3>Piloti (dal 2026)</h3>
          {t.drivers.length === 0 && <p className="muted small">Nessun risultato ufficiale.</p>}
          {t.drivers.map((d) => (
            <div key={d.driver_id} className="news-row" style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
              <button className="link" style={{ flex: 1, textAlign: "left" }} onClick={() => onDriver(d.driver_id)}>{d.nickname}</button>
              <span className="muted small">{d.races} gare · {d.wins} vitt.</span><strong>{fmtPts(d.points)}</strong>
            </div>
          ))}
        </div>
      </div>
      {t.seasons.length > 0 && (
        <div className="card table-wrap crud-cards" style={{ marginTop: 16 }}>
          <table>
            <thead><tr><th>Stagione</th><th>Cat.</th><th>Pos.</th><th>Punti</th><th>Vitt.</th><th>Podi</th></tr></thead>
            <tbody>{t.seasons.map((s, i) => <tr key={i}><td>{s.season}</td><td>{s.category}</td><td>{s.position ? `${s.position}°` : "—"}</td><td>{fmtPts(s.points)}</td><td>{s.wins}</td><td>{s.podiums}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ confronto tra due piloti
function CareerCompare({ a, b, discord, onClose }: { a: DriverCareer; b: DriverCareer; discord: boolean; onClose: () => void }) {
  const rows = compareCareers(a, b);
  const wa = rows.filter((r) => r.better === "a").length, wb = rows.filter((r) => r.better === "b").length;
  return (
    <div className="card career-compare">
      <div className="career-compare-head">
        <h3>Confronto di carriera</h3>
        <button className="btn small" onClick={onClose}>Chiudi confronto</button>
      </div>
      <CareerShare tables={[compareTable(a, b)]} discord={discord} />
      <div className="table-wrap">
        <table>
          <thead><tr><th>Voce</th><th>{a.driver.nickname}</th><th>{b.driver.nickname}</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <td>{r.label}</td>
                <td className={r.better === "a" ? "cmp-better" : ""}>{r.text(r.a)}</td>
                <td className={r.better === "b" ? "cmp-better" : ""}>{r.text(r.b)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td>Voci in cui è davanti</td><td><strong>{wa}</strong></td><td><strong>{wb}</strong></td></tr></tfoot>
        </table>
      </div>
      <p className="muted small" style={{ margin: "8px 0 0" }}>
        In verde chi è meglio. Arrivo medio e posizioni guadagnate contano solo con almeno {MIN_RACES_FOR_AVERAGES} gare. Penalità e patente non sono nel confronto.
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ immagine della scheda (anteprima, scarica, Discord)
function CareerShare({ tables, discord }: { tables: Table[]; discord: boolean }) {
  const [preview, setPreview] = useState<{ url: string; png: Blob } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  const name = `${tables[0]?.title ?? "Carriera"}`.replace(/[\\/:*?"<>|]+/g, "-").trim();

  async function show() {
    setBusy(true); setMsg(null);
    try { const png = await renderTablesPng(tables); setPreview({ url: URL.createObjectURL(png), png }); }
    catch (e) { setMsg({ ok: false, text: `Anteprima non riuscita: ${e instanceof Error ? e.message : String(e)}` }); }
    setBusy(false);
  }
  async function save(png: Blob) {
    setMsg({ ok: true, text: "Salvataggio in corso…" });
    try {
      const where = await saveBytes(`${name}.png`, new Uint8Array(await png.arrayBuffer()));
      setMsg(where === null ? null : { ok: true, text: savedText("image", where) });
    } catch (e) { setMsg({ ok: false, text: `Salvataggio non riuscito: ${e instanceof Error ? e.message : String(e)}` }); }
  }
  return (
    <div className="actions career-share">
      <button className="btn" disabled={busy} onClick={() => void show()}>{busy ? "Preparo l'immagine…" : "Immagine"}</button>
      {discord && <DiscordPublish tables={tables} topic="stats" />}
      {msg && <p className={msg.ok ? "ok" : "alert"} style={{ margin: 0 }}>{msg.text}</p>}
      {preview && (
        <Modal kicker="Anteprima" title={tables[0]?.title ?? "Carriera"} size="wide" onClose={() => setPreview(null)}
          footer={<>
            <button className="btn" onClick={() => setPreview(null)}>Chiudi</button>
            <button className="btn primary" onClick={() => { const b = preview.png; setPreview(null); void save(b); }}>Scarica immagine</button>
          </>}>
          <ZoomImage src={preview.url} alt="Anteprima dell'immagine della carriera" />
        </Modal>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ record di sempre
export function CareerRecords({ categories, onDriver, go }: { categories: string[]; onDriver: (id: string) => void; go?: (page: string) => void }) {
  const [cat, setCat] = useState("");
  const [rows, setRows] = useState<CareerRow[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let alive = true; setRows(null); setErr("");
    void Promise.all([
      supabase.rpc("career_totals", { p_category: cat || null }),
      supabase.rpc("driver_extra_stats", { p_category_code: cat || null }),
    ]).then(([{ data, error }, extra]) => {
      if (!alive) return;
      if (error) { setErr(error.message); setRows([]); return; }
      // giri, arrivi a punti, Sprint, hat-trick… uniti per pilota (se la funzione non risponde restano solo i record di base)
      const more = new Map(((extra.data ?? []) as Record<string, unknown>[]).map((r) => [r.driver_id as string, r]));
      setRows(((data ?? []) as CareerRow[]).map((r) => {
        const x = more.get(r.driver_id);
        return x ? { ...r, laps: x.laps_sessions ? (x.laps as number) : null, points_finishes: x.points_finishes as number, points_per_race: x.points_per_race as number | null,
          sprint_wins: x.sprint_wins as number, hat_tricks: x.hat_tricks as number, front_rows: x.front_rows as number } : r;
      }));
    });
    return () => { alive = false; };
  }, [cat]);
  const boards = useMemo(() => (rows ? BOARDS.map((b) => ({ b, list: leaderboard(rows, b) })) : []), [rows]);
  return (
    <>
      <div className="pills" role="group" aria-label="Categoria">
        <button className={cat === "" ? "active" : ""} onClick={() => setCat("")}>Tutte</button>
        {categories.map((c) => <button key={c} className={cat === c ? "active" : ""} onClick={() => setCat(c)}>{c}</button>)}
      </div>
      <p className="small-note">
        Record su tutte le stagioni gestite con l'app: "di sempre" vuol dire dal 2026, con i risultati ufficiali. I giri contano solo le gare in cui sono scritti i giri della gara. Le classifiche di media contano solo chi ha almeno {MIN_RACES_FOR_AVERAGES} gare.
        Titoli e vittorie dal 2017 sono nella {go ? <button className="link" onClick={() => go("hall_of_fame")}>Hall of Fame</button> : "Hall of Fame"}.
      </p>
      {err && <p className="alert">{err}</p>}
      {!rows && !err && <p className="muted">Caricamento…</p>}
      <div className="home-cols">
        {boards.map(({ b, list }) => (
          <div key={b.key} className="card">
            <h3>{b.title}</h3>
            {list.length === 0 && <p className="muted small">{b.average ? `Ancora nessun pilota con almeno ${MIN_RACES_FOR_AVERAGES} gare.` : "Ancora nessun dato."}</p>}
            {list.map((x) => (
              <div key={x.row.driver_id} className="news-row" style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: "6px 0" }}>
                <strong style={{ width: 22 }}>{x.rank}</strong>
                <button className="link" style={{ flex: 1, textAlign: "left" }} onClick={() => onDriver(x.row.driver_id)}>{x.row.nickname}</button>
                <strong>{b.format ? b.format(x.value) : x.value}</strong>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
