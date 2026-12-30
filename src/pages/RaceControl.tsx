import { useLatest } from "../lib/latest";
import { romeInstant } from "../lib/romeDate";
import { useCallback, useEffect, useMemo, useState } from "react";
import { takeTab, useOpenTab } from "../lib/deepLink";
import type { Row } from "../components/CrudPage";
import AbsencesPanel from "../components/AbsencesPanel";
import MediaLinks from "../components/MediaLinks";
import DiscordQueuePanel from "../components/DiscordQueuePanel";
import AiSuggestion from "../components/AiSuggestion";
import DecisionForm, { describeDecision } from "../components/DecisionForm";
import RaceControlChat from "../components/RaceControlChat";
import { useAuth } from "../lib/auth";
import { parseCsv, rowKey } from "../lib/csv";
import { useGame } from "../lib/game";
import { bestMatch, type Candidate } from "../lib/match";
import { itDate, useRows } from "../lib/options";
import { buildSessionOptions, sessionIdFor } from "../lib/sessionOptions";
import { useSeasons } from "../lib/seasons";
import { supabase } from "../lib/supabase";
import Modal, { ConfirmModal } from "../components/Modal";
import { HowTo } from "../components/PhoneFold";

const KIND = [
  { value: "race", label: "Gara" }, { value: "sprint", label: "Sprint" },
  { value: "qualifying", label: "Qualifica" }, { value: "other", label: "Altro" },
];
const STATUS: Record<string, string> = { open: "Da decidere", decided: "Decisa", dismissed: "Archiviata" };
// ogni stato: colore + simbolo + testo (mai solo colore)
const STATUS_TONE: Record<string, { tone: string; icon: string }> = { open: { tone: "warning", icon: "●" }, decided: { tone: "success", icon: "✓" }, dismissed: { tone: "", icon: "–" } };
const StatusBadge = ({ status }: { status: string }) => (
  <span className={`badge ${STATUS_TONE[status]?.tone ?? ""}`}><span aria-hidden="true">{STATUS_TONE[status]?.icon}</span>{STATUS[status] ?? status}</span>
);

