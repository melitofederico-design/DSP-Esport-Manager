import { useCallback, useEffect, useRef, useState } from "react";
import type { Row } from "../components/CrudPage";
import TwitchStatus from "../components/TwitchStatus";
import { useAuth } from "../lib/auth";
import { itDate } from "../lib/options";
import { supabase } from "../lib/supabase";
import Modal, { ConfirmModal } from "../components/Modal";
import { fillTitle, openLink, twitch, type RaceInfo } from "../lib/twitch";

type TwGame = { id: string; name: string };

// Gioco (categoria Twitch) della diretta: ricerca, cambio immediato e gioco da usare per ogni gioco dell'app
function TwitchGame({ connected, onMsg }: { connected: boolean; onMsg: (m: { ok: boolean; text: string }) => void }) {
  const { profile, can } = useAuth();
  const isAdmin = profile?.role === "admin";
  const [games, setGames] = useState<Row[]>([]);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<TwGame[] | null>(null);
  const [busy, setBusy] = useState(false);
  const loadGames = useCallback(async () => {
    const { data } = await supabase.from("games").select("id, name, active, twitch_game_id, twitch_game_name").order("sort_order");
    setGames((data ?? []) as Row[]);
  }, []);
  useEffect(() => { void loadGames(); }, [loadGames]);

  async function search() {
    setBusy(true);
    try { setFound((await twitch<{ games: TwGame[] }>("search_games", { query: q })).games); }
    catch (e) { onMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
    setBusy(false);
  }
  async function setNow(g: TwGame) {
    setBusy(true);
    try { await twitch("set_game", { game_id: g.id }); onMsg({ ok: true, text: `Gioco della diretta impostato: ${g.name}.` }); }
    catch (e) { onMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
    setBusy(false);
  }
  async function useFor(gameId: string, g: TwGame | null) {
    const { error } = await supabase.from("games").update({ twitch_game_id: g?.id ?? null, twitch_game_name: g?.name ?? null }).eq("id", gameId);
    if (error) return onMsg({ ok: false, text: error.message });
    onMsg({ ok: true, text: g ? `Le dirette delle gare di ${games.find((x) => x.id === gameId)?.name} useranno il gioco «${g.name}».` : "Gioco automatico tolto." });
    void loadGames();
  }

  return (
    <section className="crud">
      <div className="row between"><h3>Gioco della diretta</h3></div>
      <div className="card">
        <p className="small-note" style={{ marginTop: 0 }}>
          Prima di ogni gara, insieme al titolo, la diretta prende da sola il gioco scelto qui sotto per quel gioco dell'app.
          Puoi anche cercarlo e cambiarlo subito a mano.
        </p>
        <ul style={{ margin: "6px 0 12px", paddingLeft: 18 }}>
          {games.filter((g) => g.active).map((g) => (
            <li key={g.id}>
              <strong>{g.name}</strong> → {g.twitch_game_name ? <>«{g.twitch_game_name}»{isAdmin && <> <button className="link tap" onClick={() => void useFor(g.id, null)}>togli</button></>}</> : <span className="muted">nessun gioco automatico</span>}
            </li>
          ))}
        </ul>
        <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "end" }}>
          <label style={{ flex: "1 1 220px", margin: 0 }}>Cerca un gioco su Twitch
            <input value={q} placeholder="es. F1 25, Le Mans Ultimate" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void search(); }} />
          </label>
          <button className="btn" disabled={busy || q.trim().length < 2} onClick={() => void search()}>Cerca</button>
        </div>
        {found && found.length === 0 && <p className="muted">Nessun gioco trovato.</p>}
        {found && found.length > 0 && (
          <div className="table-wrap" style={{ marginTop: 10 }}>
            <table>
              <tbody>
                {found.map((g) => (
                  <tr key={g.id}>
                    <td><strong>{g.name}</strong></td>
                    <td style={{ textAlign: "right" }}>
                      <div className="row" style={{ gap: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
                        {can("calendar", "update") && connected && <button className="btn small" disabled={busy} onClick={() => void setNow(g)}>Imposta adesso</button>}
                        {isAdmin && games.filter((x) => x.active).map((x) => (
                          <button key={x.id} className="btn small" onClick={() => void useFor(x.id, g)}>Usa per {x.name}</button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!connected && <p className="small-note">Per cambiare il gioco serve l'account Twitch collegato (sezione qui sotto).</p>}
      </div>
    </section>
  );
}

const PLACEHOLDERS = "{campionato} {categoria} {nome_categoria} {round} {gp} {circuito} {data}";

export default function Twitch() {
  const { profile, can } = useAuth();
  const isAdmin = profile?.role === "admin";
  const [s, setS] = useState<Row | null>(null);
  const [f, setF] = useState<Row | null>(null);
  const [next, setNext] = useState<(RaceInfo & Row) | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [device, setDevice] = useState<{ user_code: string; verification_uri: string } | null>(null);
  const poll = useRef<number | null>(null);
  const [editSet, setEditSet] = useState(false);
  const [askOff, setAskOff] = useState(false);

  const load = useCallback(async () => {
    const [{ data: se }, { data: nr }] = await Promise.all([
      supabase.from("twitch_settings").select("*").eq("id", 1).maybeSingle(),
      supabase.rpc("twitch_next_race"),
    ]);
    setS(se as Row | null); setF(se as Row | null);
    setNext(((nr ?? []) as Row[])[0] ?? null);
  }, []);
  useEffect(() => { void load(); return () => { if (poll.current) window.clearInterval(poll.current); }; }, [load]);

  async function save() {
    if (!f) return;
    const login = String(f.channel_login ?? "").trim().replace(/^https?:\/\/(www\.)?twitch\.tv\//i, "").replace(/\/.*$/, "");
    if (login && !/^[a-zA-Z0-9_]{3,25}$/.test(login)) return setMsg({ ok: false, text: "Nome del canale non valido: scrivi solo il nome (es. dsplivetv) o il link twitch.tv/…" });
    const minutes = Number(f.title_minutes_before);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 600) return setMsg({ ok: false, text: "Minuti prima della gara: da 0 a 600." });
    setBusy(true);
    const { error } = await supabase.from("twitch_settings").update({
      channel_login: login || null, auto_live: !!f.auto_live, auto_vod: !!f.auto_vod, auto_title: !!f.auto_title,
      live_message: f.live_message, title_template: f.title_template, title_minutes_before: minutes,
    }).eq("id", 1);
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: "Impostazioni salvate." }); setEditSet(false); void load();
  }

  async function connect() {
    setMsg(null); setBusy(true);
    try {
      const d = await twitch<{ user_code: string; verification_uri: string; interval: number; expires_in: number }>("device_start");
      setDevice(d);
      await openLink(d.verification_uri);
      if (poll.current) window.clearInterval(poll.current);
      const stopAt = Date.now() + d.expires_in * 1000;
      poll.current = window.setInterval(async () => {
        if (Date.now() > stopAt) { window.clearInterval(poll.current!); setDevice(null); setMsg({ ok: false, text: "Codice scaduto: riprova." }); return; }
        try {
          const r = await twitch<{ status: string; login?: string; error?: string }>("device_poll");
          if (r.status === "pending") return;
          window.clearInterval(poll.current!); setDevice(null);
          if (r.status === "ok") { setMsg({ ok: true, text: `Account Twitch collegato: ${r.login}.` }); void load(); }
          else setMsg({ ok: false, text: r.status === "expired" ? "Codice scaduto: riprova." : r.error ?? "Collegamento non riuscito." });
        } catch (e) { window.clearInterval(poll.current!); setDevice(null); setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
      }, Math.max(5, d.interval) * 1000);
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
    setBusy(false);
  }
  async function disconnect() {
    setAskOff(false);
    try { await twitch("disconnect"); setMsg({ ok: true, text: "Account scollegato." }); void load(); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
  }
  async function titleNow() {
    if (!next || !s) return;
    const title = fillTitle(s.title_template, next);
    setBusy(true);
    try {
      const r = await twitch<{ game?: string | null }>("set_title", { title, event_id: next.event_id });
      setMsg({ ok: true, text: `Titolo della diretta impostato: ${title}${r?.game ? ` · gioco: ${r.game}` : ""}` }); void load();
    }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
    setBusy(false);
  }

  const preview = next && (f ?? s) ? fillTitle(String((f ?? s)!.title_template ?? ""), next) : "";

  return (
    <>
      <div className="page-head"><h2>Twitch – DSP Live TV</h2></div>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
      <div className="grid twitch-grid">
        <TwitchStatus />
        <div className="card">
          <h3>Prossima gara</h3>
          {next ? (
            <>
              <p><strong>{next.categoria} · R{next.round_number} {next.gp}</strong></p>
              <p className="muted small">{itDate(next.starts_on)}{next.start_time ? ` · ${String(next.start_time).slice(0, 5)}` : ""}{next.circuito ? ` · ${next.circuito}` : ""}</p>
              <p className="small-note">Titolo della diretta:</p>
              <p className="twitch-title">{preview || "—"}</p>
              <p className="small-note">
                {next.title_set_at ? `Titolo già impostato il ${new Date(next.title_set_at).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}.`
                  : s?.auto_title && s?.connected_login ? `Verrà impostato da solo ${s.title_minutes_before} minuti prima della partenza.`
                  : "Titolo automatico non attivo."}
              </p>
              {can("calendar", "update") && s?.connected_login && (
                <button className="btn small" disabled={busy || !preview} onClick={() => void titleNow()}>Imposta titolo e gioco adesso</button>
              )}
            </>
          ) : <p className="muted">Nessuna gara in programma.</p>}
        </div>
      </div>

      {can("calendar", "view") && <TwitchGame connected={!!s?.connected_login} onMsg={setMsg} />}

      {isAdmin && s && (
        <section className="crud">
          <div className="row between"><h3>Impostazioni <span className="muted count">solo amministratori</span></h3>
            <button className="btn small" onClick={() => { setMsg(null); setF(s); setEditSet(true); }}>Modifica impostazioni</button></div>
          <div className="card settings-summary">
            <dl className="kv">
              <dt>Canale</dt><dd>{s.channel_login || "—"}</dd>
              <dt>Avviso su Discord</dt><dd>{s.auto_live ? "Attivo" : "Spento"}</dd>
              <dt>Video nel calendario</dt><dd>{s.auto_vod ? "Attivo" : "Spento"}</dd>
              <dt>Titolo automatico</dt><dd>{s.auto_title ? `Attivo, ${s.title_minutes_before} minuti prima` : "Spento"}</dd>
              <dt>Modello del titolo</dt><dd>{s.title_template || "—"}</dd>
            </dl>
            <p className="small-note" style={{ margin: 0 }}>L'avviso va nei canali Discord con la spunta "Dirette Twitch" (Esportazioni → Canali Discord).</p>
          </div>
        </section>
      )}

      {isAdmin && (
        <section className="crud">
          <div className="row between"><h3>Account Twitch per il titolo</h3></div>
          <div className="card">
            {s?.connected_login ? (
              <div className="row" style={{ flexWrap: "wrap", alignItems: "center" }}>
                <span className="badge on">Collegato: {s.connected_login}</span>
                <span className="muted small">dal {new Date(s.connected_at).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}</span>
                <button className="btn small" style={{ marginLeft: "auto" }} onClick={() => setAskOff(true)}>Scollega</button>
              </div>
            ) : device ? (
              <>
                <p>Si è aperta la pagina di Twitch. Accedi con l'<strong>account del canale</strong> e, se te lo chiede, inserisci questo codice:</p>
                <p className="device-code">{device.user_code}</p>
                <p className="small-note">In attesa dell'autorizzazione… <button className="btn small" onClick={() => void openLink(device.verification_uri)}>Riapri la pagina</button></p>
              </>
            ) : (
              <div className="row between" style={{ flexWrap: "wrap", gap: 12 }}>
                <p className="muted" style={{ margin: 0, flex: "1 1 320px" }}>Per cambiare il titolo serve l'autorizzazione dell'account proprietario del canale (Twitch non lo permette ad altri account). Per avviso e video non serve.</p>
                <button className="btn primary" disabled={busy} onClick={() => void connect()}>Collega account Twitch</button>
              </div>
            )}
          </div>
        </section>
      )}

      {editSet && f && (
        <Modal kicker="Modifica" title="Impostazioni Twitch" busy={busy} onClose={() => setEditSet(false)}
          footer={<>
            <button className="btn" disabled={busy} onClick={() => setEditSet(false)}>Annulla</button>
            <button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? "Salvataggio…" : "Salva impostazioni"}</button>
          </>}>
          <div className="form-grid">
            <label>Canale Twitch<input value={f.channel_login ?? ""} placeholder="es. dsplivetv oppure https://www.twitch.tv/…" onChange={(e) => setF({ ...f, channel_login: e.target.value })} /></label>
            <label>Minuti prima della gara per il titolo<input type="number" min={0} max={600} value={f.title_minutes_before} onChange={(e) => setF({ ...f, title_minutes_before: e.target.value })} /></label>
            <fieldset className="topics">
              <legend>In automatico</legend>
              <label className="check"><input type="checkbox" checked={!!f.auto_live} onChange={(e) => setF({ ...f, auto_live: e.target.checked })} /> Avviso su Discord quando parte la diretta</label>
              <label className="check"><input type="checkbox" checked={!!f.auto_vod} onChange={(e) => setF({ ...f, auto_vod: e.target.checked })} /> Video registrato nel calendario a fine diretta</label>
              <label className="check"><input type="checkbox" checked={!!f.auto_title} onChange={(e) => setF({ ...f, auto_title: e.target.checked })} /> Titolo della diretta prima della gara</label>
            </fieldset>
            <label className="wide">Messaggio su Discord ({"{titolo} {gioco} {link}"})<textarea rows={3} value={f.live_message ?? ""} onChange={(e) => setF({ ...f, live_message: e.target.value })} /></label>
            <label className="wide">Modello del titolo ({PLACEHOLDERS})<input value={f.title_template ?? ""} maxLength={200} onChange={(e) => setF({ ...f, title_template: e.target.value })} /></label>
            {preview && <p className="small-note wide">Esempio con la prossima gara: <strong>{preview}</strong></p>}
          </div>
          {msg && !msg.ok && <p className="alert">{msg.text}</p>}
        </Modal>
      )}
      {askOff && <ConfirmModal title="Scollegare l'account Twitch?" text="Il titolo automatico si ferma finché non lo ricolleghi." confirmLabel="Scollega"
        onConfirm={() => void disconnect()} onClose={() => setAskOff(false)} />}
    </>
  );
}
