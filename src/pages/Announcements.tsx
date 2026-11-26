import { useEffect, useState } from "react";
import type { Row } from "../components/CrudPage";
import { useAuth } from "../lib/auth";
import { ANNOUNCEMENT_KINDS, kindOf, renderAnnouncementCanvas } from "../lib/announcementImage";
import { CATEGORY_LOGOS } from "../lib/logos";
import { itDate, useRows } from "../lib/options";
import { useSeasons } from "../lib/seasons";
import { supabase } from "../lib/supabase";

const SIGNATURE = "La Direzione Gara · DSP eSport Community";
const today = () => new Date().toISOString().slice(0, 10);
type Draft = { id?: string; version?: number; kind: string; title: string; body: string; category_id: string; event_id: string; signature: string; issued_on: string };
const blank = (): Draft => ({ kind: "info", title: "", body: "", category_id: "", event_id: "", signature: SIGNATURE, issued_on: today() });

// Un comunicato come immagine (anteprima e pubblicazione usano lo stesso disegno)
export async function announcementPng(a: Row, cats: Row[], events: Row[]): Promise<Blob> {
  const cat = cats.find((c) => c.id === a.category_id);
  const ev = events.find((e) => e.id === a.event_id);
  const cv = await renderAnnouncementCanvas(a, { categoryCode: cat?.code as string | undefined, eventLabel: ev ? `R${ev.round_number} ${ev.title}` : undefined }, cat?.logo_key ? CATEGORY_LOGOS[cat.logo_key as string] : undefined);
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("Immagine non creata"))), "image/png"));
}

