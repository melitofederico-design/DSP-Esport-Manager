import { useCallback, useEffect, useState } from "react";
import type { Row } from "./CrudPage";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { openWithData } from "../lib/deepLink";
import AbsenceQueue, { useQueue } from "./AbsenceQueue";

// Assenze e sostituti da Discord (migrazione 0054): fila per gara, richieste di collegamento
// dei piloti che usano il bot per la prima volta. Testo e impostazioni del bot: pagina Indisponibilità (Comunicazione).
const NEW = "__nuovo__";

// "Mario Rossi" / "Jacopo Calabrò" → nome e cognome; nickname (con numeri, _, "DSP", una sola parola) → null
// Scuderia che il pilota ha indicato su Discord (richieste con assenza, scelta DSP del 14/12/2026)
const teamOf = (r: Record<string, unknown>) => ((r.typed_team as { name?: string } | null)?.name ?? null);

export function realName(t: string): string | null {
  const s = t.replace(/\s+/g, " ").trim();
  if (!/^[A-ZÀ-Ý][a-zà-ÿ']+( [A-ZÀ-Ý][a-zà-ÿ']+){1,3}$/.test(s)) return null;
  if (/^(DSP|TST|TMR|OD|HW)\b/i.test(s)) return null;
  return s;
}

export default function DiscordQueuePanel({ events, drivers }: { events: Row[]; drivers: Row[] }) {
  const { can, profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
  const upcoming = events.filter((e) => String(e.starts_on) >= today).sort((a, b) => String(a.starts_on).localeCompare(String(b.starts_on)));
  const [eventId, setEventId] = useState<string>("");
  const [tick, setTick] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [settings, setSettings] = useState<Row | null>(null);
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
      can("drivers", "update") ? supabase.from("discord_link_requests").select("*, typed_team:teams!discord_link_requests_typed_team_id_fkey(name)").eq("status", "pending").order("requested_at") : Promise.resolve({ data: [] }),
    ]);
    setSettings((st.data ?? null) as Row | null);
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
  // Il messaggio compare in cima alla pagina: sul telefono, con la tabella più in basso, non si vedeva
  // e sembrava che "Conferma" non facesse niente (10/12/2026). Ora l'esito si mostra anche sulla riga.
  const [rowMsg, setRowMsg] = useState<Record<string, { ok: boolean; text: string }>>({});
  async function decide(r: Row, approve: boolean) {
    const id = r.id as string;
    const show = (m: { ok: boolean; text: string }) => { setMsg(m); setRowMsg((x) => ({ ...x, [id]: m })); };
    // senza un pilota proposto (non è in anagrafica) la scelta predefinita è "Nuovo pilota in anagrafica"
    const driver = choice[id] ?? (r.suggested_driver as string) ?? NEW;
    if (approve && !driver) return show({ ok: false, text: "Scegli prima il pilota nella colonna \"Pilota\" (o \"Nuovo pilota\" se non è in anagrafica)." });
    if (approve && driver === NEW) {
      // Pilota non ancora in anagrafica: si apre Anagrafica iscritti con la scheda già compilata con quello che
      // si sa da Discord; al salvataggio il pilota viene collegato a questa richiesta (scelta DSP del 11/12/2026).
      const name = String(r.typed_nickname ?? "").trim();
      if (!can("drivers", "create")) return show({ ok: false, text: "Serve il permesso Piloti → Crea per aggiungere un pilota in anagrafica." });
      openWithData({ page: "registry", tab: "drivers" }, {
        link_request: id, nickname: name, games: ["f1"], licence_points: 5, active: true,
        discord_username: String(r.discord_name ?? "").trim() || null, discord_user_id: r.discord_user_id ?? null,
        // il nome su Discord sembra "Nome Cognome": lo propone come nome e cognome (lo staff lo controlla prima di salvare)
        ...(realName(String(r.discord_name ?? "")) ? { full_name: realName(String(r.discord_name ?? "")) } : {}),
        ...(r.typed_platform ? { platform: String(r.typed_platform) } : {}),
        notes: `Creato dalla richiesta Discord del ${new Date(r.requested_at as string).toLocaleString("it-IT")}: controlla il nickname.` +
          (teamOf(r) ? ` Scuderia indicata dal pilota: ${teamOf(r)} (da mettere nell'iscrizione).` : ""),
      });
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.rpc("discord_link_decide", { p_request: id, p_driver: driver || null, p_approve: approve });
    setBusy(false);
    if (error) return show({ ok: false, text: error.message });
    // piattaforma indicata dal pilota su Discord: va nella sua scheda solo se in anagrafica è ancora vuota
    if (approve && r.typed_platform && driver) {
      await supabase.from("drivers").update({ platform: String(r.typed_platform) }).eq("id", driver).is("platform", null);
    }
    show({ ok: true, text: String(data ?? (approve ? "Collegamento confermato." : "Richiesta rifiutata.")) });
    setTick((t) => t + 1);
    if (approve) void refreshDiscord(r.pending_event as string);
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
                    <td>{r.pending_action === "absent" ? "assenza" : r.pending_action === "offer" ? "sostituire" : "—"} · {evName(r.pending_event)} · {new Date(r.requested_at as string).toLocaleString("it-IT")}
                      {teamOf(r) ? <><br /><span className="muted">Scuderia indicata: <strong>{teamOf(r)}</strong></span></> : r.pending_action === "absent" ? <><br /><span className="muted">Scuderia non ancora indicata</span></> : null}
                      {r.typed_platform ? <><br /><span className="muted">Piattaforma indicata: <strong>{String(r.typed_platform)}</strong></span></> : null}</td>
                    <td><select value={choice[r.id as string] ?? (r.suggested_driver as string) ?? NEW} onChange={(e) => setChoice({ ...choice, [r.id as string]: e.target.value })}>
                      <option value="">— scegli —</option>
                      <option value={NEW}>+ Nuovo pilota in anagrafica{r.typed_nickname ? `: ${String(r.typed_nickname)}` : ""}</option>
                      {drivers.map((d) => <option key={d.id} value={d.id}>{d.nickname}</option>)}
                    </select>{r.suggested_driver ? <span className="muted"> (proposto: {nick(r.suggested_driver)})</span> : null}</td>
                    <td className="actions">
                      <button className="btn small primary" disabled={busy} onClick={() => void decide(r, true)}>Conferma</button>
                      <button className="btn small" disabled={busy} onClick={() => void decide(r, false)}>Rifiuta</button>
                      {rowMsg[r.id as string] && <div className={rowMsg[r.id as string].ok ? "ok" : "alert"}>{rowMsg[r.id as string].text}</div>}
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
        <p className="small-note">Bot {settings.enabled ? "attivo" : "spento"}. Testo del messaggio, canale e impostazioni del bot: Comunicazione → Indisponibilità.
          {settings.last_run_at ? ` Ultimo controllo ${new Date(settings.last_run_at as string).toLocaleString("it-IT")}: ${settings.last_result ?? ""}` : ""}</p>
      )}
    </>
  );
}
