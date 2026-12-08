import { useCallback, useEffect, useState } from "react";
import type { Row } from "./CrudPage";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import AbsenceQueue, { useQueue } from "./AbsenceQueue";

// Assenze e sostituti da Discord (migrazione 0054): fila per gara, richieste di collegamento
// dei piloti che usano il bot per la prima volta, impostazioni del bot (solo amministratori).
export default function DiscordQueuePanel({ events, drivers }: { events: Row[]; drivers: Row[] }) {
  const { can, profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
  const upcoming = events.filter((e) => String(e.starts_on) >= today).sort((a, b) => String(a.starts_on).localeCompare(String(b.starts_on)));
  const [eventId, setEventId] = useState<string>("");
  const [tick, setTick] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [settings, setSettings] = useState<Row | null>(null);
  const [form, setForm] = useState<Row>({});
  const [posts, setPosts] = useState<Row[]>([]);
  const [requests, setRequests] = useState<Row[]>([]);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [offerDriver, setOfferDriver] = useState("");
  const [busy, setBusy] = useState(false);

  const current = eventId || (upcoming[0]?.id as string | undefined) || "";
  const q = useQueue(current || null, tick);

  const load = useCallback(async () => {
    const [st, po, rq] = await Promise.all([
      supabase.from("availability_settings").select("*").eq("id", 1).maybeSingle(),
      supabase.from("discord_race_posts").select("*"),
      can("drivers", "update") ? supabase.from("discord_link_requests").select("*").eq("status", "pending").order("requested_at") : Promise.resolve({ data: [] }),
    ]);
    setSettings((st.data ?? null) as Row | null);
    setForm((st.data ?? {}) as Row);
    setPosts((po.data ?? []) as Row[]);
    setRequests((rq.data ?? []) as Row[]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);
  useEffect(() => { void load(); }, [load]);

  const nick = (id: unknown) => drivers.find((d) => d.id === id)?.nickname ?? "—";
  const evName = (id: unknown) => { const e = events.find((x) => x.id === id); return e ? `R${e.round_number ?? "?"} ${e.title}` : "un'altra categoria"; };
  const post = posts.find((p) => p.event_id === current);

  async function invoke(body: Row) {
    const { data, error } = await supabase.functions.invoke("discord-bot", { body });
    if (error) {
      let text = error.message;
      try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) text = j.error; } catch { /* risposta senza testo */ }
      throw new Error(text);
    }
    if (data?.error) throw new Error(data.error);
    return data;
  }
  async function publish() {
    setBusy(true); setMsg(null);
    try {
      const r = await invoke({ action: "post", event_id: current });
      setMsg({ ok: true, text: r?.already ? "Messaggio su Discord aggiornato." : "Messaggio pubblicato su Discord." });
    } catch (e) { setMsg({ ok: false, text: `Discord: ${(e as Error).message}` }); }
    setBusy(false); setTick((t) => t + 1);
  }
  async function refreshDiscord(id: string | null | undefined) {
    if (!id || !posts.some((p) => p.event_id === id)) return;
    try { await invoke({ action: "refresh", event_id: id }); } catch { /* il controllo periodico riprova */ }
  }
  async function addOffer() {
    if (!offerDriver || !current) return;
    const { error } = await supabase.from("substitute_offers").insert({ event_id: current, driver_id: offerDriver, source: "staff" });
    if (error) return setMsg({ ok: false, text: /duplicate|unique/i.test(error.message) ? "È già in elenco." : error.message });
    setOfferDriver(""); setMsg({ ok: true, text: "Aggiunto tra chi può sostituire (in fondo alla fila)." }); setTick((t) => t + 1);
    void refreshDiscord(current);
  }
  async function removeOffer(driverId: string) {
    const { error } = await supabase.from("substitute_offers").delete().eq("event_id", current).eq("driver_id", driverId);
    if (error) return setMsg({ ok: false, text: error.message });
    setTick((t) => t + 1); void refreshDiscord(current);
  }
  async function decide(r: Row, approve: boolean) {
    const driver = choice[r.id as string] ?? (r.suggested_driver as string) ?? "";
    if (approve && !driver) return setMsg({ ok: false, text: "Scegli il pilota da collegare." });
    const { data, error } = await supabase.rpc("discord_link_decide", { p_request: r.id, p_driver: driver || null, p_approve: approve });
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: String(data ?? (approve ? "Collegamento confermato." : "Richiesta rifiutata.")) });
    setTick((t) => t + 1);
    if (approve) void refreshDiscord(r.pending_event as string);
  }
  async function saveSettings() {
    const days = Number(form.days_before);
    const channel = String(form.channel_id ?? "").trim();
    if (channel && !/^[0-9]{17,20}$/.test(channel)) return setMsg({ ok: false, text: "L'ID del canale è un numero di 17-20 cifre (tasto destro sul canale → Copia ID)." });
    if (!(days >= 1 && days <= 14)) return setMsg({ ok: false, text: "Giorni prima: da 1 a 14." });
    const { error } = await supabase.from("availability_settings")
      .update({ enabled: !!form.enabled, channel_id: channel || null, days_before: days }).eq("id", 1);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: "Impostazioni salvate." });
    setTick((t) => t + 1);
  }

  return (
    <>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}

      <section className="crud">
        <div className="row between"><h3>Fila assenze e sostituti</h3>
          <div className="row">
            <select value={current} onChange={(e) => setEventId(e.target.value)}>
              {upcoming.map((e) => <option key={e.id} value={e.id}>R{e.round_number ?? "?"} · {e.title} ({new Date(`${e.starts_on}T12:00:00`).toLocaleDateString("it-IT")})</option>)}
              {!upcoming.length && <option value="">Nessuna gara in programma</option>}
            </select>
            {current && can("race_control", "update") && <button className="btn small primary" disabled={busy} onClick={() => void publish()}>{post ? "Aggiorna su Discord" : "Pubblica adesso la settimana su Discord"}</button>}
          </div>
        </div>
        <p className="small-note">I piloti segnano assenza o disponibilità con i pulsanti del messaggio su Discord (o dall'area pilota).
          {post ? ` Messaggio pubblicato il ${new Date(post.posted_at as string).toLocaleString("it-IT")}${post.closed ? " (chiuso)" : ""}.` : " Messaggio non ancora pubblicato."}
          {post?.last_error ? ` Ultimo errore: ${post.last_error}` : ""}</p>
        {current && <AbsenceQueue rows={q.rows} error={q.error} showNotes />}
        {current && can("race_control", "create") && (
          <div className="row" style={{ marginTop: 8 }}>
            <select value={offerDriver} onChange={(e) => setOfferDriver(e.target.value)}>
              <option value="">Aggiungi a mano chi può sostituire…</option>
              {drivers.filter((d) => d.active !== false).map((d) => <option key={d.id} value={d.id}>{d.nickname}</option>)}
            </select>
            <button className="btn small" disabled={!offerDriver} onClick={() => void addOffer()}>Aggiungi</button>
            {can("race_control", "delete") && (q.rows ?? []).some((r) => r.kind === "offer") && (
              <select value="" onChange={(e) => e.target.value && void removeOffer(e.target.value)}>
                <option value="">Togli dalla fila dei sostituti…</option>
                {(q.rows ?? []).filter((r) => r.kind === "offer").map((r) => <option key={r.driver_id} value={r.driver_id}>{r.nickname}</option>)}
              </select>
            )}
          </div>
        )}
        <p className="small-note">Le assenze si aggiungono o ritirano in "Indisponibilità segnalate" qui sotto.</p>
      </section>

      {can("drivers", "update") && (
        <section className="crud">
          <div className="row between"><h3>Nuovi piloti su Discord <span className="muted count">{requests.length}</span></h3></div>
          <p className="small-note">La prima volta che un pilota usa i pulsanti scrive il suo nickname: conferma chi è. La sua scelta conta dall'ora del primo clic.</p>
          <div className="card table-wrap">
            <table>
              <thead><tr><th>Utente Discord</th><th>Ha scritto</th><th>Chiede</th><th>Pilota</th><th></th></tr></thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id as string}>
                    <td>{(r.discord_name as string) || r.discord_user_id}</td>
                    <td><strong>{r.typed_nickname}</strong></td>
                    <td>{r.pending_action === "absent" ? "assenza" : r.pending_action === "offer" ? "sostituire" : "—"} · {evName(r.pending_event)} · {new Date(r.requested_at as string).toLocaleString("it-IT")}</td>
                    <td><select value={choice[r.id as string] ?? (r.suggested_driver as string) ?? ""} onChange={(e) => setChoice({ ...choice, [r.id as string]: e.target.value })}>
                      <option value="">— scegli —</option>
                      {drivers.map((d) => <option key={d.id} value={d.id}>{d.nickname}</option>)}
                    </select>{r.suggested_driver ? <span className="muted"> (proposto: {nick(r.suggested_driver)})</span> : null}</td>
                    <td className="actions">
                      <button className="btn small primary" onClick={() => void decide(r, true)}>Conferma</button>
                      <button className="btn small" onClick={() => void decide(r, false)}>Rifiuta</button>
                    </td>
                  </tr>
                ))}
                {!requests.length && <tr><td colSpan={5} className="muted">Nessuna richiesta in attesa.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {isAdmin && settings && (
        <section className="crud">
          <div className="row between"><h3>Bot Discord delle assenze</h3></div>
          <div className="form-grid">
            <label><input type="checkbox" checked={!!form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} /> Attivo (pubblica da solo i messaggi delle gare)</label>
            <label>ID del canale Discord<input value={(form.channel_id as string) ?? ""} placeholder="es. 123456789012345678" onChange={(e) => setForm({ ...form, channel_id: e.target.value })} /></label>
            <label>Dopo una pausa: giorni prima della gara<input type="number" min={1} max={14} value={(form.days_before as number) ?? 5} onChange={(e) => setForm({ ...form, days_before: e.target.value })} /></label>
          </div>
          <p className="small-note">Un solo messaggio per settimana di gare (F1 e F2 insieme), pubblicato alle 00:01 del giorno dopo l'ultima gara della settimana precedente
            (es. ultima gara mercoledì → giovedì 00:01). Dopo una pausa di oltre 2 settimane senza gare: alle 00:01, tanti giorni prima della prima gara quanti indicati qui.</p>
          <div className="row"><button className="btn small primary" onClick={() => void saveSettings()}>Salva</button></div>
          <p className="small-note">{settings.last_run_at ? `Ultimo controllo ${new Date(settings.last_run_at as string).toLocaleString("it-IT")}: ${settings.last_result ?? ""}` : "Nessun controllo ancora eseguito."}</p>
        </section>
      )}
    </>
  );
}