export default function Announcements() {
  const { can } = useAuth();
  const s = useSeasons();
  const champId = s.season?.championship_id as string | undefined;
  const list = useRows("announcements", "number", (q) => q.eq("championship_id", champId), champId, !!champId);
  const cats = useRows("categories", "sort_order", (q) => q.eq("championship_id", champId), champId, !!champId);
  const events = useRows("events", "starts_on", (q) => q.eq("season_id", s.seasonId), s.seasonId, !!s.seasonId);
  const [d, setD] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [preview, setPreview] = useState("");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const catEvents = events.rows.filter((e) => !d?.category_id || e.category_id === d.category_id);
  const upd = (p: Partial<Draft>) => setD((x) => (x ? { ...x, ...p } : x));
  const asRow = (x: Draft): Row => ({ ...x, number: list.rows.find((r) => r.id === x.id)?.number ?? "—" });

  async function showPreview(x: Draft) {
    try {
      const b = await announcementPng(asRow(x), cats.rows, events.rows);
      if (preview) URL.revokeObjectURL(preview);
      setPreview(URL.createObjectURL(b));
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
  }
  async function save() {
    if (!d || !champId) return;
    if (!d.title.trim()) return setMsg({ ok: false, text: "Scrivi il titolo del comunicato." });
    setBusy(true); setMsg(null);
    const v = { kind: d.kind, title: d.title.trim(), body: d.body, category_id: d.category_id || null, event_id: d.event_id || null, signature: d.signature.trim() || SIGNATURE, issued_on: d.issued_on || today() };
    const r = d.id
      ? await supabase.from("announcements").update(v).eq("id", d.id).eq("version", d.version).select("id")
      : await supabase.from("announcements").insert({ ...v, championship_id: champId, number: 0 }).select("id");
    setBusy(false);
    if (r.error) return setMsg({ ok: false, text: r.error.message });
    if (d.id && !(r.data?.length)) return setMsg({ ok: false, text: "Il comunicato è stato modificato da un altro utente: ricarica e riprova." });
    setD(null); setPreview(""); list.reload(); setMsg({ ok: true, text: "Comunicato salvato. Per pubblicarlo su Discord vai in Esportazioni → Comunicato." });
  }
  async function remove(x: Row) {
    if (!window.confirm(`Eliminare il comunicato N. ${x.number}?`)) return;
    const { error } = await supabase.from("announcements").delete().eq("id", x.id);
    if (error) setMsg({ ok: false, text: error.message }); else { list.reload(); setMsg({ ok: true, text: "Comunicato eliminato." }); }
  }
  const edit = (x: Row) => { setPreview(""); setD({ id: x.id, version: x.version, kind: x.kind, title: x.title, body: x.body ?? "", category_id: x.category_id ?? "", event_id: x.event_id ?? "", signature: x.signature ?? SIGNATURE, issued_on: x.issued_on }); };

  return (
    <>
      <h2>Comunicati</h2>
      <p className="small-note">I comunicati ufficiali della direzione gara. Il numero è progressivo. Nel testo: una riga che inizia con "- " diventa un elenco puntato, **parola** diventa grassetto, una riga vuota separa i paragrafi. Si pubblicano su Discord da Esportazioni → Comunicato.</p>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
      {can("announcements", "create") && !d && <button className="btn primary" onClick={() => { setPreview(""); setD(blank()); }}>Nuovo comunicato</button>}

      {d && (
        <section className="card" style={{ margin: "14px 0" }}>
          <h3>{d.id ? "Modifica comunicato" : "Nuovo comunicato"}</h3>
          <div className="filters">
            <label>Tipo
              <select value={d.kind} onChange={(e) => upd({ kind: e.target.value })}>{ANNOUNCEMENT_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select>
            </label>
            <label>Data<input type="date" value={d.issued_on} onChange={(e) => upd({ issued_on: e.target.value })} /></label>
            <label>Categoria (facoltativa)
              <select value={d.category_id} onChange={(e) => upd({ category_id: e.target.value, event_id: "" })}>
                <option value="">— nessuna —</option>{cats.rows.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </select>
            </label>
            <label>Gara (facoltativa)
              <select value={d.event_id} onChange={(e) => upd({ event_id: e.target.value })}>
                <option value="">— nessuna —</option>{catEvents.map((e) => <option key={e.id} value={e.id}>R{e.round_number} · {e.title}</option>)}
              </select>
            </label>
          </div>
          <label>Titolo<input maxLength={120} value={d.title} onChange={(e) => upd({ title: e.target.value })} /></label>
          <label>Testo<textarea rows={9} value={d.body} onChange={(e) => upd({ body: e.target.value })} placeholder={"Scrivi il testo.\n\n- primo punto\n- secondo punto con **grassetto**"} /></label>
          <label>Firma<input maxLength={120} value={d.signature} onChange={(e) => upd({ signature: e.target.value })} /></label>
          <div className="row" style={{ flexWrap: "wrap", marginTop: 10 }}>
            <button className="btn primary" disabled={busy} onClick={() => void save()}>Salva</button>
            <button className="btn" onClick={() => void showPreview(d)}>Anteprima immagine</button>
            <button className="btn" disabled={busy} onClick={() => { setD(null); setPreview(""); }}>Annulla</button>
          </div>
          {preview && <img className="discord-preview" src={preview} alt="Anteprima del comunicato" />}
        </section>
      )}

      {[...list.rows].reverse().map((a) => {
        const k = kindOf(a.kind);
        return (
          <section key={a.id} className="card" style={{ margin: "12px 0" }}>
            <div className="row between" style={{ flexWrap: "wrap" }}>
              <div>
                <span className="podium" style={{ background: "#111", color: "#fff", marginRight: 8 }}>N. {a.number}</span>
                <span className="podium" style={{ background: k.color, color: "#fff", marginRight: 8 }}>{k.label.toUpperCase()}</span>
                <strong>{a.title}</strong>
                <div className="small-note">{itDate(a.issued_on)}{a.category_id ? ` · ${cats.rows.find((c) => c.id === a.category_id)?.code ?? ""}` : ""}{a.discord_posted_at ? " · pubblicato su Discord" : ""}</div>
              </div>
              <div className="row">
                {can("announcements", "update") && <button className="btn small" onClick={() => edit(a)}>Modifica</button>}
                {can("announcements", "delete") && <button className="btn small" onClick={() => void remove(a)}>Elimina</button>}
              </div>
            </div>
          </section>
        );
      })}
      {list.rows.length === 0 && <p className="muted">Nessun comunicato.</p>}
    </>
  );
}
