import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import DiscordChannels from "../components/DiscordChannels";
import DiscordPublish from "../components/DiscordPublish";
import DriverTag from "../components/DriverTag";
import wordmark from "../assets/dsp-logo-testo.jpg";
import { useAuth } from "../lib/auth";
import { textOn } from "../lib/color";
import { renderTablePng } from "../lib/discord";
import { exportCsv, exportExcel, saveBytes, type Table } from "../lib/exporter";
import { useGame } from "../lib/game";
import { CATEGORY_LOGOS } from "../lib/logos";
import { itDate, useRows } from "../lib/options";
import { useSeasons } from "../lib/seasons";
import { buildTable, sessionLabel, TABLE_KINDS, type TableKind } from "../lib/tables";

export default function Exports() {
  const { game } = useGame();
  const { profile, can } = useAuth();
  const s = useSeasons();
  const champId = s.season?.championship_id as string | undefined;
  const cats = useRows("categories", "sort_order", (q) => q.eq("championship_id", champId), champId, !!champId);
  const [categoryId, setCategoryId] = useState("");
  const catRow = cats.rows.find((c) => c.id === categoryId) ?? cats.rows[0];
  const cat = (catRow?.id as string) ?? "";
  const events = useRows("events", "starts_on", (q) => q.eq("season_id", s.seasonId).eq("category_id", cat).eq("kind", "race"), `${s.seasonId}:${cat}`, !!s.seasonId && !!cat);
  const eventIds = events.rows.map((e) => e.id as string);
  const sessions = useRows("sessions", "created_at", (q) => q.in("event_id", eventIds), eventIds.join(","), eventIds.length > 0);
  const [kind, setKind] = useState<TableKind>("drivers");
  const [sessionId, setSessionId] = useState("");
  const [roundId, setRoundId] = useState("");
  const [table, setTable] = useState<Table | null>(null);
  const [publicTable, setPublicTable] = useState<Table | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [printing, setPrinting] = useState(false);

  const label = `${s.options.find((o) => o.value === s.seasonId)?.label ?? ""} · ${catRow?.name ?? ""}`;
  const sessOptions = [...sessions.rows].sort((a, b) => sessionLabel(a, events.rows).localeCompare(sessionLabel(b, events.rows), "it", { numeric: true }));
  const logo = catRow?.logo_key ? CATEGORY_LOGOS[catRow.logo_key as string] : undefined;
  const topic = TABLE_KINDS.find((k) => k.value === kind)!.topic;

  useEffect(() => {
    if (!s.seasonId || !cat) { setTable(null); setPublicTable(null); return; }
    let alive = true;
    const ctx = { seasonId: s.seasonId, categoryId: cat, catCode: (catRow?.code as string) ?? "", label, sessionId, eventId: kind === "penalties" ? roundId : undefined };
    (async () => {
      const t = await buildTable(kind, ctx);
      // versione per Discord: le decisioni escono senza motivazione
      const p = kind === "penalties" ? await buildTable(kind, { ...ctx, publicView: true }) : t;
      if (alive) { setTable(t); setPublicTable(p); }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, s.seasonId, cat, sessionId, roundId, label, sessions.rows]);

  async function doExcel(csv = false) {
    if (!table) return;
    try {
      const ok = await (csv ? exportCsv(table) : exportExcel(table));
      setMsg(ok ? { ok: true, text: "File salvato." } : null);
    } catch (e) {
      setMsg({ ok: false, text: `Salvataggio non riuscito: ${e instanceof Error ? e.message : String(e)}` });
    }
  }
  async function doImage() {
    if (!table) return;
    try {
      const png = new Uint8Array(await (await renderTablePng(table, logo)).arrayBuffer());
      const ok = await saveBytes(`${table.title.replace(/[\\/:*?"<>|]+/g, "-").trim()}.png`, png);
      setMsg(ok ? { ok: true, text: "Immagine salvata." } : null);
    } catch (e) {
      setMsg({ ok: false, text: `Salvataggio non riuscito: ${e instanceof Error ? e.message : String(e)}` });
    }
  }
  function doPrint() {
    setPrinting(true);
    setTimeout(() => { window.print(); setPrinting(false); }, 300);
  }

  return (
    <>
      <h2>Esportazioni{game ? ` – ${game.name}` : ""}</h2>
      <div className="filters">
        <label>Stagione
          <select value={s.seasonId} onChange={(e) => s.setSeasonId(e.target.value)}>
            {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label>Cosa esportare
          <select value={kind} onChange={(e) => setKind(e.target.value as TableKind)}>
            {TABLE_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </label>
        {kind === "race" && (
          <label>Gara
            <select value={sessionId || (sessOptions[sessOptions.length - 1]?.id ?? "")} onChange={(e) => setSessionId(e.target.value)}>
              {sessOptions.length === 0 && <option value="">— nessun risultato caricato —</option>}
              {sessOptions.map((x) => <option key={x.id} value={x.id}>{sessionLabel(x, events.rows)}</option>)}
            </select>
          </label>
        )}
        {kind === "penalties" && (
          <label>Round
            <select value={roundId} onChange={(e) => setRoundId(e.target.value)}>
              <option value="">Tutti</option>
              {events.rows.map((e) => <option key={e.id} value={e.id}>R{e.round_number} · {e.title}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="pills" role="group" aria-label="Categoria">
        {cats.rows.map((c) => <button key={c.id} className={cat === c.id ? "active" : ""} aria-pressed={cat === c.id} onClick={() => setCategoryId(c.id)}>{c.code}</button>)}
      </div>
      <div className="row" style={{ flexWrap: "wrap", marginBottom: 14 }}>
        <button className="btn primary" disabled={!table?.rows.length} onClick={() => void doImage()}>Scarica immagine</button>
        <button className="btn" disabled={!table?.rows.length} onClick={doPrint}>Salva PDF</button>
        <button className="btn" disabled={!table?.rows.length} onClick={() => void doExcel()}>Scarica Excel</button>
        <button className="btn" disabled={!table?.rows.length} onClick={() => void doExcel(true)}>Scarica CSV</button>
      </div>
      <p className="small-note">Immagine e PDF sono a colori nello stile DSP. Per il PDF scegli "Salva come PDF" (o "Microsoft Print to PDF") come stampante. Excel e CSV contengono solo i dati.</p>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}

      {can("exports", "create") && <DiscordPublish table={publicTable} topic={topic} logo={logo} />}
      {kind === "penalties" && <p className="small-note">Su Discord le decisioni escono senza motivazione e senza le "nessuna azione".</p>}

      {table && <TableView t={table} />}
      {table && printing && createPortal(
        <div className="print-area">
          <div className="print-head">
            <img src={wordmark} alt="DSP eSport Community" />
            <div>
              <h1>{table.title}</h1>
              <p>{table.subtitle}</p>
            </div>
            {logo && <img className="print-cat" src={logo} alt="" />}
          </div>
          <TableView t={table} print />
          <p className="print-foot">DSP eSport Community · generato il {itDate(new Date().toISOString().slice(0, 10))}</p>
        </div>,
        document.body,
      )}
      {profile?.role === "admin" && <DiscordChannels />}
    </>
  );
}

function TableView({ t, print }: { t: Table; print?: boolean }) {
  return (
    <div className={print ? "" : "card table-wrap"}>
      <table className={print ? "print-table" : ""}>
        <thead><tr>{t.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {t.rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>
                  {j === t.colorCol
                    ? (print
                      ? <span className="print-tag" style={t.colors?.[i] ? { background: t.colors[i]!, color: textOn(t.colors[i]) } : undefined}>{c}</span>
                      : <DriverTag name={String(c ?? "")} color={t.colors?.[i]} />)
                    : c === null ? "" : String(c)}
                </td>
              ))}
            </tr>
          ))}
          {t.rows.length === 0 && <tr><td colSpan={t.columns.length} className="muted">Nessun dato.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