// Scadenze del regolamento 7.3: giorno della gara + N giorni, alle 23:59
function deadline(raceDate: string, days: number): Date {
  return romeInstant(raceDate, "23:59", days);
}
const fmt = (d: Date) => d.toLocaleString("it-IT", { timeZone: "Europe/Rome", weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function RaceControl() {
  const { can, categoryAllowed, profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const { game } = useGame();
  const s = useSeasons();
  const champId = s.season?.championship_id as string | undefined;
  const cats = useRows("categories", "sort_order", (q) => q.eq("championship_id", champId), champId, !!champId);
  // Giudici per categoria (23/11/2026): un account limitato vede solo le sue categorie qui.
  // Chi non ha restrizioni (compresi gli amministratori) le vede tutte, come sempre.
  const allowedCats = useMemo(() => cats.rows.filter((c) => categoryAllowed(c.id as string)), [cats.rows, categoryAllowed]);
  const [categoryId, setCategoryId] = useState("");
  const catRow = allowedCats.find((c) => c.id === categoryId) ?? allowedCats[0];
  const cat = (catRow?.id as string) ?? "";
  const events = useRows("events", "starts_on", (q) => q.eq("season_id", s.seasonId).eq("category_id", cat).eq("kind", "race"), `${s.seasonId}:${cat}`, !!s.seasonId && !!cat);
  const drivers = useRows("drivers", "nickname");
  const aliases = useRows("driver_aliases", "alias");
  const eventIds = events.rows.map((e) => e.id as string);
  const sessions = useRows("sessions", "created_at", (q) => q.in("event_id", eventIds), eventIds.join(","), eventIds.length > 0);

  const [eventId, setEventId] = useState("");
  const event = events.rows.find((e) => e.id === eventId) ?? null;
  const [reports, setReports] = useState<Row[]>([]);
  const [defenses, setDefenses] = useState<Row[]>([]);
  const [decisions, setDecisions] = useState<Row[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"" | "open" | "decided" | "dismissed">("");
  const [mode, setMode] = useState<"" | "import">("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [tick, setTick] = useState(0);
  const [tab, setTab] = useState<"reports" | "absences">(() => (takeTab("race_control") === "absences" ? "absences" : "reports"));
  // notifica "nuovo pilota su Discord da confermare": apre la scheda delle assenze
  useOpenTab("race_control", (t) => { if (t === "absences" || t === "reports") setTab(t); });
  const [prefill, setPrefill] = useState<{ reportId: string; n: number; fields: Row; suggestionId: string | null } | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [decOpen, setDecOpen] = useState<string | null>(null);
  const [delIds, setDelIds] = useState<string[] | null>(null);
  const [delWarn, setDelWarn] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Segnalazioni automatiche dal modulo (23/11/2026): dsp.categories.report_sheet_id/gid
  // indica se QUESTA categoria ha un modulo collegato. Il controllo vero è ogni 10 minuti;
  // questo pulsante serve solo a non aspettare.
  const [segSettings, setSegSettings] = useState<Row | null>(null);
  const [segSyncing, setSegSyncing] = useState(false);
  useEffect(() => {
    void supabase.from("segnalazioni_settings").select("*").eq("id", 1).maybeSingle().then(({ data }) => setSegSettings(data as Row | null));
  }, [tick]);
  async function setDiscordDm(on: boolean) {
    const { error } = await supabase.from("segnalazioni_settings").update({ discord_dm: on }).eq("id", 1);
    if (error) setMsg({ ok: false, text: error.message });
    else { setSegSettings((s) => (s ? { ...s, discord_dm: on } : s)); setMsg({ ok: true, text: on ? "Messaggi privati su Discord attivati" : "Messaggi privati su Discord spenti" }); }
  }
  async function syncSegnalazioni() {
    setSegSyncing(true); setMsg(null);
    try {
      const { data, error } = await supabase.functions.invoke("segnalazioni-sync", { body: {} });
      if (error) {
        let text = error.message;
        try { const ctx = (error as { context?: Response }).context; if (ctx) text = ((await ctx.json()) as { error?: string }).error ?? text; } catch { /* generico */ }
        throw new Error(text);
      }
      setMsg({ ok: true, text: `Controllo fatto: ${((data as { report?: string[] })?.report ?? []).join(" · ")}` });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
    setSegSyncing(false); setTick((t) => t + 1);
  }

  useEffect(() => {
    if (eventId && !events.rows.some((e) => e.id === eventId)) setEventId("");
  }, [events.rows, eventId]);

  const begin = useLatest();
  const load = useCallback(async () => {
    const current = begin();
    if (!eventIds.length) { setReports([]); setDefenses([]); setDecisions([]); return; }
    let q = supabase.from("incident_reports").select("*").in("event_id", eventIds);
    if (eventId) q = q.eq("event_id", eventId);
    const { data: rs, error } = await q.order("submitted_at");
    if (!current()) return;
    if (error) setMsg({ ok: false, text: error.message });
    const list = (rs ?? []) as Row[];
    setReports(list);
    const ids = list.map((r) => r.id);
    if (ids.length) {
      const [{ data: df }, { data: dc }] = await Promise.all([
        supabase.from("report_defenses").select("*").in("report_id", ids).order("submitted_at"),
        supabase.from("decisions").select("*").in("report_id", ids).order("decided_at"),
      ]);
      if (!current()) return;
      setDefenses((df ?? []) as Row[]);
      setDecisions((dc ?? []) as Row[]);
    } else { setDefenses([]); setDecisions([]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventIds.join(","), eventId, tick]);
  useEffect(() => { void load(); }, [load]);

  const nick = (id: unknown) => drivers.rows.find((d) => d.id === id)?.nickname as string | undefined;
  const evOf = (id: unknown) => events.rows.find((e) => e.id === id);
  // Tutte le gare del calendario (non solo quelle con il risultato già caricato)
  const sessionOptions = useMemo(() => buildSessionOptions(events.rows, sessions.rows), [sessions.rows, events.rows]);

  const driverCands: Candidate<string>[] = useMemo(() => [
    ...drivers.rows.map((d) => ({ text: d.nickname as string, value: d.id as string })),
    ...aliases.rows.map((a) => ({ text: a.alias as string, value: a.driver_id as string })),
  ], [drivers.rows, aliases.rows]);

  async function setStatus(r: Row, status: string) {
    const { error } = await supabase.from("incident_reports").update({ status }).eq("id", r.id);
    if (error) setMsg({ ok: false, text: error.message }); else setTick((t) => t + 1);
  }
  function toggleSelected(id: string) {
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  async function deleteReports(ids: string[], confirmed = false) {
    if (!ids.length) return;
    const decCount = decisions.filter((d) => ids.includes(d.report_id as string)).length;
    const warn = decCount
      ? `Attenzione: ${decCount} decisione/i già registrate su quest${ids.length > 1 ? "e segnalazioni" : "a segnalazione"} resteranno valide (patente e classifica non cambiano), ma perderanno il collegamento con la segnalazione cancellata.\n\n`
      : "";
    if (!confirmed) { setDelWarn(warn); setDelIds(ids); return; }
    setDelIds(null);
    const { error } = await supabase.from("incident_reports").delete().in("id", ids);
    if (error) { setMsg({ ok: false, text: error.message }); return; }
    setSelected(new Set()); setSelecting(false); setOpen(null);
    setMsg({ ok: true, text: ids.length > 1 ? `Cancellate ${ids.length} segnalazioni.` : "Cancellata 1 segnalazione." });
    setTick((t) => t + 1);
  }
  async function toggleDecision(d: Row) {
    const { error } = await supabase.from("decisions").update({ status: d.status === "active" ? "cancelled" : "active" }).eq("id", d.id);
    if (error) setMsg({ ok: false, text: error.message }); else setTick((t) => t + 1);
  }

  const deadlines = event && catRow ? [
    { label: "Segnalazioni", at: deadline(event.starts_on, catRow.report_deadline_days ?? 1) },
    { label: "Difese", at: deadline(event.starts_on, catRow.defense_deadline_days ?? 2) },
    { label: "Responso dei giudici", at: deadline(event.starts_on, catRow.verdict_deadline_days ?? 3) },
  ] : [];
  const now = new Date();
  const openCount = reports.filter((r) => r.status === "open").length;
  // puntualità dei giudici: una segnalazione aperta oltre la scadenza del responso è "in ritardo"
  const verdictAt = (r: Row) => { const ev = evOf(r.event_id); return ev ? deadline(ev.starts_on, catRow?.verdict_deadline_days ?? 3) : null; };
  const lateDays = (r: Row) => { const at = r.status === "open" ? verdictAt(r) : null; return at && now > at ? Math.max(1, Math.ceil((now.getTime() - at.getTime()) / 86_400_000)) : 0; };
  const lateCount = reports.filter((r) => lateDays(r) > 0).length;

  return (
    <>
      <div className="page-head"><h2>Race Control{game ? ` – ${game.name}` : ""}</h2></div>
      <div className="filters">
        <label>Stagione
          <select value={s.seasonId} onChange={(e) => s.setSeasonId(e.target.value)}>
            {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label>Gara
          <select value={eventId} onChange={(e) => setEventId(e.target.value)}>
            <option value="">Tutte le gare</option>
            {events.rows.map((e) => <option key={e.id} value={e.id}>R{e.round_number ?? "?"} · {e.title} · {itDate(e.starts_on)}</option>)}
          </select>
        </label>
      </div>
      <div className="pills" role="group" aria-label="Categoria">
        {allowedCats.map((c) => <button key={c.id} className={cat === c.id ? "active" : ""} aria-pressed={cat === c.id} onClick={() => { setCategoryId(c.id); setEventId(""); }}>{c.code}</button>)}
      </div>
      {cats.rows.length > 0 && allowedCats.length === 0 && (
        <p className="alert">Il tuo account non è abilitato a gestire Race Control per nessuna categoria. Chiedi a un amministratore di assegnarti una categoria dalla pagina Utenti.</p>
      )}

      <div className="tabs">
        <button className={tab === "reports" ? "active" : ""} onClick={() => setTab("reports")}>Segnalazioni</button>
        <button className={tab === "absences" ? "active" : ""} onClick={() => setTab("absences")}>Indisponibilità e assenze</button>
      </div>

      {tab === "absences" && s.seasonId && cat && <>
        <DiscordQueuePanel events={events.rows} drivers={drivers.rows} />
        <AbsencesPanel seasonId={s.seasonId} categoryId={cat} events={events.rows} drivers={drivers.rows} />
      </>}

      {tab === "reports" && <>
      {deadlines.length > 0 && (
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
          {deadlines.map((d) => (
            <div key={d.label} className="card stat">
              <span className="muted">{d.label} entro</span>
              <strong>{fmt(d.at)}</strong>
              <span className={`badge${now > d.at ? "" : " on"}`}>{now > d.at ? "Chiuso" : "Aperto"}</span>
            </div>
          ))}
        </div>
      )}

      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
      {lateCount > 0 && (
        <p className="alert">{lateCount === 1 ? "1 segnalazione è" : `${lateCount} segnalazioni sono`} ancora da decidere oltre la scadenza del responso
          ({catRow?.verdict_deadline_days ?? 3} giorni dopo la gara, alle 23:59). I giudici devono valutarle subito: se sono già state decise fuori dall'app, segnatele come "Decisa" o "Archiviata".</p>
      )}

      <div className="row between" style={{ flexWrap: "wrap", marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>Segnalazioni <span className="muted count">{reports.length}{openCount ? ` · ${openCount} da decidere` : ""}</span></h3>
        <div className="row" style={{ flexWrap: "wrap" }}>
          {can("race_control", "delete") && !selecting && reports.length > 0 && (
            <button className="btn" onClick={() => { setSelecting(true); setSelected(new Set()); }}>Cancella segnalazioni…</button>
          )}
          {can("race_control", "delete") && selecting && (
            <>
              <button className="btn" onClick={() => { setSelecting(false); setSelected(new Set()); }}>Annulla</button>
              <button className="btn danger" disabled={!selected.size} onClick={() => void deleteReports([...selected])}>Cancella selezionate ({selected.size})</button>
            </>
          )}
          {can("race_control", "create") && (
            <button className="btn" onClick={() => setMode("import")}>Importa dal modulo (CSV)</button>
          )}
          {can("race_control", "create") && catRow?.report_sheet_id && (
            <button className="btn" disabled={segSyncing} onClick={() => void syncSegnalazioni()}>{segSyncing ? "Controllo…" : "Controlla modulo adesso"}</button>
          )}
        </div>
      </div>
      <HowTo>Le segnalazioni le invia il pilota dalla sua area ("Segnalazioni"), oppure dal modulo Google già in uso: chi ha un modulo collegato (oggi F1 e F2) le riceve qui automaticamente ogni 10 minuti, senza che i piloti cambino nulla.</HowTo>
      {catRow?.report_sheet_id && (
        <p className="small-note">Modulo {catRow.code}: {segSettings?.auto_import === false ? "importazione automatica spenta" : segSettings?.last_import_at ? `ultimo controllo ${new Date(segSettings.last_import_at as string).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}` : "attivo, primo controllo in corso"}.
          {segSettings?.last_import_result ? ` Ultimo esito: ${segSettings.last_import_result}` : ""}</p>
      )}
      {isAdmin && segSettings && (
        <label className="check small-note">
          <input type="checkbox" checked={!!segSettings.discord_dm} onChange={(e) => void setDiscordDm(e.target.checked)} />{" "}
          Avvisa in privato su Discord i piloti segnalati (serve il bot DSP e l'ID utente Discord nella scheda del pilota; non dice mai chi ha segnalato)
        </label>
      )}

      {mode === "import" && (
        <ImportPanel events={events.rows} driverCands={driverCands} reports={reports} onClose={() => setMode("")}
          onDone={(text) => { setMode(""); setMsg({ ok: true, text }); setTick((t) => t + 1); }} />
      )}

      {reports.length > 0 && (
        <div className="pills" role="group" aria-label="Filtra per stato">
          {([["", "Tutte"], ["open", "Da decidere"], ["decided", "Decise"], ["dismissed", "Archiviate"]] as const).map(([v, l]) => {
            const n = v ? reports.filter((r) => r.status === v).length : reports.length;
            return <button key={v} className={statusFilter === v ? "active" : ""} aria-pressed={statusFilter === v} onClick={() => setStatusFilter(v)}>{l} <span className="pill-count">{n}</span></button>;
          })}
        </div>
      )}
      {reports.length > 0 && statusFilter && !reports.some((r) => r.status === statusFilter) && <p className="muted">Nessuna segnalazione con questo stato.</p>}

      {reports.filter((r) => !statusFilter || r.status === statusFilter).map((r) => {
        const ev = evOf(r.event_id);
        // segnalazioni anonime: le parti in causa sono solo i piloti segnalati
        const involved = [...(r.involved_driver_ids ?? [])].filter(Boolean).map((id: string) => drivers.rows.find((d) => d.id === id)).filter(Boolean) as Row[];
        const defs = defenses.filter((d) => d.report_id === r.id);
        const decs = decisions.filter((d) => d.report_id === r.id);
        const isOpen = open === r.id;
        return (
          <div key={r.id} className={`card report-card st-${r.status}${lateDays(r) > 0 ? " is-late" : ""}`}>
            <div className="row between report-head" style={{ flexWrap: "wrap", cursor: selecting ? "default" : "pointer" }}
              role={selecting ? undefined : "button"} tabIndex={selecting ? undefined : 0} aria-expanded={selecting ? undefined : isOpen}
              onClick={() => !selecting && setOpen(isOpen ? null : r.id)}
              onKeyDown={(e) => { if (!selecting && (e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); setOpen(isOpen ? null : r.id); } }}>
              <div className="row" style={{ alignItems: "flex-start" }}>
                {selecting && (
                  <input type="checkbox" style={{ marginTop: 4 }} checked={selected.has(r.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggleSelected(r.id)} />
                )}
                <div>
                <strong>{r.code}</strong> <span className="muted">· R{ev?.round_number} {ev?.title} · {KIND.find((k) => k.value === r.session_kind)?.label} · giro {r.lap || "?"}, curva {r.corner || "?"}</span>
                <div style={{ marginTop: 4 }}>
                  {(r.involved_driver_ids ?? []).length > 1 ? "Piloti segnalati:" : "Pilota segnalato:"}{" "}
                  <strong>{(r.involved_driver_ids ?? []).map((id: string) => nick(id)).filter(Boolean).join(", ") || r.involved_names || "?"}</strong>
                </div>
                </div>
              </div>
              <span className="report-status">
                {lateDays(r) > 0 && <span className="badge danger" title={`Scadenza del responso: ${fmt(verdictAt(r)!)}`}><span aria-hidden="true">!</span>in ritardo di {lateDays(r)} {lateDays(r) === 1 ? "giorno" : "giorni"}</span>}
                <StatusBadge status={r.status} />
                {(decs.length > 0 || defs.length > 0) && <span className="muted small">{[decs.length ? `${decs.length} decisioni` : "", defs.length ? `${defs.length} difese` : ""].filter(Boolean).join(" · ")}</span>}
                <span className={`chev${isOpen ? " up" : ""}`} aria-hidden="true">▾</span>
              </span>
            </div>
            {isOpen && (
              <div style={{ marginTop: 12 }}>
                <p style={{ whiteSpace: "pre-wrap" }}>{r.description || <span className="muted">Nessuna descrizione.</span>}</p>
                {(r.media_urls ?? []).length > 0 && <MediaLinks urls={r.media_urls} />}
                {r.involved_names && (r.involved_driver_ids ?? []).length === 0 && <p className="warn">Piloti scritti nel modulo ma non riconosciuti: "{r.involved_names}". Modifica la segnalazione per sceglierli.</p>}

                <h3>Difese</h3>
                {defs.map((d) => (
                  <div key={d.id} className="card" style={{ background: "var(--panel)" }}>
                    <strong>{nick(d.driver_id) ?? d.author_name ?? "?"}</strong> <span className="muted">· {new Date(d.submitted_at).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}</span>
                    <p style={{ whiteSpace: "pre-wrap", margin: "6px 0 0" }}>{d.text}</p>
                    {(d.media_urls ?? []).length > 0 && <MediaLinks urls={d.media_urls} />}
                  </div>
                ))}
                {defs.length === 0 && <p className="muted">Nessuna difesa.</p>}
                {can("race_control", "create") && <DefenseForm reportId={r.id} drivers={involved.length ? involved : drivers.rows} onSaved={() => setTick((t) => t + 1)} />}

                <h3 style={{ marginTop: 16 }}>Decisioni dei giudici</h3>
                {decs.length === 0 && <p className="muted">Nessuna decisione registrata.</p>}
                {decs.map((d) => (
                  <div key={d.id} className="row between" style={{ padding: "8px 0", borderTop: "1px solid var(--line)", flexWrap: "wrap" }}>
                    <div>
                      <strong>{nick(d.driver_id)}</strong>: {describeDecision(d)}
                      {d.reason && <div className="small-note" style={{ margin: 0 }}>{d.reason}</div>}
                    </div>
                    <div className="row">
                      {d.status === "active" ? <span className="badge success"><span aria-hidden="true">✓</span>Attiva</span> : <span className="badge"><span aria-hidden="true">–</span>Annullata</span>}
                      {can("penalties", "update") && <button className="btn small" onClick={() => void toggleDecision(d)}>{d.status === "active" ? "Annulla" : "Riattiva"}</button>}
                    </div>
                  </div>
                ))}
                {can("penalties", "create") && involved.length > 0 && (
                  <div className="ai-row">
                    {involved.map((d) => (
                      <AiSuggestion key={d.id as string} reportId={r.id} driverId={d.id as string} driverLabel={d.nickname as string}
                        onUse={(fields, suggestionId) => setPrefill({ reportId: r.id, n: (prefill?.n ?? 0) + 1, fields, suggestionId })} />
                    ))}
                  </div>
                )}
                {can("penalties", "create") && s.seasonId && (
                  <div className="row" style={{ marginTop: 12 }}><button className="btn primary small" onClick={() => setDecOpen(r.id)}>+ Registra decisione</button></div>
                )}
                {can("penalties", "create") && s.seasonId && (decOpen === r.id || (prefill && prefill.reportId === r.id)) && (
                  <DecisionForm title={`Decisione · ${r.code ?? "segnalazione"}`} onCancel={() => { setDecOpen(null); setPrefill(null); }} key={`${r.id}-${prefill && prefill.reportId === r.id ? prefill.n : 0}`}
                    seasonId={s.seasonId} categoryId={cat} eventId={r.event_id} reportId={r.id}
                    drivers={involved} allDrivers={drivers.rows} sessions={sessionOptions}
                    defaultSessionId={sessionIdFor(sessions.rows, r.event_id as string, r.session_kind === "sprint" ? "sprint" : "race")}
                    initial={prefill && prefill.reportId === r.id ? prefill.fields : undefined}
                    aiSuggestionId={prefill && prefill.reportId === r.id ? prefill.suggestionId : null}
                    onSaved={() => { setPrefill(null); setDecOpen(null); setTick((t) => t + 1); void sessions.reload(); }} />
                )}

                <RaceControlChat reportId={r.id} />

                {(can("race_control", "update") || can("race_control", "delete")) && (
                  <div className="row end">
                    {can("race_control", "update") && r.status !== "dismissed" && <button className="btn" onClick={() => void setStatus(r, "dismissed")}>Archivia senza decisione</button>}
                    {can("race_control", "update") && r.status !== "open" && <button className="btn" onClick={() => void setStatus(r, "open")}>Riapri</button>}
                    {can("race_control", "delete") && <button className="btn danger" onClick={() => void deleteReports([r.id])}>Cancella segnalazione</button>}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      {reports.length === 0 && <p className="muted">Nessuna segnalazione {eventId ? "per questa gara" : "in questa categoria"}.</p>}
      {delIds && <ConfirmModal title={`Cancellare ${delIds.length} segnalazion${delIds.length > 1 ? "i" : "e"}?`} confirmLabel="Cancella"
        text={`${delWarn}Vengono cancellate anche le difese e i suggerimenti IA collegati. L'operazione non si può annullare.`}
        onConfirm={() => void deleteReports(delIds, true)} onClose={() => setDelIds(null)} />}
      </>}
    </>
  );
}

function DefenseForm({ reportId, drivers, onSaved }: { reportId: string; drivers: Row[]; onSaved: () => void }) {
  const [f, setF] = useState<Row>({ driver_id: "", text: "", media: "" });
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  if (!show) return <button className="btn small" onClick={() => { setErr(""); setShow(true); }}>+ Aggiungi difesa</button>;
  async function save() {
    if (!f.text.trim()) return setErr("Scrivi la versione del pilota.");
    const { error } = await supabase.from("report_defenses").insert({
      report_id: reportId, driver_id: f.driver_id || null, text: f.text,
      media_urls: String(f.media).split(/\s+/).filter((x) => x.startsWith("http")),
    });
    if (error) return setErr(error.message);
    setShow(false); setF({ driver_id: "", text: "", media: "" }); onSaved();
  }
  return (
    <Modal kicker="Nuova" title="Difesa" onClose={() => setShow(false)}
      footer={<><button className="btn" onClick={() => setShow(false)}>Annulla</button><button className="btn primary" onClick={() => void save()}>Salva difesa</button></>}>
    <div className="form-grid">
      <label>Pilota<select value={f.driver_id} onChange={(e) => setF({ ...f, driver_id: e.target.value })}><option value="">—</option>{drivers.map((d) => <option key={d.id} value={d.id}>{d.nickname}</option>)}</select></label>
      <label>Link clip/immagini (uno per riga)<textarea rows={2} value={f.media} onChange={(e) => setF({ ...f, media: e.target.value })} /></label>
      <label className="wide">Versione dei fatti<textarea rows={3} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></label>
      {err && <p className="alert wide">{err}</p>}
    </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Importazione delle risposte del modulo (file CSV esportato)
// ---------------------------------------------------------------------------
type Field = "type" | "id" | "round" | "reporter" | "involved" | "lap" | "corner" | "description" | "media" | "date";
const FIELDS: { key: Field; label: string; guess: RegExp }[] = [
  { key: "type", label: "Tipo (segnalazione o risposta)", guess: /tipo|risposta|type/i },
  { key: "id", label: "Codice ID segnalazione", guess: /\bid\b|codice/i },
  { key: "round", label: "Round", guess: /round|gara|gp/i },
  // le segnalazioni sono anonime: questa colonna serve solo per le risposte (chi scrive la difesa)
  { key: "reporter", label: "Autore della difesa (solo per le risposte)", guess: /nome|nickname|pilota che|tuo/i },
  { key: "involved", label: "Piloti segnalati", guess: /coinvolt|piloti|segnalat[oi]\b/i },
  { key: "lap", label: "Giro", guess: /giro|lap/i },
  { key: "corner", label: "Curva", guess: /curva|corner|turn/i },
  { key: "description", label: "Descrizione / versione dei fatti", guess: /descri|versione|fatti|accaduto/i },
  { key: "media", label: "Clip / immagini", guess: /clip|video|link|immagin|file|media/i },
  { key: "date", label: "Data e ora invio", guess: /informazioni cronologiche|timestamp|data|ora/i },
];

function ImportPanel({ events, driverCands, reports, onDone, onClose }: { events: Row[]; driverCands: Candidate<string>[]; reports: Row[]; onDone: (text: string) => void; onClose: () => void }) {
  const [rows, setRows] = useState<string[][]>([]);
  const [map, setMap] = useState<Partial<Record<Field, number>>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const header = rows[0] ?? [];

  async function onFile(file: File) {
    setErr("");
    const r = parseCsv(await file.text());
    if (r.length < 2) return setErr("Il file non contiene risposte.");
    setRows(r);
    const m: Partial<Record<Field, number>> = {};
    const used = new Set<number>();
    for (const f of FIELDS) {
      const i = r[0].findIndex((h, k) => !used.has(k) && f.guess.test(h));
      if (i >= 0) { m[f.key] = i; used.add(i); }
    }
    setMap(m);
  }

  const get = (row: string[], f: Field) => (map[f] === undefined ? "" : (row[map[f]!] ?? "").trim());
  const findDriver = (name: string) => {
    if (!name) return null;
    const m = bestMatch(name, driverCands);
    return m.score >= 0.75 && m.score - m.second >= 0.08 ? m.value : null;
  };
  const parseDate = (t: string) => {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ ,T]*(\d{1,2})?:?(\d{2})?:?(\d{2})?/.exec(t);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)).toISOString();
    const d = new Date(t);
    return isNaN(d.getTime()) ? null : d.toISOString();
  };

  async function run() {
    setBusy(true); setErr("");
    const data = rows.slice(1);
    const newReports: Row[] = [], newDefenses: Row[] = [], skipped: string[] = [];
    const codes = new Map(reports.map((r) => [String(r.code).toLowerCase(), r.id]));
    data.forEach((row, i) => {
      const type = get(row, "type").toLowerCase();
      const id = get(row, "id");
      const media = get(row, "media").split(/[\s,;]+/).filter((x) => x.startsWith("http"));
      const date = parseDate(get(row, "date"));
      const isDefense = /rispost|difes/.test(type) || (!!id && codes.has(id.toLowerCase()) && !get(row, "round"));
      if (isDefense) {
        const rep = codes.get(id.toLowerCase());
        if (!rep) { skipped.push(`riga ${i + 2}: risposta con codice "${id}" non trovato`); return; }
        newDefenses.push({ report_id: rep, driver_id: findDriver(get(row, "reporter")), author_name: get(row, "reporter") || null,
          text: get(row, "description") || null, media_urls: media, source: "import", import_key: rowKey(row),
          ...(date ? { submitted_at: date } : {}) });
        return;
      }
      const rnd = parseInt(get(row, "round").replace(/\D/g, ""), 10);
      const ev = events.find((e) => e.round_number === rnd);
      if (!ev) { skipped.push(`riga ${i + 2}: round "${get(row, "round")}" non trovato in questa categoria`); return; }
      const names = get(row, "involved");
      const involved = names.split(/[,;/\n]+| e /).map((x) => findDriver(x.trim())).filter(Boolean) as string[];
      // anonima: chi segnala non viene registrato
      newReports.push({ event_id: ev.id, code: id || null, reporter_name: null,
        reporter_driver_id: null, involved_names: names || null, involved_driver_ids: [...new Set(involved)],
        lap: get(row, "lap") || null, corner: get(row, "corner") || null, description: get(row, "description") || null,
        media_urls: media, source: "import", import_key: rowKey(row), ...(date ? { submitted_at: date } : {}) });
    });
    let addedR = 0, addedD = 0;
    if (newReports.length) {
      const { data: ins, error } = await supabase.from("incident_reports").upsert(newReports, { onConflict: "import_key", ignoreDuplicates: true }).select("id");
      if (error) { setBusy(false); return setErr(error.message); }
      addedR = ins?.length ?? 0;
    }
    if (newDefenses.length) {
      const { data: ins, error } = await supabase.from("report_defenses").upsert(newDefenses, { onConflict: "import_key", ignoreDuplicates: true }).select("id");
      if (error) { setBusy(false); return setErr(error.message); }
      addedD = ins?.length ?? 0;
    }
    setBusy(false);
    onDone(`Importate ${addedR} segnalazioni e ${addedD} difese (le righe già importate vengono saltate).${skipped.length ? " Saltate: " + skipped.join("; ") + "." : ""}`);
  }

  return (
    <Modal kicker="Importa" title="Risposte del modulo di segnalazione (CSV)" size="wide" busy={busy} onClose={onClose}
      footer={<>
        <button className="btn" disabled={busy} onClick={onClose}>Annulla</button>
        <button className="btn primary" disabled={busy || rows.length <= 1 || map.round === undefined} onClick={() => void run()}>{busy ? "Importazione…" : "Importa"}</button>
      </>}>
      <p className="small-note">Esporta le risposte del modulo in formato CSV (in Google Moduli: Risposte → foglio collegato → File → Scarica → CSV) e caricalo qui.
        Puoi reimportare lo stesso file più volte: le risposte già presenti vengono saltate.</p>
      <input type="file" accept=".csv,text/csv" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void onFile(f); }} />
      {rows.length > 1 && (
        <>
          <p className="small-note">{rows.length - 1} risposte trovate. Controlla a quale colonna corrisponde ogni dato:</p>
          <div className="form-grid">
            {FIELDS.map((f) => (
              <label key={f.key}>{f.label}
                <select value={map[f.key] ?? ""} onChange={(e) => setMap({ ...map, [f.key]: e.target.value === "" ? undefined : Number(e.target.value) })}>
                  <option value="">— non presente —</option>
                  {header.map((h, i) => <option key={i} value={i}>{h || `Colonna ${i + 1}`}</option>)}
                </select>
              </label>
            ))}
          </div>
          <p className="small-note">Le risposte senza round ma con un codice ID già presente vengono importate come difese.</p>
          {err && <p className="alert">{err}</p>}
        </>
      )}
      {err && rows.length <= 1 && <p className="alert">{err}</p>}
    </Modal>
  );
}
