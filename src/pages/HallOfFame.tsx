import { useEffect, useMemo, useState } from "react";
import CrudPage, { type Row } from "../components/CrudPage";
import { useAuth } from "../lib/auth";
import { useRows } from "../lib/options";
import { supabase } from "../lib/supabase";

const CATS = ["F1", "F2", "F3", "F4", "F5", "F6"];
type Tab = "albo" | "wins" | "records" | "edit";

const seasonOf = (t: Row) => `${t.year}${t.season_label ? ` · ${t.season_label}` : ""}`;

export default function HallOfFame() {
  const { can } = useAuth();
  const [tab, setTab] = useState<Tab>("albo");
  const [cat, setCat] = useState("F1");
  const [winCat, setWinCat] = useState("");
  const titles = useRows("hof_titles", "year");
  const drivers = useRows("drivers", "nickname");
  const [wins, setWins] = useState<Row[]>([]);

  useEffect(() => {
    let alive = true;
    void supabase.rpc("hof_win_ranking", { p_category: winCat || null }).then(({ data }) => { if (alive) setWins((data ?? []) as Row[]); });
    return () => { alive = false; };
  }, [winCat]);

  const nick = (id: unknown) => drivers.rows.find((d) => d.id === id)?.nickname as string | undefined;
  // Nome mostrato: pilota attuale se collegato, altrimenti nome storico
  const shown = (t: Row, i: number) => nick(t.driver_ids?.[i]) ?? t.driver_names?.[i] ?? "?";

  const byCat = (kind: string) => titles.rows
    .filter((t) => t.kind === kind && t.category_code === cat)
    .sort((a, b) => b.year - a.year || String(b.season_label ?? "").localeCompare(String(a.season_label ?? "")));

  // Record: titoli piloti, titoli costruttori per pilota, titoli per scuderia
  const records = useMemo(() => {
    const count = (kind: string, onlyFirst: boolean) => {
      const m = new Map<string, { name: string; n: number; list: string[] }>();
      titles.rows.filter((t) => t.kind === kind && t.status === "confirmed").forEach((t) => {
        (t.driver_names as string[]).forEach((_, i) => {
          if (onlyFirst && i > 0) return;
          const key = (t.driver_ids?.[i] as string) || String(t.driver_names[i]).toLowerCase();
          const e = m.get(key) ?? { name: shown(t, i), n: 0, list: [] as string[] };
          e.n++; e.list.push(`${t.category_code} ${seasonOf(t)}`);
          m.set(key, e);
        });
      });
      return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
    };
    const teams = (kind: string) => {
      const m = new Map<string, number>();
      titles.rows.filter((t) => t.kind === kind && t.status === "confirmed" && t.team_name).forEach((t) => m.set(t.team_name, (m.get(t.team_name) ?? 0) + 1));
      return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    };
    return { drv: count("driver", false), con: count("constructor", false), teamD: teams("driver"), teamC: teams("constructor") };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [titles.rows, drivers.rows]);

  const toVerify = titles.rows.filter((t) => t.status === "to_verify");

  return (
    <>
      <h2>Hall of Fame</h2>
      <div className="tabs">
        <button className={tab === "albo" ? "active" : ""} onClick={() => setTab("albo")}>Albo d'oro</button>
        <button className={tab === "wins" ? "active" : ""} onClick={() => setTab("wins")}>Vittorie di sempre</button>
        <button className={tab === "records" ? "active" : ""} onClick={() => setTab("records")}>Record</button>
        {can("standings", "update") && <button className={tab === "edit" ? "active" : ""} onClick={() => setTab("edit")}>Modifica albo</button>}
      </div>

      {toVerify.length > 0 && tab !== "edit" && (
        <div className="warn"><strong>Da verificare:</strong><ul>{toVerify.map((t) => <li key={t.id}>{t.category_code} {seasonOf(t)} – {t.driver_names.join(" e ")}: {t.notes}</li>)}</ul></div>
      )}

      {tab === "albo" && (
        <>
          <div className="pills pills-fill" role="group" aria-label="Categoria">
            {CATS.map((c) => <button key={c} className={cat === c ? "active" : ""} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}
          </div>
          <div className="panel-grid">
            <section className="card panel">
              <header className="panel-head"><h3>Campioni piloti {cat}</h3><span className="muted count">{byCat("driver").length} titoli</span></header>
              <div className="table-wrap"><table>
                <thead><tr><th>Stagione</th><th>Campione</th><th>Scuderia</th></tr></thead>
                <tbody>
                  {byCat("driver").map((t) => (
                    <tr key={t.id}>
                      <td className="muted">{seasonOf(t)}</td>
                      <td><strong>{shown(t, 0)}</strong>{t.status === "to_verify" && <span className="badge off" style={{ marginLeft: 8 }}>da verificare</span>}</td>
                      <td className="muted">{t.team_name ?? ""}</td>
                    </tr>
                  ))}
                  {byCat("driver").length === 0 && <tr><td colSpan={3} className="muted">Nessun titolo.</td></tr>}
                </tbody>
              </table></div>
            </section>
            <section className="card panel">
              <header className="panel-head"><h3>Campioni costruttori {cat}</h3><span className="muted count">{byCat("constructor").length} titoli</span></header>
              <div className="table-wrap"><table>
                <thead><tr><th>Stagione</th><th>Scuderia</th><th>Piloti</th></tr></thead>
                <tbody>
                  {byCat("constructor").map((t) => (
                    <tr key={t.id}>
                      <td className="muted">{seasonOf(t)}</td>
                      <td><strong>{t.team_name}</strong></td>
                      <td>{(t.driver_names as string[]).map((_, i) => shown(t, i)).join(" e ")}</td>
                    </tr>
                  ))}
                  {byCat("constructor").length === 0 && <tr><td colSpan={3} className="muted">Nessun titolo.</td></tr>}
                </tbody>
              </table></div>
            </section>
          </div>
        </>
      )}

      {tab === "wins" && (
        <>
          <div className="pills pills-fill" role="group" aria-label="Categoria">
            <button className={winCat === "" ? "active" : ""} aria-pressed={winCat === ""} onClick={() => setWinCat("")}>Tutte</button>
            {CATS.map((c) => <button key={c} className={winCat === c ? "active" : ""} aria-pressed={winCat === c} onClick={() => setWinCat(c)}>{c}</button>)}
          </div>
          <section className="crud">
          <div className="row between"><h3>Vittorie di sempre <span className="muted count">{wins.length} piloti</span></h3></div>
          <p className="small-note">Storico dal foglio DSP fino al 2025, più le vittorie in Gara della stagione in corso calcolate dai risultati caricati.</p>
          <div className="card table-wrap">
            <table>
              <thead><tr><th>#</th><th>Pilota</th><th>Fino al 2025</th><th>Stagione in corso</th><th>Totale</th></tr></thead>
              <tbody>
                {wins.map((w, i) => (
                  <tr key={`${w.driver_id ?? w.name}-${i}`}>
                    <td><strong>{i + 1}</strong></td>
                    <td>{w.name}{w.driver_id ? "" : <span className="muted"> · storico</span>}</td>
                    <td>{w.past_wins}</td>
                    <td>{w.current_wins || "—"}</td>
                    <td><strong>{w.total}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </section>
        </>
      )}

      {tab === "records" && (
        <div className="panel-grid">
          <section className="card panel">
            <header className="panel-head"><h3>Più titoli piloti</h3></header>
            <div className="table-wrap fit"><table><tbody>{records.drv.slice(0, 15).map((r) => <tr key={r.name}><td><strong>{r.name}</strong><div className="small-note" style={{ margin: 0 }}>{r.list.join(", ")}</div></td><td><strong>{r.n}</strong></td></tr>)}</tbody></table></div>
          </section>
          <section className="card panel">
            <header className="panel-head"><h3>Più titoli costruttori (piloti)</h3></header>
            <div className="table-wrap fit"><table><tbody>{records.con.slice(0, 15).map((r) => <tr key={r.name}><td><strong>{r.name}</strong><div className="small-note" style={{ margin: 0 }}>{r.list.join(", ")}</div></td><td><strong>{r.n}</strong></td></tr>)}</tbody></table></div>
          </section>
          <section className="card panel">
            <header className="panel-head"><h3>Scuderie: titoli piloti</h3></header>
            <div className="table-wrap fit"><table><tbody>{records.teamD.map(([t, n]) => <tr key={t}><td>{t}</td><td><strong>{n}</strong></td></tr>)}</tbody></table></div>
          </section>
          <section className="card panel">
            <header className="panel-head"><h3>Scuderie: titoli costruttori</h3></header>
            <div className="table-wrap fit"><table><tbody>{records.teamC.map(([t, n]) => <tr key={t}><td>{t}</td><td><strong>{n}</strong></td></tr>)}</tbody></table></div>
          </section>
          <section className="card panel">
            <header className="panel-head"><h3>Più vittorie di sempre</h3></header>
            <div className="table-wrap fit"><table><tbody>{wins.slice(0, 10).map((w, i) => <tr key={`${w.name}-${i}`}><td>{w.name}</td><td><strong>{w.total}</strong></td></tr>)}</tbody></table></div>
          </section>
        </div>
      )}

      {tab === "edit" && (
        <CrudPage
          title="Titoli dell'albo d'oro" table="hof_titles" module="standings" orderBy="year" newLabel="Nuovo titolo"
          onChanged={() => void titles.reload()}
          defaults={{ kind: "driver", status: "confirmed" }}
          fields={[
            { key: "kind", label: "Tipo", type: "select", options: [{ value: "driver", label: "Campione piloti" }, { value: "constructor", label: "Campione costruttori" }], required: true },
            { key: "category_code", label: "Categoria (F1, F2…)", required: true },
            { key: "year", label: "Anno", type: "number", required: true },
            { key: "season_label", label: "Stagione (Season 1, Xbox…)", help: "Solo se nell'anno ci sono due campionati" },
            { key: "team_name", label: "Scuderia" },
            { key: "status", label: "Stato", type: "select", options: [{ value: "confirmed", label: "Confermato" }, { value: "to_verify", label: "Da verificare" }], required: true },
            { key: "notes", label: "Note", type: "textarea" },
          ]}
          columns={[
            { key: "category_code", label: "Cat." },
            { key: "year", label: "Stagione", render: (r) => seasonOf(r) },
            { key: "kind", label: "Tipo", render: (r) => (r.kind === "driver" ? "Piloti" : "Costruttori") },
            { key: "driver_names", label: "Piloti", render: (r) => (r.driver_names as string[]).join(" e ") },
            { key: "team_name", label: "Scuderia" },
            { key: "status", label: "Stato", render: (r) => (r.status === "to_verify" ? <span className="badge off">da verificare</span> : "Confermato") },
          ]}
          searchText={(r) => (r.driver_names as string[]).join(" ")}
        />
      )}
    </>
  );
}
