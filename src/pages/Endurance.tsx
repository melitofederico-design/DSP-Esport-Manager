import { useCallback, useEffect, useMemo, useState } from "react";
import type { Row } from "../components/CrudPage";
import CalendarFeed from "../components/CalendarFeed";
import DiscordPublish from "../components/DiscordPublish";
import LmuHonours from "../components/LmuHonours";
import LmuStints from "../components/LmuStints";
import TrackOutline from "../components/TrackOutline";
import { useAuth } from "../lib/auth";
import type { Table } from "../lib/exporter";
import { itDate } from "../lib/options";
import { supabase } from "../lib/supabase";
import { openLink } from "../lib/twitch";

// Le Mans Ultimate: DSP partecipa alle special events ufficiali (nessun campionato DSP).
// Eventi inseriti dallo staff, presenze dei piloti, equipaggi da 2-3 piloti.

const STATUS = [
  { value: "yes", label: "Ci sono", color: "#1f9d55" },
  { value: "maybe", label: "Forse", color: "#d69e2e" },
  { value: "no", label: "No", color: "#c53030" },
];
const EV_STATUS = [
  { value: "scheduled", label: "In programma" },
  { value: "completed", label: "Disputato" },
  { value: "cancelled", label: "Annullato" },
];
// Colori delle classi nell'app (solo grafica)
export const classColor = (c?: string | null) => {
  const k = (c ?? "").toLowerCase();
  if (k.includes("hyper")) return "#d81e2a";
  if (k.includes("lmp2")) return "#1f6fe0";
  if (k.includes("lmp3")) return "#7e3ff2";
  if (k.includes("gt3") || k.includes("gte")) return "#f28c28";
  return "#5b6170";
};
// Link "aggiungi a Google Calendar" per una gara online (orario esatto, in UTC)
const gcalOnline = (r: Row) => {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const st = new Date(r.starts_at as string), en = new Date(st.getTime() + (Number(r.duration_min) || 60) * 60000);
  const text = encodeURIComponent(`${r.name} (${r.tier}) – Le Mans Ultimate`);
  const details = encodeURIComponent(`Gara online ufficiale Le Mans Ultimate, livello ${r.tier}.${r.track ? ` Circuito: ${r.track}.` : ""} Fonte: RaceControl.gg`);
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}&dates=${f(st)}/${f(en)}&details=${details}&location=${encodeURIComponent((r.track as string) ?? "")}`;
};
const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const emptyEvent = (): Row => ({ id: "", name: "", track: "", duration_hours: "", week_start: "", race_day: "", classes: "Hypercar, LMGT3", slots: "", official_url: "", status: "scheduled", notes: "" });
// Oggi in ora italiana (AAAA-MM-GG) e fine dell'evento: la domenica della sua settimana, o il giorno della gara
const todayRome = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date());
const endOf = (e: Row) => {
  if (e.race_day) return e.race_day as string;
  const d = new Date(`${e.week_start}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + ((7 - (d.getUTCDay() || 7)) % 7));
  return d.toISOString().slice(0, 10);
};
// In corso / prossimo / passato (il database chiude da solo gli eventi finiti)
const phaseOf = (e: Row, today: string): "live" | "next" | "past" =>
  e.status !== "scheduled" || endOf(e) < today ? "past" : e.week_start <= today ? "live" : "next";
const weekLabel = (e: Row) => (e.race_day ? itDate(e.race_day) : `settimana del ${itDate(e.week_start)}`);

