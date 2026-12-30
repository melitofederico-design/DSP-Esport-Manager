import { dayRome } from "../lib/romeDate";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import AnnouncementExport from "../components/AnnouncementExport";
import DiscordChannels from "../components/DiscordChannels";
import DiscordPublish from "../components/DiscordPublish";
import DriverTag from "../components/DriverTag";
import Modal from "../components/Modal";
import ZoomImage from "../components/ZoomImage";
import wordmark from "../assets/dsp-logo-testo.jpg";
import mascot from "../assets/dsp-logo-mascotte.jpg";
import trackTitan from "../assets/sponsors/track-titan.png";
import directDrive from "../assets/sponsors/directdrive.png";
import { useAuth } from "../lib/auth";
import { textOn } from "../lib/color";
import { PODIUM, renderPdfPages, renderTablesPng } from "../lib/discord";
import { exportCsv, exportExcel, exportExcelMulti, saveBytes, savedText, type Table } from "../lib/exporter";
import { useGame } from "../lib/game";
import { CATEGORY_LOGOS } from "../lib/logos";
import { itDate, useRows } from "../lib/options";
import { imagesToPdf } from "../lib/pdf";
import { isAndroid } from "../lib/supabase";
import { useSeasons } from "../lib/seasons";
import { buildTables, sessionLabel, TABLE_KINDS, type TableKind } from "../lib/tables";
import { HowTo } from "../components/PhoneFold";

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
  const [kind, setKind] = useState<TableKind | "announcement">("drivers");
  const [sessionId, setSessionId] = useState("");
  const [roundId, setRoundId] = useState("");
  const [tables, setTables] = useState<Table[]>([]);
  const [publicTables, setPublicTables] = useState<Table[]>([]);
  const table: Table | null = tables[0] ?? null;
  const hasRows = tables.some((t) => t.rows.length > 0);
  const multi = tables.length > 1;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [printing, setPrinting] = useState(false);
  // anteprima dell'immagine (la stessa che si scarica), senza salvarla
  const [preview, setPreview] = useState<{ url: string; png: Blob } | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  const label = `${s.options.find((o) => o.value === s.seasonId)?.label ?? ""} · ${catRow?.name ?? ""}`;
  const sessOptions = [...sessions.rows].sort((a, b) => sessionLabel(a, events.rows).localeCompare(sessionLabel(b, events.rows), "it", { numeric: true }));
  const logo = catRow?.logo_key ? CATEGORY_LOGOS[catRow.logo_key as string] : undefined;
  const isAnn = kind === "announcement";
  const topic = TABLE_KINDS.find((k) => k.value === kind)?.topic ?? "standings";

  useEffect(() => {
    if (isAnn || !s.seasonId || !cat) { setTables([]); setPublicTables([]); return; }
    let alive = true;
    const ctx = { seasonId: s.seasonId, categoryId: cat, catCode: (catRow?.code as string) ?? "", label, sessionId, eventId: kind === "penalties" ? roundId : undefined };
    (async () => {
      try {
      const t = await buildTables(kind as TableKind, ctx);
      // versione per Discord: le decisioni escono senza motivazione
      const p = kind === "penalties" ? await buildTables(kind as TableKind, { ...ctx, publicView: true }) : t;
      if (alive) { setTables(t); setPublicTables(p); }
      } catch (e) {
        // mai una tabella a metà: niente da esportare finché i dati non si leggono
        if (alive) { setTables([]); setPublicTables([]); setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, s.seasonId, cat, sessionId, roundId, label, sessions.rows]);

  const fileTitle = () => (multi ? `${tables[0].title} e classifiche` : table?.title ?? "DSP");
  async function doExcel(csv = false) {
    if (!table) return;
    setMsg({ ok: true, text: "Salvataggio in corso…" });
    try {
      const where = await (csv ? exportCsv(table) : multi ? exportExcelMulti(tables, fileTitle()) : exportExcel(table));
      setMsg(where === null ? null : { ok: true, text: savedText("file", where) });
    } catch (e) {
      setMsg({ ok: false, text: `Salvataggio non riuscito: ${e instanceof Error ? e.message : String(e)}` });
    }
  }
  async function showPreview() {
    if (!table) return;
    setPreviewBusy(true); setMsg(null);
    try {
      const png = await renderTablesPng(tables, logo);
      setPreview({ url: URL.createObjectURL(png), png });
    } catch (e) {
      setMsg({ ok: false, text: `Anteprima non riuscita: ${e instanceof Error ? e.message : String(e)}` });
    }
    setPreviewBusy(false);
  }
  async function doPdfFile() {
    if (!table) return;
    setMsg({ ok: true, text: "Preparo il PDF…" });
    try {
      const pdf = imagesToPdf(await renderPdfPages(tables, logo));
      const where = await saveBytes(`${fileTitle().replace(/[\\/:*?"<>|]+/g, "-").trim()}.pdf`, pdf);
      setMsg(where === null ? null : { ok: true, text: savedText("file", where) });
    } catch (e) {
      setMsg({ ok: false, text: `PDF non riuscito: ${e instanceof Error ? e.message : String(e)}` });
    }
  }
  async function doImage(ready?: Blob) {
    if (!table) return;
    setMsg({ ok: true, text: "Salvataggio in corso…" });
    try {
      const png = new Uint8Array(await (ready ?? await renderTablesPng(tables, logo)).arrayBuffer());
      const where = await saveBytes(`${fileTitle().replace(/[\\/:*?"<>|]+/g, "-").trim()}.png`, png);
      setMsg(where === null ? null : { ok: true, text: savedText("image", where) });
    } catch (e) {
      setMsg({ ok: false, text: `Salvataggio non riuscito: ${e instanceof Error ? e.message : String(e)}` });
    }
  }
  function doPrint() {
    // Android: la WebView non stampa, quindi il PDF si crea qui (una pagina-immagine per tabella) e si salva
    if (isAndroid) { void doPdfFile(); return; }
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
          <select value={kind} onChange={(e) => setKind(e.target.value as TableKind | "announcement")}>
            {TABLE_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            {can("announcements", "view") && <option value="announcement">Comunicato</option>}
          </select>
        </label>
        {(kind === "race" || kind === "pack") && (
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
      {isAnn && <AnnouncementExport champId={champId} seasonId={s.seasonId} />}
      {!isAnn && <>
      <div className="pills" role="group" aria-label="Categoria">
        {cats.rows.map((c) => <button key={c.id} className={cat === c.id ? "active" : ""} aria-pressed={cat === c.id} onClick={() => setCategoryId(c.id)}>{c.code}</button>)}
      </div>
      <div className="row" style={{ flexWrap: "wrap", marginBottom: 14 }}>
        <button className="btn" disabled={!hasRows || previewBusy} onClick={() => void showPreview()}>{previewBusy ? "Preparo l'anteprima…" : "Anteprima immagine"}</button>
        <button className="btn primary" disabled={!hasRows} onClick={() => void doImage()}>Scarica immagine</button>
        <button className="btn" disabled={!hasRows} onClick={doPrint}>Salva PDF</button>
        <button className="btn" disabled={!hasRows} onClick={() => void doExcel()}>Scarica Excel</button>
        {!multi && <button className="btn" disabled={!hasRows} onClick={() => void doExcel(true)}>Scarica CSV</button>}
      </div>
      <HowTo>{multi ? "Gara + classifiche: un'unica immagine con le tre tabelle, un PDF con una pagina per tabella, un Excel con un foglio per tabella. " : ""}Immagine e PDF sono a colori nello stile DSP. {isAndroid ? "Sul telefono il PDF viene creato e salvato direttamente, senza stampante." : 'Per il PDF scegli "Salva come PDF" (o "Microsoft Print to PDF") come stampante.'} Excel e CSV contengono solo i dati.</HowTo>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
      {preview && (
        <Modal kicker="Anteprima" title={multi ? fileTitle() : table?.title ?? "Immagine"} size="wide" onClose={() => setPreview(null)}
          footer={<>
            <button className="btn" onClick={() => setPreview(null)}>Chiudi</button>
            <button className="btn primary" onClick={() => { const b = preview.png; setPreview(null); void doImage(b); }}>Scarica immagine</button>
          </>}>
          <ZoomImage src={preview.url} alt="Anteprima dell'immagine esportata" />
        </Modal>
      )}

      {can("exports", "create") && <DiscordPublish tables={publicTables} topic={topic} logo={logo} />}
      {kind === "penalties" && <p className="small-note">Su Discord le decisioni escono senza motivazione e senza le "nessuna azione".</p>}

      {tables.map((t) => (
        <section key={t.title} className="export-section">
          {multi && <h3>{t.title}</h3>}
          <TableView t={t} />
        </section>
      ))}
      </>}
      {!isAnn && hasRows && printing && createPortal(
        <div className="print-area">
          {tables.map((t, i) => (
            <div key={t.title} className={i > 0 ? "print-page" : ""}>
              <div className="print-head">
                <img src={wordmark} alt="DSP eSport Community" />
                <div>
                  <h1>{t.title}</h1>
                  <p>{t.subtitle}</p>
                </div>
                {logo && <img className="print-cat" src={logo} alt="" />}
              </div>
              <div className="print-hatch" />
              <TableView t={t} print />
              <div className="print-foot">
                <img className="print-mascot" src={mascot} alt="" />
                <span>DSP eSport Community · generato il {itDate(dayRome())}</span>
                <img className="print-sp" src={directDrive} alt="" />
                <img className="print-sp" src={trackTitan} alt="" />
              </div>
            </div>
          ))}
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
          {t.rows.map((r, i) => {
            const color = t.colors?.[i] ?? null;
            return (
              <tr key={i}>
                {r.map((c, j) => {
                  const text = c === null ? "" : String(c);
                  const pod = j === t.posCol ? PODIUM[Number(text)] : undefined;
                  return (
                    <td key={j}>
                      {pod ? <span className="podium" style={{ background: pod.bg, color: pod.fg }}>{text}</span>
                        : j === t.colorCol
                          ? (print
                            ? <span className="print-tag" style={color ? { background: color, color: textOn(color) } : undefined}>{text}</span>
                            : <DriverTag name={text} color={color} />)
                          : j === t.teamCol && color && text
                            ? <span className="team-mark"><span className="team-bar" style={{ background: color }} />{text}</span>
                            : text}
                    </td>
                  );
                })}
              </tr>
            );
          })}
          {t.rows.length === 0 && <tr><td colSpan={t.columns.length} className="muted">Nessun dato.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
