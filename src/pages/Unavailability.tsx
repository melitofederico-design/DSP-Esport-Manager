import { useCallback, useEffect, useState } from "react";
import type { Row } from "../components/CrudPage";
import { ConfirmModal } from "../components/Modal";
import { useAuth } from "../lib/auth";
import { DEFAULT_TEXTS, discordPieces, LIMITS } from "../lib/availabilityTexts";
import { supabase } from "../lib/supabase";

// Comunicazione → Indisponibilità: il messaggio settimanale del bot su Discord (testo, pulsanti, anteprima),
// le impostazioni del bot, i piloti collegati a Discord con i loro altri nomi e lo storico dei messaggi.
// La fila delle assenze e le richieste dei nuovi piloti restano in Race Control → Indisponibilità e assenze.
type TextKey = keyof typeof DEFAULT_TEXTS;
const COL: Record<TextKey, string> = { intro: "msg_intro", intro_en: "msg_intro_en", closed: "msg_closed", btn_absent: "btn_absent", btn_offer: "btn_offer", btn_cancel: "btn_cancel" };

function DiscordText({ text }: { text: string }) {
  return <>{text.split("\n").map((l, i) => (
    <div key={i} style={{ minHeight: "1.2em" }}>{discordPieces(l).map((p, k) => p.b ? <strong key={k}>{p.t}</strong> : p.i ? <em key={k}>{p.t}</em> : <span key={k}>{p.t}</span>)}</div>
  ))}</>;
}

