import { useEffect, useMemo, useState } from "react";
import TrackOutline from "./TrackOutline";
import { EmptyState } from "./ui";
import { itDate } from "../lib/options";
import { BOP_CLASSES, BOP_COLS, bopCell, bopChanges, bopTrackFor, effect, signed, type BopCol, type BopTrack } from "../lib/lmuBop";
import { supabase } from "../lib/supabase";
import { openLink } from "../lib/twitch";

type Version = { article_id: string; version: string; valid_from: string | null; page_url: string | null };

const Delta = ({ col, delta }: { col?: BopCol; delta: number }) => {
  const e = effect(col, delta);
  return <span className={`bop-delta ${e}`}>{delta > 0 ? "▲" : "▼"} {signed(delta)}</span>;
};

/** Balance of Performance di Le Mans Ultimate: si aggiorna da solo dalla guida ufficiale (funzione "lmu-bop"). */
export default function BopPanel({ eventTrack }: { eventTrack?: string | null }) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [verId, setVerId] = useState("");
  const [loaded, setLoaded] = useState<{ id: string; tracks: BopTrack[] } | null>(null);
  const [track, setTrack] = useState("");
  const [cls, setCls] = useState("HYPERCAR");
  const [err, setErr] = useState("");

  useEffect(() => {
    void supabase.from("lmu_bop").select("article_id,version,valid_from,page_url").order("published_at", { ascending: false }).then(({ data, error }) => {
      if (error) setErr(error.message);
      const l = (data ?? []) as Version[];
      setVersions(l); setVerId((v) => v || l[0]?.article_id || "");
    });
  }, []);
  useEffect(() => {
    if (!verId) return;
    let live = true;
    void supabase.from("lmu_bop").select("tracks").eq("article_id", verId).maybeSingle().then(({ data, error }) => {
      if (!live) return;
      if (error) { setErr(error.message); return; }
      setErr(""); setLoaded({ id: verId, tracks: ((data as { tracks?: BopTrack[] } | null)?.tracks ?? []) });
    });
    return () => { live = false; };
  }, [verId]);

  const tracks = useMemo(() => loaded?.tracks ?? [], [loaded]);
  const changes = useMemo(() => bopChanges(tracks), [tracks]);
  const cur = tracks.find((t) => t.circuito === track) ?? bopTrackFor(tracks, eventTrack) ?? tracks[0];
  const ver = versions?.find((v) => v.article_id === verId);
  const cols = BOP_COLS[cls] ?? [];
  const rows = cur?.righe.filter((r) => r.classe === cls) ?? [];

  if (err) return <p className="alert">{err}</p>;
  if (!versions || (verId && !loaded)) return <p className="muted">Caricamento…</p>;
  if (!cur) return <EmptyState title="BoP non ancora disponibile.">Compare qui appena viene letto dalla guida ufficiale di Le Mans Ultimate.</EmptyState>;
  return (
    <section>
      <div className="row between" style={{ flexWrap: "wrap", marginBottom: 12 }}>
        <p className="muted small" style={{ margin: 0 }}>Limiti ufficiali di peso, potenza ed energia, circuito per circuito. Si aggiorna da solo quando esce un nuovo documento.</p>
        {ver?.page_url && <button className="btn small" onClick={() => void openLink(ver.page_url as string)}>Documento ufficiale</button>}
      </div>
      <div className="form-grid">
        <label>Circuito
          <select value={cur.circuito} onChange={(e) => setTrack(e.target.value)}>{tracks.map((t) => <option key={t.circuito} value={t.circuito}>{t.circuito}</option>)}</select>
        </label>
        <label>Versione
          <select value={verId} onChange={(e) => setVerId(e.target.value)}>{versions.map((v) => <option key={v.article_id} value={v.article_id}>{v.version}{v.valid_from ? ` · ${itDate(v.valid_from)}` : ""}</option>)}</select>
        </label>
      </div>
      <div className="row" style={{ gap: 12, margin: "14px 0", flexWrap: "wrap" }}>
        <TrackOutline names={[cur.circuito]} size={72} />
        <div style={{ minWidth: 0 }}>
          <h3 style={{ margin: 0 }}>{cur.circuito}</h3>
          {cur.varianti && <p className="muted small" style={{ margin: "2px 0" }}>{cur.varianti}</p>}
          {cur.gomme.length > 0 && <p className="muted small" style={{ margin: "2px 0" }}>Gomme da asciutto: {cur.gomme.join(", ")}</p>}
        </div>
      </div>
      <div className="tabs">
        {BOP_CLASSES.map((c) => <button key={c.v} className={cls === c.v ? "active" : ""} aria-pressed={cls === c.v} onClick={() => setCls(c.v)}>{c.l}</button>)}
      </div>
      <div className="card table-wrap">
        <table className="bop-table">
          <thead><tr><th>Auto</th>{cols.map((c, i) => <th key={i}>{c.label}{c.unit && <span className="muted"> {c.unit}</span>}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.marca}${r.auto}`}>
                <td><strong>{r.marca}</strong> {r.auto}</td>
                {cols.map((c, i) => { const v = bopCell(r.valori[i]); return <td key={i}>{v.value}{v.delta ? <> <Delta col={c} delta={v.delta} /></> : null}</td>; })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">Verde: la modifica aiuta l'auto. Rosso: la penalizza. Il peso comprende il pilota (82 kg).</p>
      <details className="card" style={{ padding: 14 }}>
        <summary><strong>Cosa è cambiato in questa versione</strong> <span className="badge">{changes.length}</span></summary>
        {changes.length ? (
          <ul className="bop-changes">
            {[...new Set(changes.map((c) => c.circuito))].map((name) => (
              <li key={name}>
                <button className="btn small" onClick={() => { setTrack(name); setCls(changes.find((c) => c.circuito === name)?.classe ?? cls); }}>{name}</button>
                {changes.filter((c) => c.circuito === name).map((c, i) => (
                  <span key={i}><strong>{c.nome}</strong> · <span>{c.col.label}</span> {c.value} <Delta col={c.col} delta={c.delta} /></span>
                ))}
              </li>
            ))}
          </ul>
        ) : <p className="muted small">Il documento non segna nessuna modifica.</p>}
      </details>
    </section>
  );
}
