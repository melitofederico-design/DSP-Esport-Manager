import { useState } from "react";
import CalendarFeed from "../../components/CalendarFeed";
import { dayDate, EventStatus, isPast, nextEventId, whenText } from "../../components/EventBits";
import { openLink } from "../../lib/twitch";
import { useCall, type J } from "../api";
import { type Ctx, useSeasonCategory } from "../shared";

// ------------------------------------------------------------------ Calendario
export function CalendarPage(ctx: Ctx) {
  const sc = useSeasonCategory(ctx);
  const cal = useCall<J[]>("pilota_calendar", sc.season ? { p_season: sc.season } : null);
  const [all, setAll] = useState(false);
  const code = sc.cats.find((c) => c.id === sc.category)?.code;
  const rows = (cal.data ?? []).filter((e: J) => all || !e.category_id || e.category_id === sc.category);
  const nextId = nextEventId(rows);
  const next = rows.find((e: J) => e.id === nextId);
  return (
    <>
      <h2>Calendario</h2>
      {sc.picker}
      <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Tutte le categorie</label>
      {next && (
        <div className="card next-event">
          <span className="next-event-kicker">Prossimo evento · {whenText(next.starts_on)}</span>
          <strong className="next-event-title">{next.round ? `R${next.round} · ` : ""}{next.title}{next.has_sprint ? " + Sprint" : ""}</strong>
          <span className="muted">{dayDate(next.starts_on, next.ends_on)}{next.start_time ? ` · ${String(next.start_time).slice(0, 5)}` : ""}{next.circuit ? ` · ${next.circuit}` : ""}</span>
          {next.stream_url && <button className="btn small" onClick={() => void openLink(next.stream_url)}>● Diretta</button>}
        </div>
      )}
      <CalendarFeed scopes={[...sc.cats.map((c) => ({ code: String(c.code).toLowerCase(), label: `Solo ${c.code}` })), { code: "tutto", label: "Tutto DSP (F1, F2 e Le Mans Ultimate)" }]} />
      {/* elenco compatto: data a sinistra, evento al centro, stato a destra (leggibile anche su telefono) */}
      <ol className="event-list card">
        {rows.map((e: J) => {
          const d = new Date(`${e.starts_on}T12:00:00`);
          return (
            <li key={e.id} className={`event-item${e.id === nextId ? " is-next" : isPast(e) || e.status === "cancelled" ? " is-past" : ""}`}>
              <span className="event-day" aria-hidden="true"><b>{d.getDate()}</b>{dayDate(e.starts_on).split(" ")[2]}</span>
              <span className="event-main">
                <strong>{e.round ? `R${e.round} · ` : ""}{e.title}</strong>
                <span className="event-meta">
                  {dayDate(e.starts_on, e.ends_on)}{e.start_time ? ` · ${String(e.start_time).slice(0, 5)}` : ""}{e.circuit ? ` · ${e.circuit}` : ""}{all ? ` · ${e.category_code ?? "Tutte"}` : ""}
                </span>
                <span className="event-tags">
                  {e.has_sprint && <span className="badge on">Sprint</span>}
                  {e.id === nextId && <span className="badge info">Prossimo</span>}
                  <EventStatus status={e.status} />
                </span>
              </span>
              {e.vod_url ? <button className="btn small" onClick={() => void openLink(e.vod_url)}>▶ Video</button>
                : e.stream_url && e.status === "scheduled" ? <button className="btn small" onClick={() => void openLink(e.stream_url)}>● Diretta</button> : null}
            </li>
          );
        })}
        {rows.length === 0 && <li className="event-item muted">Nessun evento in questa stagione.</li>}
      </ol>
      {code && <p className="small-note">Orari in ora italiana.</p>}
    </>
  );
}