export default function Unavailability() {
  const { can, profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const canLink = can("drivers", "update");
  const [tick, setTick] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [settings, setSettings] = useState<Row | null>(null);
  const [form, setForm] = useState<Row>({});
  const [texts, setTexts] = useState<Record<TextKey, string>>({ intro: "", intro_en: "", closed: "", btn_absent: "", btn_offer: "", btn_cancel: "" });
  const [posts, setPosts] = useState<Row[]>([]);
  const [events, setEvents] = useState<Row[]>([]);
  const [cats, setCats] = useState<Row[]>([]);
  const [linked, setLinked] = useState<Row[]>([]);
  const [aliases, setAliases] = useState<Row[]>([]);
  const [pending, setPending] = useState(0);
  const [unlink, setUnlink] = useState<Row | null>(null);
  const [preview, setPreview] = useState<"open" | "closed">("open");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [st, po, dr, al, rq, ca] = await Promise.all([
      supabase.from("availability_settings").select("*").eq("id", 1).maybeSingle(),
      supabase.from("discord_race_posts").select("*").order("posted_at", { ascending: false }).limit(40),
      supabase.from("drivers").select("id, nickname, discord_user_id, active").not("discord_user_id", "is", null).order("nickname"),
      supabase.from("driver_aliases").select("driver_id, alias").order("alias"),
      canLink ? supabase.from("discord_link_requests").select("id", { count: "exact", head: true }).eq("status", "pending") : Promise.resolve({ count: 0 }),
      supabase.from("categories").select("id, code"),
    ]);
    const s = (st.data ?? null) as Row | null;
    setSettings(s);
    setForm(s ?? {});
    if (s) setTexts({ intro: String(s.msg_intro ?? ""), intro_en: String(s.msg_intro_en ?? ""), closed: String(s.msg_closed ?? ""), btn_absent: String(s.btn_absent ?? ""), btn_offer: String(s.btn_offer ?? ""), btn_cancel: String(s.btn_cancel ?? "") });
    const p = (po.data ?? []) as Row[];
    setPosts(p);
    setLinked((dr.data ?? []) as Row[]);
    setAliases((al.data ?? []) as Row[]);
    setPending((rq as { count: number | null }).count ?? 0);
    setCats((ca.data ?? []) as Row[]);
    // gare dei messaggi già pubblicati e delle prossime settimane (per l'anteprima)
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
    const ids = [...new Set(p.map((x) => x.event_id))];
    const [past, next] = await Promise.all([
      ids.length ? supabase.from("events").select("id, title, round_number, starts_on, start_time, category_id").in("id", ids) : Promise.resolve({ data: [] }),
      supabase.from("events").select("id, title, round_number, starts_on, start_time, category_id").eq("kind", "race").neq("status", "cancelled").gte("starts_on", today).order("starts_on").limit(4),
    ]);
    const all = new Map<string, Row>();
    for (const e of [...((past.data ?? []) as Row[]), ...((next.data ?? []) as Row[])]) all.set(String(e.id), e);
    setEvents([...all.values()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, canLink]);
  useEffect(() => { void load(); }, [load]);

  const code = (e: Row | undefined) => String(cats.find((c) => c.id === e?.category_id)?.code ?? "");
  const evById = (id: unknown) => events.find((e) => e.id === id);
  const evLabel = (e: Row | undefined) => e ? `${code(e)} R${e.round_number ?? "?"} ${e.title}` : "gara cancellata";
  const val = (k: TextKey) => texts[k].trim() || DEFAULT_TEXTS[k];

  // anteprima: le prossime gare della stessa settimana della prima in programma
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
  const upcoming = events.filter((e) => String(e.starts_on) >= today).sort((a, b) => String(a.starts_on).localeCompare(String(b.starts_on)));
  const monday = (d: string) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10); };
  const week = upcoming.length ? upcoming.filter((e) => monday(String(e.starts_on)) === monday(String(upcoming[0].starts_on))) : [];
  const sample = week.length ? week : [{ id: "x", title: "Gran Premio", round_number: 1, starts_on: today, category_id: null }];

  // messaggi pubblicati: uno per settimana (stesso message_id)
  const groups: Row[][] = [...posts.reduce((m, p) => m.set(String(p.message_id ?? p.event_id), [...(m.get(String(p.message_id ?? p.event_id)) ?? []), p]), new Map<string, Row[]>()).values()];

  async function saveTexts(reset = false) {
    for (const k of Object.keys(texts) as TextKey[]) {
      const max = k.startsWith("btn") ? LIMITS.btn : LIMITS[k as "intro" | "intro_en" | "closed"];
      if (!reset && texts[k].length > max) return setMsg({ ok: false, text: `Testo troppo lungo (massimo ${max} caratteri).` });
    }
    setBusy(true);
    const row: Row = {};
    for (const k of Object.keys(COL) as TextKey[]) row[COL[k]] = reset ? null : texts[k].trim() || null;
    const { error } = await supabase.from("availability_settings").update(row).eq("id", 1);
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: reset ? "Tornato al testo predefinito." : "Testo salvato: vale per i prossimi messaggi; quelli aperti si aggiornano entro 10 minuti (o subito con \"Aggiorna subito i messaggi aperti\")." });
    setTick((t) => t + 1);
  }
  async function refreshOpen() {
    const open = groups.filter((g) => g.some((p) => !p.closed && p.message_id));
    if (!open.length) return setMsg({ ok: true, text: "Nessun messaggio aperto da aggiornare." });
    setBusy(true);
    const errs: string[] = [];
    for (const g of open) {
      const { data, error } = await supabase.functions.invoke("discord-bot", { body: { action: "refresh", event_id: g[0].event_id } });
      if (error || data?.error) errs.push(String(data?.error ?? error?.message));
    }
    setBusy(false);
    setMsg(errs.length ? { ok: false, text: `Discord: ${errs.join("; ")}` } : { ok: true, text: `Aggiornat${open.length === 1 ? "o 1 messaggio" : `i ${open.length} messaggi`} su Discord.` });
    setTick((t) => t + 1);
  }
  async function saveSettings() {
    const days = Number(form.days_before);
    const channel = String(form.channel_id ?? "").trim();
    if (channel && !/^[0-9]{17,20}$/.test(channel)) return setMsg({ ok: false, text: "L'ID del canale è un numero di 17-20 cifre (tasto destro sul canale → Copia ID)." });
    if (!(days >= 1 && days <= 14)) return setMsg({ ok: false, text: "Giorni prima: da 1 a 14." });
    const { error } = await supabase.from("availability_settings").update({ enabled: !!form.enabled, channel_id: channel || null, days_before: days }).eq("id", 1);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: "Impostazioni salvate." });
    setTick((t) => t + 1);
  }
  async function doUnlink() {
    if (!unlink) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("discord_unlink", { p_driver: unlink.id });
    setBusy(false); setUnlink(null);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: String(data) });
    setTick((t) => t + 1);
  }

  const field = (k: TextKey, label: string, rows?: number) => {
    const max = k.startsWith("btn") ? LIMITS.btn : LIMITS[k as "intro" | "intro_en" | "closed"];
    return (
      <label key={k}>{label} <span className="muted small-note">({texts[k].length}/{max}{texts[k].trim() ? "" : " · vuoto = predefinito"})</span>
        {rows ? <textarea rows={rows} value={texts[k]} placeholder={DEFAULT_TEXTS[k]} disabled={!isAdmin} onChange={(e) => setTexts({ ...texts, [k]: e.target.value })} />
          : <input value={texts[k]} placeholder={DEFAULT_TEXTS[k]} disabled={!isAdmin} onChange={(e) => setTexts({ ...texts, [k]: e.target.value })} />}
      </label>
    );
  };

  return (
    <>
      <div className="page-head"><h2>Indisponibilità</h2></div>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
      <p className="small-note">Il messaggio settimanale del bot su Discord. La fila delle assenze, i sostituti e la conferma dei nuovi piloti sono in Race Control → Indisponibilità e assenze
        {pending > 0 ? <strong> ({pending} {pending === 1 ? "pilota da confermare" : "piloti da confermare"})</strong> : null}.</p>

      <section className="crud">
        <div className="row between"><h3>Testo del messaggio</h3></div>
        <div className="form-grid">
          <div>
            {field("intro", "Messaggio (settimana aperta)", 5)}
            {field("intro_en", "Messaggio in inglese (pulsante English)", 5)}
            {field("closed", "Messaggio quando le gare sono passate", 2)}
            {field("btn_absent", "Pulsante assenza")}
            {field("btn_offer", "Pulsante sostituto")}
            {field("btn_cancel", "Pulsante annulla")}
            <p className="small-note">**testo** = grassetto, _testo_ = corsivo. Il messaggio avvisa solo i ruoli delle categorie (niente @everyone). Il testo in inglese lo vede solo chi preme "English": se cambi il messaggio italiano, aggiorna anche quello. Davanti a ogni pulsante il bot mette la categoria (es. "F1 · …").
              Elenco degli assenti e dei sostituti, orari e regola delle 20:00 li scrive sempre il bot.</p>
            {isAdmin ? (
              <div className="row" style={{ flexWrap: "wrap" }}>
                <button className="btn small primary" disabled={busy} onClick={() => void saveTexts()}>Salva testo</button>
                <button className="btn small" disabled={busy} onClick={() => void saveTexts(true)}>Torna al testo predefinito</button>
                {can("race_control", "view") && <button className="btn small" disabled={busy} onClick={() => void refreshOpen()}>Aggiorna subito i messaggi aperti</button>}
              </div>
            ) : <p className="small-note">Solo un amministratore può cambiare il testo.</p>}
          </div>
          <div>
            <div className="row between"><strong>Anteprima su Discord</strong>
              <div className="pills" role="group" aria-label="Anteprima">
                <button className={preview === "open" ? "active" : ""} onClick={() => setPreview("open")}>Aperta</button>
                <button className={preview === "closed" ? "active" : ""} onClick={() => setPreview("closed")}>Chiusa</button>
              </div>
            </div>
            <div translate="no" style={{ background: "#313338", color: "#dbdee1", borderRadius: 8, padding: 12, marginTop: 8, fontSize: 14, lineHeight: 1.4 }}>
              <div style={{ color: "#fff", fontWeight: 600, marginBottom: 4 }}>DSP Bot <span style={{ background: "#5865f2", fontSize: 10, padding: "1px 4px", borderRadius: 3 }}>APP</span></div>
              {preview === "open" && <div>Si torna in pista! 🏁</div>}
              <div style={{ borderLeft: "4px solid #ff5128", background: "#2b2d31", borderRadius: 4, padding: "8px 10px", marginTop: 8 }}>
                <DiscordText text={val(preview === "open" ? "intro" : "closed")} />
              </div>
              {sample.map((e) => (
                <div key={String(e.id)} style={{ borderLeft: `4px solid ${code(e) === "F2" ? "#0090d0" : code(e) === "F1" ? "#e10600" : "#5865f2"}`, background: "#2b2d31", borderRadius: 4, padding: "8px 10px", marginTop: 8 }}>
                  <div style={{ color: "#fff", fontWeight: 600 }}>🏎️ {code(e) || "F1"} · ROUND {e.round_number ?? "?"} · {String(e.title).toUpperCase()}</div>
                  <div>🗓️ <strong>{new Date(`${e.starts_on}T12:00:00`).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "long" })}</strong></div>
                  {preview === "closed" && <div><em>Indisponibilità chiuse: per correzioni scrivete allo staff.</em></div>}
                  <div style={{ marginTop: 6 }}>🔴 <strong>ASSENTI (1)</strong></div>
                  <div>1. <strong>Pilota</strong> · Scuderia<br />↳ gio 10, 21:14 · {preview === "open" ? "🔎 cerca sostituto" : <>✅ sostituito da <strong>Sostituto</strong></>}</div>
                  <div style={{ marginTop: 6 }}>🟢 <strong>PRONTI A SOSTITUIRE ({preview === "open" ? 0 : 1})</strong></div>
                  <div>{preview === "open" ? <em>nessuno, per ora</em> : <>1. <strong>Sostituto</strong> · wild card<br />↳ ven 11, 09:02 · al posto di <strong>Pilota</strong></>}</div>
                </div>
              ))}
              {preview === "open" && sample.map((e) => (
                <div key={`b${e.id}`} className="row" style={{ gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                  {([["btn_absent", "#da373c"], ["btn_offer", "#248046"], ["btn_cancel", "#4e5058"]] as const).map(([k, bg]) => (
                    <span key={k} style={{ background: bg, color: "#fff", borderRadius: 3, padding: "4px 10px", fontSize: 13 }}>{`${code(e) || "F1"} · ${val(k)}`.slice(0, 80)}</span>
                  ))}
                </div>
              ))}
            </div>
            <p className="small-note">{week.length ? "Anteprima con le gare della prossima settimana e nomi di esempio." : "Nessuna gara in programma: anteprima con una gara di esempio."}</p>
          </div>
        </div>
      </section>

      {isAdmin && settings && (
        <section className="crud">
          <div className="row between"><h3>Bot Discord</h3></div>
          <div className="form-grid">
            <label><input type="checkbox" checked={!!form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} /> Attivo (pubblica da solo il messaggio della settimana)</label>
            <label>ID del canale Discord<input value={(form.channel_id as string) ?? ""} placeholder="es. 123456789012345678" onChange={(e) => setForm({ ...form, channel_id: e.target.value })} /></label>
            <label>Dopo una pausa: giorni prima della gara<input type="number" min={1} max={14} value={(form.days_before as number) ?? 5} onChange={(e) => setForm({ ...form, days_before: e.target.value })} /></label>
          </div>
          <p className="small-note">Un solo messaggio per settimana di gare (F1 e F2 insieme), pubblicato alle 00:01 del giorno dopo l'ultima gara della settimana precedente
            (es. ultima gara mercoledì → giovedì 00:01). Dopo una pausa di oltre 2 settimane senza gare: alle 00:01, tanti giorni prima della prima gara quanti indicati qui.</p>
          <div className="row"><button className="btn small primary" onClick={() => void saveSettings()}>Salva impostazioni</button></div>
          <p className="small-note">{settings.last_run_at ? `Ultimo controllo ${new Date(settings.last_run_at as string).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}: ${settings.last_result ?? ""}` : "Nessun controllo ancora eseguito."}</p>
        </section>
      )}

      <section className="crud">
        <div className="row between"><h3>Piloti collegati a Discord <span className="muted count">{linked.length}</span></h3></div>
        <p className="small-note">Il bot riconosce i piloti dal loro account Discord, non dal nome: chi ha un nome diverso su Discord e nel gioco resta comunque lo stesso pilota.
          Il nome Discord e quello scritto alla prima conferma diventano "altri nomi" del pilota; anche i nomi del gioco scelti a mano in Risultati vengono ricordati,
          così i PNG si leggono da soli la volta dopo.</p>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Pilota</th><th>Altri nomi (Discord, gioco)</th><th>ID Discord</th>{canLink && <th></th>}</tr></thead>
            <tbody>
              {linked.map((d) => (
                <tr key={String(d.id)}>
                  <td><strong>{d.nickname}</strong>{d.active === false ? <span className="muted"> (non attivo)</span> : null}</td>
                  <td>{aliases.filter((a) => a.driver_id === d.id).map((a) => a.alias).join(", ") || <span className="muted">—</span>}</td>
                  <td className="muted">{d.discord_user_id}</td>
                  {canLink && <td className="actions"><button className="btn small" onClick={() => setUnlink(d)}>Scollega</button></td>}
                </tr>
              ))}
              {!linked.length && <tr><td colSpan={canLink ? 4 : 3} className="muted">Nessun pilota collegato: si collegano da soli al primo clic sui pulsanti del messaggio (lo staff conferma).</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="small-note">Gli altri nomi si modificano nella scheda del pilota (Iscrizioni e squadre → Piloti).</p>
      </section>

      <section className="crud">
        <div className="row between"><h3>Messaggi pubblicati</h3></div>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Pubblicato</th><th>Gare</th><th>Stato</th><th>Ultimo aggiornamento</th></tr></thead>
            <tbody>
              {groups.map((g) => (
                <tr key={String(g[0].message_id ?? g[0].event_id)}>
                  <td>{g[0].posted_at ? new Date(String(g[0].posted_at)).toLocaleString("it-IT", { timeZone: "Europe/Rome" }) : "—"}</td>
                  <td>{g.map((p) => evLabel(evById(p.event_id))).join(" + ")}</td>
                  <td>{g.some((p) => p.last_error) ? <span className="badge off" title={String(g.find((p) => p.last_error)?.last_error)}>errore</span> : g.every((p) => p.closed) ? <span className="badge">chiuso</span> : <span className="badge on">aperto</span>}</td>
                  <td className="muted">{g[0].refreshed_at ? new Date(String(g[0].refreshed_at)).toLocaleString("it-IT", { timeZone: "Europe/Rome" }) : "—"}</td>
                </tr>
              ))}
              {!groups.length && <tr><td colSpan={4} className="muted">Nessun messaggio ancora pubblicato.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {unlink && (
        <ConfirmModal title={`Scollegare ${unlink.nickname} da Discord?`} confirmLabel="Scollega" busy={busy}
          text="Le assenze già segnate restano. Al prossimo clic sui pulsanti dovrà scrivere di nuovo il suo nickname e lo staff dovrà confermarlo."
          onConfirm={() => void doUnlink()} onClose={() => setUnlink(null)} />
      )}
    </>
  );
}