// Link "aggiungi questo evento" a Google Calendar (evento singolo, non un abbonamento):
// a differenza del feed di tutto il calendario, qui il pilota sceglie solo gli special event che gli interessano.
const addDays = (dateStr: string, days: number) => {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
function gcalEventUrl(e: Row) {
  const start = (e.race_day || e.week_start) as string;
  const end = addDays(endOf(e), 1); // Google vuole la fine esclusiva (il giorno dopo)
  const text = encodeURIComponent(`${e.name}${e.track ? " – " + e.track : ""} (Le Mans Ultimate)`);
  const detailsParts = ["Le Mans Ultimate – special event DSP eSport Community."];
  if (e.duration_hours) detailsParts.push(`Durata: ${Number(e.duration_hours)} ore.`);
  if ((e.classes ?? []).length) detailsParts.push(`Classi: ${(e.classes as string[]).join(", ")}.`);
  if (e.official_url) detailsParts.push(`Pagina ufficiale: ${e.official_url}`);
  const details = encodeURIComponent(detailsParts.join(" "));
  const location = encodeURIComponent((e.track as string) ?? "");
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}&dates=${start.replace(/-/g, "")}/${end.replace(/-/g, "")}&details=${details}&location=${location}`;
}

export default function Endurance() {
  const { can, profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const [events, setEvents] = useState<Row[]>([]);
  const [selId, setSelId] = useState("");
  const [tab, setTab] = useState<"attendance" | "crews" | "stints">("attendance");
  const [drivers, setDrivers] = useState<Row[]>([]);
  const [att, setAtt] = useState<Row[]>([]);
  const [crews, setCrews] = useState<Row[]>([]);
  const [members, setMembers] = useState<Row[]>([]);
  const [form, setForm] = useState<Row | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [tick, setTick] = useState(0);
  const refresh = () => setTick((t) => t + 1);
  const [showPast, setShowPast] = useState(false);
  const [settings, setSettings] = useState<Row | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [newUrl, setNewUrl] = useState("");
  const [online, setOnline] = useState<Row[]>([]);
  const [tier, setTier] = useState<string>("all");

  // La pagina si aggiorna da sola: ogni 5 minuti e quando si torna sull'app
  useEffect(() => {
    const t = window.setInterval(() => refresh(), 5 * 60_000);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => { window.clearInterval(t); window.removeEventListener("focus", onFocus); };
  }, []);

  useEffect(() => {
    void (async () => {
      const nowIso = new Date().toISOString();
      const in24 = new Date(Date.now() + 24 * 3600_000).toISOString();
      const [{ data: ev }, { data: dr }, { data: st }, { data: on }] = await Promise.all([
        supabase.from("lmu_events").select("*").order("week_start"),
        supabase.rpc("lmu_driver_list"),
        supabase.from("lmu_settings").select("*").eq("id", 1).maybeSingle(),
        supabase.from("lmu_online_races").select("*").gte("starts_at", nowIso).lte("starts_at", in24).order("starts_at"),
      ]);
      setOnline((on ?? []) as Row[]);
      const rows = (ev ?? []) as Row[];
      setEvents(rows); setDrivers((dr ?? []) as Row[]); setSettings(st as Row | null);
      setSelId((cur) => {
        if (cur && rows.some((r) => r.id === cur)) return cur;
        // si apre sull'evento in corso, altrimenti sul prossimo
        const today = todayRome();
        const pick = rows.find((r) => phaseOf(r, today) === "live") ?? rows.find((r) => phaseOf(r, today) === "next");
        return (pick ?? rows[rows.length - 1])?.id ?? "";
      });
    })();
  }, [tick]);

  const ev = events.find((e) => e.id === selId);
  const load = useCallback(async () => {
    if (!selId) { setAtt([]); setCrews([]); setMembers([]); return; }
    const [{ data: a }, { data: c }] = await Promise.all([
      supabase.from("lmu_attendance").select("*").eq("event_id", selId),
      supabase.from("lmu_crews").select("*").eq("event_id", selId).order("created_at"),
    ]);
    const cr = (c ?? []) as Row[];
    const { data: m } = cr.length ? await supabase.from("lmu_crew_members").select("*").in("crew_id", cr.map((x) => x.id)).order("sort_order") : { data: [] };
    setAtt((a ?? []) as Row[]); setCrews(cr); setMembers((m ?? []) as Row[]);
  }, [selId]);
  useEffect(() => { void load(); }, [load, tick]);

  const nick = useCallback((id: unknown) => (drivers.find((d) => d.id === id)?.nickname as string) ?? "?", [drivers]);
  const fail = (e: { message: string } | null) => { if (e) { setMsg({ ok: false, text: e.message }); return true; } return false; };

  // ------------------------------------------------------------ eventi
  async function saveEvent() {
    if (!form) return;
    if (!String(form.name).trim() || !form.week_start) return setMsg({ ok: false, text: "Servono almeno nome e settimana." });
    const url = String(form.official_url ?? "").trim();
    if (url && !/^https:\/\//.test(url)) return setMsg({ ok: false, text: "Il link deve iniziare con https://" });
    const row: Row = {
      name: String(form.name).trim(), track: form.track || null, duration_hours: form.duration_hours === "" ? null : Number(form.duration_hours),
      week_start: form.week_start, race_day: form.race_day || null, classes: list(String(form.classes ?? "")), slots: list(String(form.slots ?? "")),
      official_url: url || null, status: form.status, notes: form.notes || null,
    };
    const r = form.id ? await supabase.from("lmu_events").update(row).eq("id", form.id) : await supabase.from("lmu_events").insert(row).select("id").single();
    if (fail(r.error)) return;
    if (!form.id && r.data) setSelId((r.data as Row).id);
    setForm(null); setMsg({ ok: true, text: "Evento salvato." }); refresh();
  }
  async function deleteEvent() {
    if (!ev || !window.confirm(`Eliminare "${ev.name}" con presenze ed equipaggi?`)) return;
    if (fail((await supabase.from("lmu_events").delete().eq("id", ev.id)).error)) return;
    setSelId(""); refresh();
  }

  // ------------------------------------------------------------ aggiornamento dalla pagina ufficiale
  async function syncNow() {
    setSyncing(true); setMsg(null);
    try {
      const { data, error } = await supabase.functions.invoke("lmu-sync", { body: { action: "sync" } });
      if (error) {
        let text = error.message;
        try { const ctx = (error as { context?: Response }).context; if (ctx) text = ((await ctx.json()) as { error?: string }).error ?? text; } catch { /* generico */ }
        throw new Error(text);
      }
      setMsg({ ok: true, text: `Controllo fatto: ${((data as { report?: string[] })?.report ?? []).join(" · ")}` });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
    setSyncing(false); refresh();
  }
  async function saveSettings(patch: Row) {
    if (!fail((await supabase.from("lmu_settings").update(patch).eq("id", 1)).error)) refresh();
  }
  function addSource() {
    const u = newUrl.trim();
    if (!/^https:\/\/(www\.)?lemansultimate\.com\//.test(u)) return setMsg({ ok: false, text: "Incolla un indirizzo della pagina ufficiale (https://lemansultimate.com/…)." });
    const cur: string[] = settings?.source_urls ?? [];
    if (!cur.includes(u)) void saveSettings({ source_urls: [...cur, u] });
    setNewUrl("");
  }

  // ------------------------------------------------------------ presenze
  async function setPresence(driverId: string, status: string) {
    const cur = att.find((a) => a.driver_id === driverId);
    const r = cur ? await supabase.from("lmu_attendance").update({ status }).eq("id", cur.id)
      : await supabase.from("lmu_attendance").insert({ event_id: selId, driver_id: driverId, status, class: ev?.classes?.length === 1 ? ev.classes[0] : null });
    if (!fail(r.error)) void load();
  }
  async function updAtt(a: Row, patch: Row) {
    if (!fail((await supabase.from("lmu_attendance").update(patch).eq("id", a.id)).error)) void load();
  }
  async function delAtt(a: Row) {
    if (!fail((await supabase.from("lmu_attendance").delete().eq("id", a.id)).error)) void load();
  }

  // Nuovo pilota direttamente da qui (anagrafica comune a tutti i giochi)
  async function newDriver() {
    const el = document.getElementById("lmu-new-nick") as HTMLInputElement | null;
    const nickname = el?.value.trim() ?? "";
    if (!nickname) return setMsg({ ok: false, text: "Scrivi il nickname del pilota." });
    if (drivers.some((d) => String(d.nickname).toLowerCase() === nickname.toLowerCase()))
      return setMsg({ ok: false, text: `${nickname} è già in elenco: sceglilo dalla tendina.` });
    const r = await supabase.from("drivers").insert({ nickname, games: ["lmu"] }).select("id").single();
    if (fail(r.error)) return;
    if (el) el.value = "";
    setMsg({ ok: true, text: `Pilota ${nickname} creato: ora puoi segnare la presenza.` });
    refresh();
  }

  // ------------------------------------------------------------ equipaggi
  async function addCrew() {
    const n = crews.length + 1;
    const r = await supabase.from("lmu_crews").insert({ event_id: selId, name: `DSP ${n}`, class: ev?.classes?.[0] ?? null });
    if (!fail(r.error)) void load();
  }
  async function updCrew(c: Row, patch: Row) {
    if (!fail((await supabase.from("lmu_crews").update(patch).eq("id", c.id)).error)) void load();
  }
  async function delCrew(c: Row) {
    if (!window.confirm(`Eliminare l'equipaggio ${c.name}?`)) return;
    if (!fail((await supabase.from("lmu_crews").delete().eq("id", c.id)).error)) void load();
  }
  async function addMember(c: Row, driverId: string) {
    if (!driverId) return;
    const order = members.filter((m) => m.crew_id === c.id).length;
    if (!fail((await supabase.from("lmu_crew_members").insert({ crew_id: c.id, driver_id: driverId, sort_order: order })).error)) void load();
  }
  async function delMember(m: Row) {
    if (!fail((await supabase.from("lmu_crew_members").delete().eq("id", m.id)).error)) void load();
  }

  const counts = useMemo(() => Object.fromEntries(STATUS.map((s) => [s.value, att.filter((a) => a.status === s.value).length])), [att]);
  const sortedAtt = useMemo(() => [...att].sort((a, b) => STATUS.findIndex((s) => s.value === a.status) - STATUS.findIndex((s) => s.value === b.status) || nick(a.driver_id).localeCompare(nick(b.driver_id))), [att, nick]);
  const notListed = drivers.filter((d) => !att.some((a) => a.driver_id === d.id));

  // Avvisi sugli equipaggi (mai blocchi)
  const crewWarnings = (c: Row) => {
    const ms = members.filter((m) => m.crew_id === c.id);
    const w: string[] = [];
    if (ms.length < 2 || ms.length > 3) w.push(`${ms.length} pilot${ms.length === 1 ? "a" : "i"}: di solito 2-3`);
    ms.forEach((m) => {
      const a = att.find((x) => x.driver_id === m.driver_id);
      if (!a) w.push(`${nick(m.driver_id)}: presenza non registrata`);
      else if (a.status === "no") w.push(`${nick(m.driver_id)} ha detto di no`);
      else if (a.status === "maybe") w.push(`${nick(m.driver_id)} è in forse`);
      if (a?.class && c.class && a.class !== c.class) w.push(`${nick(m.driver_id)} preferisce ${a.class}`);
      if (c.slot && a?.slots?.length && !a.slots.includes(c.slot)) w.push(`${nick(m.driver_id)} non ha indicato la fascia ${c.slot}`);
      const other = members.find((x) => x.driver_id === m.driver_id && x.crew_id !== c.id);
      if (other) w.push(`${nick(m.driver_id)} è anche in ${crews.find((x) => x.id === other.crew_id)?.name ?? "un altro equipaggio"}`);
    });
    return w;
  };

  // Tabelle per Discord (immagine a colori)
  const crewTable = useMemo<Table | null>(() => ev ? {
    title: `Equipaggi DSP · ${ev.name}`, subtitle: `Le Mans Ultimate · ${weekLabel(ev)}${ev.track ? ` · ${ev.track}` : ""}`,
    columns: ["Equipaggio", "N°", "Classe", "Vettura", "Fascia", "Piloti"], colorCol: 2,
    rows: crews.map((c) => [c.name, c.car_number ?? "", c.class ?? "", c.car_model ?? "", c.slot ?? "", members.filter((m) => m.crew_id === c.id).map((m) => nick(m.driver_id)).join(" · ")]),
    colors: crews.map((c) => classColor(c.class)),
  } : null, [ev, crews, members, nick]);
  const attTable = useMemo<Table | null>(() => ev ? {
    title: `Presenze DSP · ${ev.name}`, subtitle: `Le Mans Ultimate · ${weekLabel(ev)} · ${counts.yes} ci sono, ${counts.maybe} forse`,
    columns: ["Pilota", "Presenza", "Classe", "Fasce"], colorCol: 1,
    rows: sortedAtt.map((a) => [nick(a.driver_id), STATUS.find((s) => s.value === a.status)?.label ?? "", a.class ?? "", (a.slots ?? []).join(", ")]),
    colors: sortedAtt.map((a) => STATUS.find((s) => s.value === a.status)?.color ?? null),
  } : null, [ev, sortedAtt, counts, nick]);

  const onlineTable = useMemo<Table>(() => {
    const fmtT = (iso: string) => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
    const fmtD = (iso: string) => new Date(iso).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Rome" });
    const colr: Record<string, string> = { beginner: "#1f9d55", intermediate: "#d69e2e", advanced: "#d81e2a" };
    const groups: { r: Row; times: string[] }[] = [];
    online.filter((r) => tier === "all" || r.tier === tier).forEach((r) => {
      const g = groups.find((x) => x.r.tier === r.tier && x.r.name === r.name && x.r.track === r.track);
      if (g) g.times.push(r.starts_at as string); else groups.push({ r, times: [r.starts_at as string] });
    });
    return {
      title: "Gare online ufficiali · prossime 24 ore", subtitle: "Le Mans Ultimate · orari in ora italiana",
      columns: ["Livello", "Gara", "Circuito", "Durata", "Orari"], colorCol: 0,
      rows: groups.map((g) => [String(g.r.tier), String(g.r.name), (g.r.track as string) ?? "", g.r.duration_min ? `${g.r.duration_min} min` : "", Object.entries(g.times.reduce<Record<string, string[]>>((m, t) => { (m[fmtD(t)] ??= []).push(fmtT(t)); return m; }, {})).map(([d, ts]) => `${d}: ${ts.join(", ")}`).join(" · ")]),
      colors: groups.map((g) => colr[g.r.tier as string] ?? null),
    };
  }, [online, tier]);

  const canC = can("endurance", "create"), canU = can("endurance", "update"), canD = can("endurance", "delete");
  const today = todayRome();
  const firstNext = events.find((e) => phaseOf(e, today) === "next")?.id;

  return (
    <>
      <h2>Le Mans Ultimate – special events</h2>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}

      <div className="lmu-events">
        {events.filter((e) => showPast || phaseOf(e, today) !== "past" || e.id === selId).map((e) => {
          const ph = phaseOf(e, today);
          return (
          <button key={e.id} className={`card lmu-event phase-${ph}${e.id === selId ? " active" : ""}${ph === "past" ? " past" : ""}`} onClick={() => { setSelId(e.id); setForm(null); }}>
            <div className="lmu-event-main">
              <span className="lmu-event-top">
                <strong>{e.name}</strong>
                {ph === "live" && <span className="phase-badge phase-live">● In corso</span>}
                {ph === "next" && e.id === firstNext && <span className="phase-badge phase-next">Prossimo</span>}
              </span>
              {e.source === "official" ? <span className="src-tag" title="Preso dalla pagina ufficiale e aggiornato da solo">ufficiale</span> : <span className="src-tag manual" title="Aggiunto dallo staff">staff</span>}
              <span className="muted small">{weekLabel(e)}{e.duration_hours ? ` · ${Number(e.duration_hours)} ore` : ""}</span>
              <span className="lmu-classes">{(e.classes ?? []).map((c: string) => <span key={c} className="class-tag" style={{ background: classColor(c) }}>{c}</span>)}</span>
              {ph === "past" && <span className="badge">{e.status === "scheduled" ? "Disputato" : EV_STATUS.find((s) => s.value === e.status)?.label}</span>}
            </div>
            <TrackOutline names={[e.track as string, e.name as string]} size={34} className="lmu-event-track" />
          </button>
          );
        })}
        {canC && <button className="card lmu-event add" onClick={() => setForm(emptyEvent())}>+ Nuovo evento</button>}
      </div>
      <div className="row lmu-toolbar" style={{ flexWrap: "wrap", alignItems: "center" }}>
        {events.some((e) => phaseOf(e, today) === "past") && (
          <label className="check"><input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} /> Mostra eventi passati ({events.filter((e) => phaseOf(e, today) === "past").length})</label>
        )}
        <span className="muted small">
          Aggiornamento automatico dalla pagina ufficiale: {settings?.auto_import === false ? "spento" : settings?.last_import_at ? `ultimo controllo ${new Date(settings.last_import_at).toLocaleString("it-IT")}` : "attivo, primo controllo in corso"}
        </span>
        <button className="btn small" onClick={() => void openLink(((settings?.source_urls as string[] | undefined) ?? []).slice(-1)[0] ?? "https://lemansultimate.com/special-events-calendar-q3-4-2026/")}>Apri la pagina ufficiale degli special events</button>
        {canC && <button className="btn small" disabled={syncing} onClick={() => void syncNow()}>{syncing ? "Controllo…" : "Controlla adesso"}</button>}
      </div>
      <h3 style={{ marginTop: 24 }}>Gare online ufficiali · prossime 24 ore</h3>
      <p className="small-note">Le gare giornaliere organizzate da Le Mans Ultimate (fonte: RaceControl.gg). Orari in ora italiana, aggiornati ogni 3 ore.</p>
      <div className="pills">
        {[["all", "Tutti i livelli"], ["beginner", "Beginner"], ["intermediate", "Intermediate"], ["advanced", "Advanced"]].map(([k, l]) => (
          <button key={k} className={tier === k ? "active" : ""} onClick={() => setTier(k)}>{l}</button>
        ))}
      </div>
      {(() => {
        const list2 = online.filter((r) => tier === "all" || r.tier === tier);
        const col: Record<string, string> = { beginner: "#1f9d55", intermediate: "#d69e2e", advanced: "#d81e2a" };
        if (!list2.length) return <p className="muted">Nessuna gara ufficiale nelle prossime 24 ore{tier !== "all" ? " per questo livello" : ""}.</p>;
        // una sola scheda per gara (livello + nome + circuito), con tutti gli orari
        const groups: Row[] = [];
        for (const r of list2) {
          const g = groups.find((x) => x.tier === r.tier && x.name === r.name && x.track === r.track);
          if (g) (g.times as string[]).push(r.starts_at as string);
          else groups.push({ ...r, times: [r.starts_at as string] });
        }
        const hm = (iso: string) => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
        const dd = (iso: string) => new Date(iso).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Rome" });
        return (
          <div className="lmu-events">
            {groups.map((g) => {
              const times = g.times as string[];
              return (
                <div key={g.id as string} className="card lmu-event">
                  <div className="lmu-event-main">
                    <span className="class-tag" style={{ background: col[g.tier as string] ?? "#5b6170" }}>{g.tier as string}</span>
                    <strong>{g.name as string}</strong>
                    <span className="muted small">{g.track ? `${g.track}` : ""}{g.duration_min ? `${g.track ? " · " : ""}${g.duration_min} min` : ""}</span>
                    <span className="small" style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                      {times.map((t, i) => (
                        <span key={t} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                          {(i === 0 || dd(t) !== dd(times[i - 1])) && <b style={{ marginLeft: i ? 8 : 0 }}>{dd(t)}</b>}
                          <button className="btn small" title="Aggiungi a Google Calendar" onClick={() => void openLink(gcalOnline({ ...g, starts_at: t }))}>{hm(t)}</button>
                        </span>
                      ))}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        );
      })()}
      <button className="btn small" onClick={() => void openLink("https://racecontrol.gg/")}>Apri RaceControl.gg</button>
      <span className="muted small"> Tocca un orario per aggiungere quella gara a Google Calendar.</span>
      {can("exports", "create") && onlineTable.rows.length > 0 && <DiscordPublish table={onlineTable} topic="lmu" />}

      {settings?.last_import_result && <p className="small-note">Ultimo esito: {settings.last_import_result}</p>}
      <p className="small-note">Per aggiungere solo gli special event che ti interessano (e non tutti), apri l'evento qui sopra e usa "Aggiungi questo evento a Google Calendar". Il calendario sotto invece li aggiunge tutti insieme, come abbonamento che si aggiorna da solo.</p>
      <CalendarFeed scopes={[{ code: "lmu", label: "Solo Le Mans Ultimate" }, { code: "tutto", label: "Tutto DSP (F1, F2 e Le Mans Ultimate)" }]} />

      {form && (
        <div className="form-grid card">
          <label>Nome *<input value={form.name} placeholder="6 Hours Monza" onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Circuito<input value={form.track ?? ""} onChange={(e) => setForm({ ...form, track: e.target.value })} /></label>
          <label>Durata (ore)<input type="number" min={1} step={0.5} value={form.duration_hours ?? ""} onChange={(e) => setForm({ ...form, duration_hours: e.target.value })} /></label>
          <label>Settimana (w/c) *<input type="date" value={form.week_start ?? ""} onChange={(e) => setForm({ ...form, week_start: e.target.value })} /></label>
          <label>Giorno della gara (se noto)<input type="date" value={form.race_day ?? ""} onChange={(e) => setForm({ ...form, race_day: e.target.value })} /></label>
          <label>Stato<select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>{EV_STATUS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
          <label>Classi (separate da virgola)<input value={form.classes} onChange={(e) => setForm({ ...form, classes: e.target.value })} /></label>
          <label>Fasce orarie (separate da virgola)<input value={form.slots} placeholder="es. Sab 14:00, Dom 20:00" onChange={(e) => setForm({ ...form, slots: e.target.value })} /></label>
          <label className="wide">Pagina ufficiale<input value={form.official_url ?? ""} placeholder="https://lemansultimate.com/…" onChange={(e) => setForm({ ...form, official_url: e.target.value })} /></label>
          <label className="wide">Note<textarea rows={2} value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
          <div className="row"><button className="btn primary" onClick={() => void saveEvent()}>Salva evento</button><button className="btn" onClick={() => setForm(null)}>Annulla</button></div>
        </div>
      )}

      {ev && !form && (
        <>
          <div className="card lmu-head">
            <div className="race-tile-body">
              <div>
                <h3>{ev.name}{ev.track ? ` · ${ev.track}` : ""}</h3>
                <p className="muted small">{weekLabel(ev)}{ev.duration_hours ? ` · ${Number(ev.duration_hours)} ore` : ""} · {(ev.slots ?? []).length ? `Fasce: ${ev.slots.join(", ")}` : "Orari non ancora pubblicati"}</p>
                {ev.notes && <p className="small-note">{ev.notes}</p>}
              </div>
              <TrackOutline names={[ev.track as string, ev.name as string]} size={64} />
            </div>
            <div className="row" style={{ flexWrap: "wrap" }}>
              <button className="btn small primary" onClick={() => void openLink(gcalEventUrl(ev))}>Aggiungi questo evento a Google Calendar</button>
              {ev.official_url && <button className="btn small" onClick={() => void openLink(ev.official_url)}>Pagina ufficiale</button>}
              {canU && <button className="btn small" onClick={() => setForm({ ...ev, classes: (ev.classes ?? []).join(", "), slots: (ev.slots ?? []).join(", "), duration_hours: ev.duration_hours ?? "", race_day: ev.race_day ?? "" })}>Modifica evento</button>}
              {canD && <button className="btn small danger" onClick={() => void deleteEvent()}>Elimina</button>}
            </div>
          </div>

          <div className="tabs">
            <button className={tab === "attendance" ? "active" : ""} onClick={() => setTab("attendance")}>Presenze · {counts.yes} sì · {counts.maybe} forse</button>
            <button className={tab === "crews" ? "active" : ""} onClick={() => setTab("crews")}>Equipaggi · {crews.length}</button>
            <button className={tab === "stints" ? "active" : ""} onClick={() => setTab("stints")}>Piano stint</button>
          </div>

          {tab === "attendance" && (
            <section className="crud">
              {canC && (
                <div className="card lmu-add">
                  <span>Aggiungi pilota:</span>
                  <select id="lmu-add-driver" defaultValue="">
                    <option value="">— scegli —</option>
                    <optgroup label="Piloti Le Mans Ultimate">
                      {notListed.filter((d) => d.plays_lmu).map((d) => <option key={d.id} value={d.id}>{d.nickname}</option>)}
                    </optgroup>
                    <optgroup label="Altri iscritti DSP (diventano piloti LMU)">
                      {notListed.filter((d) => !d.plays_lmu).map((d) => <option key={d.id} value={d.id}>{d.nickname}</option>)}
                    </optgroup>
                  </select>
                  {STATUS.map((s) => (
                    <button key={s.value} className="btn small status-btn" style={{ borderColor: s.color }} onClick={() => {
                      const el = document.getElementById("lmu-add-driver") as HTMLSelectElement | null;
                      if (el?.value) { void setPresence(el.value, s.value); el.value = ""; }
                    }}>{s.label}</button>
                  ))}
                  {can("drivers", "create") && (
                    <span className="lmu-new-driver">
                      <input id="lmu-new-nick" placeholder="Nuovo iscritto: nickname" />
                      <button className="btn small" onClick={() => void newDriver()}>Crea pilota</button>
                    </span>
                  )}
                </div>
              )}
              <div className="card table-wrap stack">
                <table>
                  <thead><tr><th>Pilota</th><th>Presenza</th><th>Classe</th><th>Fasce orarie</th><th>Note</th><th></th></tr></thead>
                  <tbody>
                    {sortedAtt.map((a) => (
                      <tr key={a.id}>
                        <td><strong>{nick(a.driver_id)}</strong></td>
                        <td className="status-group" data-label="Presenza">
                          {STATUS.map((s) => (
                            <button key={s.value} disabled={!canU} className={`status-pill${a.status === s.value ? " on" : ""}`}
                              style={a.status === s.value ? { background: s.color, borderColor: s.color } : { borderColor: s.color }}
                              onClick={() => a.status !== s.value && void setPresence(a.driver_id, s.value)}>{s.label}</button>
                          ))}
                        </td>
                        <td data-label="Classe">
                          <select disabled={!canU} value={a.class ?? ""} onChange={(e) => void updAtt(a, { class: e.target.value || null })}>
                            <option value="">—</option>
                            {[...new Set([...(ev.classes ?? []), ...(a.class ? [a.class] : [])])].map((c) => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </td>
                        <td data-label="Fasce orarie">
                          {(ev.slots ?? []).length === 0 ? <span className="muted small">orari non pubblicati</span> : (ev.slots as string[]).map((sl) => (
                            <label key={sl} className="check inline">
                              <input type="checkbox" disabled={!canU} checked={(a.slots ?? []).includes(sl)}
                                onChange={(e) => void updAtt(a, { slots: e.target.checked ? [...(a.slots ?? []), sl] : (a.slots ?? []).filter((x: string) => x !== sl) })} /> {sl}
                            </label>
                          ))}
                        </td>
                        <td data-label="Note"><input disabled={!canU} defaultValue={a.notes ?? ""} onBlur={(e) => e.target.value !== (a.notes ?? "") && void updAtt(a, { notes: e.target.value || null })} /></td>
                        <td className="actions">{canD && <button className="btn small" onClick={() => void delAtt(a)}>Togli</button>}</td>
                      </tr>
                    ))}
                    {att.length === 0 && <tr><td colSpan={6} className="muted">Nessuna presenza registrata.</td></tr>}
                  </tbody>
                </table>
              </div>
              {can("exports", "create") && <DiscordPublish table={attTable} topic="lmu" />}
            </section>
          )}

          {tab === "crews" && (
            <section className="crud">
              <div className="lmu-crews">
                {crews.map((c) => {
                  const ms = members.filter((m) => m.crew_id === c.id);
                  const warn = crewWarnings(c);
                  const candidates = [...drivers].filter((d) => !ms.some((m) => m.driver_id === d.id))
                    .sort((a, b) => {
                      const ra = STATUS.findIndex((s) => s.value === att.find((x) => x.driver_id === a.id)?.status);
                      const rb = STATUS.findIndex((s) => s.value === att.find((x) => x.driver_id === b.id)?.status);
                      return (ra < 0 ? 9 : ra) - (rb < 0 ? 9 : rb) || String(a.nickname).localeCompare(String(b.nickname));
                    });
                  return (
                    <div key={c.id} className="card crew" style={{ borderTopColor: classColor(c.class) }}>
                      <div className="crew-fields">
                        <label>Nome<input disabled={!canU} defaultValue={c.name} onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && void updCrew(c, { name: e.target.value.trim() })} /></label>
                        <label>N°<input disabled={!canU} defaultValue={c.car_number ?? ""} onBlur={(e) => e.target.value !== (c.car_number ?? "") && void updCrew(c, { car_number: e.target.value || null })} /></label>
                        <label>Classe
                          <select disabled={!canU} value={c.class ?? ""} onChange={(e) => void updCrew(c, { class: e.target.value || null })}>
                            <option value="">—</option>
                            {[...new Set([...(ev.classes ?? []), ...(c.class ? [c.class] : [])])].map((x) => <option key={x} value={x}>{x}</option>)}
                          </select>
                        </label>
                        <label>Vettura<input disabled={!canU} defaultValue={c.car_model ?? ""} onBlur={(e) => e.target.value !== (c.car_model ?? "") && void updCrew(c, { car_model: e.target.value || null })} /></label>
                        <label>Fascia
                          <select disabled={!canU} value={c.slot ?? ""} onChange={(e) => void updCrew(c, { slot: e.target.value || null })}>
                            <option value="">—</option>
                            {[...new Set([...(ev.slots ?? []), ...(c.slot ? [c.slot] : [])])].map((x) => <option key={x} value={x}>{x}</option>)}
                          </select>
                        </label>
                      </div>
                      <div className="crew-members">
                        {ms.map((m) => {
                          const st = STATUS.find((s) => s.value === att.find((x) => x.driver_id === m.driver_id)?.status);
                          return (
                            <span key={m.id} className="member" style={{ borderColor: st?.color ?? "var(--line)" }}>
                              {nick(m.driver_id)}
                              {canU && <button title="Togli" onClick={() => void delMember(m)}>×</button>}
                            </span>
                          );
                        })}
                        {canU && (
                          <select value="" onChange={(e) => void addMember(c, e.target.value)}>
                            <option value="">+ pilota</option>
                            {[["Piloti Le Mans Ultimate", true], ["Altri iscritti DSP", false]].map(([label, lmu]) => (
                              <optgroup key={String(label)} label={String(label)}>
                                {candidates.filter((d) => !!d.plays_lmu === lmu).map((d) => {
                                  const st = STATUS.find((s) => s.value === att.find((x) => x.driver_id === d.id)?.status);
                                  return <option key={d.id} value={d.id}>{d.nickname}{st ? ` (${st.label.toLowerCase()})` : ""}</option>;
                                })}
                              </optgroup>
                            ))}
                          </select>
                        )}
                      </div>
                      {warn.length > 0 && <ul className="crew-warn">{warn.map((w) => <li key={w}>{w}</li>)}</ul>}
                      {canD && <div className="row"><button className="btn small danger" onClick={() => void delCrew(c)}>Elimina equipaggio</button></div>}
                    </div>
                  );
                })}
                {canC && <button className="card crew add" onClick={() => void addCrew()}>+ Nuovo equipaggio</button>}
              </div>
              {crews.length === 0 && !canC && <p className="muted">Nessun equipaggio.</p>}
              {can("exports", "create") && <DiscordPublish table={crewTable} topic="lmu" />}
            </section>
          )}
          {tab === "stints" && ev && (
            <LmuStints ev={ev} crews={crews} members={members} nick={nick} color={classColor} canC={canC} canU={canU} canD={canD} canPublish={can("exports", "create")} />
          )}
        </>
      )}
      {events.length === 0 && !form && <p className="muted">Nessun evento. {canC ? "Aggiungilo con \"+ Nuovo evento\"." : ""}</p>}

      <LmuHonours canC={canC} canU={canU} canD={canD} canPublish={can("exports", "create")} color={classColor} />

      {isAdmin && settings && (
        <section className="crud">
          <h3>Aggiornamento automatico (solo amministratori)</h3>
          <div className="card">
            <label className="check"><input type="checkbox" checked={!!settings.auto_import} onChange={(e) => void saveSettings({ auto_import: e.target.checked })} /> Ogni giorno leggi la pagina ufficiale e aggiungi i nuovi special events</label>
            <p className="small-note">Gli eventi finiti passano da soli a "Disputato". Un evento modificato a mano dallo staff non viene più cambiato dall'aggiornamento; uno eliminato non viene reinserito. Le pagine dei trimestri successivi vengono cercate da sole.</p>
            <p className="small-note">Pagine controllate:</p>
            <ul className="small-note">
              {(settings.source_urls ?? []).map((u: string) => (
                <li key={u}><button className="link" onClick={() => void openLink(u)}>{u}</button>{" "}
                  <button className="btn small" onClick={() => void saveSettings({ source_urls: (settings.source_urls as string[]).filter((x) => x !== u) })}>Togli</button></li>
              ))}
            </ul>
            <div className="row" style={{ flexWrap: "wrap" }}>
              <input style={{ flex: 1, minWidth: 260 }} value={newUrl} placeholder="https://lemansultimate.com/special-events-calendar-…" onChange={(e) => setNewUrl(e.target.value)} />
              <button className="btn small" onClick={addSource}>Aggiungi pagina</button>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
