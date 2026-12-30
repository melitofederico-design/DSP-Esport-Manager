import { dayRome } from "../lib/romeDate";
import { useEffect, useState } from "react";
import type { Row } from "../components/CrudPage";
import { useAuth } from "../lib/auth";
import { ANNOUNCEMENT_KINDS, kindOf, renderAnnouncementCanvas } from "../lib/announcementImage";
import { CATEGORY_LOGOS } from "../lib/logos";
import { itDate, useRows } from "../lib/options";
import { useSeasons } from "../lib/seasons";
import { supabase } from "../lib/supabase";
import Modal, { ConfirmModal } from "../components/Modal";
import { HowTo } from "../components/PhoneFold";

const SIGNATURE = "La Direzione Gara · DSP eSport Community";
const today = () => dayRome();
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
  const [del, setDel] = useState<Row | null>(null);
  async function remove(x: Row) {
    setBusy(true);
    const { error } = await supabase.from("announcements").delete().eq("id", x.id);
    setBusy(false); setDel(null);
    if (error) setMsg({ ok: false, text: error.message }); else { list.reload(); setMsg({ ok: true, text: "Comunicato eliminato." }); }
  }
  const close = () => { setD(null); setPreview(""); };
  const edit = (x: Row) => { setPreview(""); setD({ id: x.id, version: x.version, kind: x.kind, title: x.title, body: x.body ?? "", category_id: x.category_id ?? "", event_id: x.event_id ?? "", signature: x.signature ?? SIGNATURE, issued_on: x.issued_on }); };

  return (
    <>
      <div className="page-head">
        <h2>Comunicati</h2>
        {can("announcements", "create") && <button className="btn primary" onClick={() => { setPreview(""); setMsg(null); setD(blank()); }}>+ Nuovo comunicato</button>}
      </div>
      <HowTo>I comunicati ufficiali della direzione gara. Il numero è progressivo. Nel testo: una riga che inizia con "- " diventa un elenco puntato, **parola** diventa grassetto, una riga vuota separa i paragrafi. Si pubblicano su Discord da Esportazioni → Comunicato.</HowTo>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}

      {d && (
        <Modal title={d.id ? "Comunicato" : "Comunicato"} kicker={d.id ? "Modifica" : "Nuovo"} size="wide" busy={busy} onClose={close}
          footer={<>
            <button className="btn" onClick={() => void showPreview(d)} style={{ marginRight: "auto" }}>Anteprima immagine</button>
            <button className="btn" disabled={busy} onClick={close}>Annulla</button>
            <button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? "Salvataggio…" : "Salva"}</button>
          </>}>
          <div className="form-grid">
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
            <label className="wide">Titolo *<input maxLength={120} value={d.title} onChange={(e) => upd({ title: e.target.value })} /></label>
            <label className="wide">Testo<textarea rows={9} value={d.body} onChange={(e) => upd({ body: e.target.value })} placeholder={"Scrivi il testo.\n\n- primo punto\n- secondo punto con **grassetto**"} /></label>
            <label className="wide">Firma<input maxLength={120} value={d.signature} onChange={(e) => upd({ signature: e.target.value })} /></label>
          </div>
          {msg && !msg.ok && <p className="alert">{msg.text}</p>}
          {preview && <img className="discord-preview" src={preview} alt="Anteprima del comunicato" />}
        </Modal>
      )}
      {del && <ConfirmModal title={`Eliminare il comunicato N. ${del.number}?`} text="Il comunicato non sarà più visibile; l'eliminazione resta nel registro operazioni." busy={busy}
        onConfirm={() => void remove(del)} onClose={() => setDel(null)} />}

      <section className="crud">
        <div className="row between"><h3>Elenco <span className="muted count">{list.rows.length}</span></h3></div>
        <div className="list-cards">
      {[...list.rows].reverse().map((a) => {
        const k = kindOf(a.kind);
        return (
          <article key={a.id} className="card list-card">
            <div className="list-card-main">
              <div className="list-card-tags">
                <span className="kind-chip" style={{ background: "#111" }}>N. {a.number}</span>
                <span className="kind-chip" style={{ background: k.color }}>{k.label.toUpperCase()}</span>
              </div>
              <strong>{a.title}</strong>
              <span className="muted small">{itDate(a.issued_on)}{a.category_id ? ` · ${cats.rows.find((c) => c.id === a.category_id)?.code ?? ""}` : ""}{a.discord_posted_at ? " · pubblicato su Discord" : ""}</span>
            </div>
            <div className="list-card-actions">
              {can("announcements", "update") && <button className="btn small" onClick={() => { setMsg(null); edit(a); }}>Modifica</button>}
              {can("announcements", "delete") && <button className="btn small danger" onClick={() => setDel(a)}>Elimina</button>}
            </div>
          </article>
        );
      })}
      {list.rows.length === 0 && <p className="muted">Nessun comunicato.</p>}
        </div>
      </section>
    </>
  );
}
