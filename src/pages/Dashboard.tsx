import { useEffect, useState } from "react";
import type { Row } from "../components/CrudPage";
import TrackOutline from "../components/TrackOutline";
import { AbsencesCard, LmuOnlineCard, SeasonPanel, TodoCard } from "../components/DashboardExtras";
import TwitchStatus from "../components/TwitchStatus";
import { SystemHealthLine } from "./SystemHealth";
import { useAuth } from "../lib/auth";
import { useGame } from "../lib/game";
import { CATEGORY_LOGOS } from "../lib/logos";
import { itDate, useRows } from "../lib/options";
import { useSeasons } from "../lib/seasons";
import { MODULES } from "../lib/permissions";
import { supabase } from "../lib/supabase";
import { kindOf } from "../lib/announcementImage";

export default function Dashboard({ go }: { go: (page: string) => void }) {
  const { profile, can } = useAuth();
  const { game } = useGame();
  const isLmu = game?.code === "lmu";
  const [next, setNext] = useState<Row | null>(null);
  const [lmu, setLmu] = useState<Row[]>([]);
  useEffect(() => {
    if (!can("endurance", "view")) return;
    void (async () => {
      const from = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
      const { data: ev } = await supabase.from("lmu_events").select("*").eq("status", "scheduled").gte("week_start", from).order("week_start").limit(2);
      const rows = (ev ?? []) as Row[];
      if (!rows.length) return setLmu([]);
      const ids = rows.map((e) => e.id);
      const [{ data: at }, { data: cr }] = await Promise.all([
        supabase.from("lmu_attendance").select("event_id, status").in("event_id", ids),
        supabase.from("lmu_crews").select("event_id").in("event_id", ids),
      ]);
      setLmu(rows.map((e) => ({
        ...e,
        yes: ((at ?? []) as Row[]).filter((a) => a.event_id === e.id && a.status === "yes").length,
        maybe: ((at ?? []) as Row[]).filter((a) => a.event_id === e.id && a.status === "maybe").length,
        crews: ((cr ?? []) as Row[]).filter((c) => c.event_id === e.id).length,
      })));
    })();
  }, [can]);
  // numeri della stagione (solo quelli che l'utente può vedere)
  const [counts, setCounts] = useState<{ drivers?: number; open?: number; posted?: number }>({});
  useEffect(() => {
    void (async () => {
      const c: { drivers?: number; open?: number; posted?: number } = {};
      if (can("drivers", "view")) c.drivers = (await supabase.from("drivers").select("id", { count: "exact", head: true })).count ?? undefined;
      if (can("race_control", "view")) c.open = (await supabase.from("incident_reports").select("id", { count: "exact", head: true }).eq("status", "open")).count ?? undefined;
      if (can("announcements", "view")) c.posted = (await supabase.from("announcements").select("id", { count: "exact", head: true }).not("discord_posted_at", "is", null)).count ?? undefined;
      setCounts(c);
    })();
  }, [can]);
  // classifica piloti in miniatura (prima categoria della stagione) e attività recente
  const seasons = useSeasons();
  const champId = seasons.season?.championship_id as string | undefined;
  const gid = game?.id;
  const cats = useRows("categories", "sort_order", (q) => q.eq("championship_id", champId), champId, !!champId);
  const teams = useRows("teams", "name", (q) => q.eq("game_id", gid), gid, !!gid);
  const [activity, setActivity] = useState<Row[]>([]);
  useEffect(() => {
    if (!can("audit", "view")) return;
    void supabase.from("audit_log").select("id, at, operation, module, actor_email").order("at", { ascending: false }).limit(6).then(({ data }) => setActivity((data ?? []) as Row[]));
  }, [can]);
  const OPL: Record<string, string> = { INSERT: "Creato", UPDATE: "Modificato", DELETE: "Eliminato" };
  // ultimi comunicati
  const [news, setNews] = useState<Row[]>([]);
  useEffect(() => {
    if (!can("announcements", "view")) return;
    void supabase.from("announcements").select("id, number, kind, title, issued_on, discord_posted_at").order("number", { ascending: false }).limit(4).then(({ data }) => setNews((data ?? []) as Row[]));
  }, [can]);
  // conto alla rovescia verso la prossima gara
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const startsAt = next?.starts_on ? new Date(`${next.starts_on}T${String(next.start_time ?? "00:00").slice(0, 5)}:00`).getTime() : NaN;
  const left = Number.isFinite(startsAt) ? Math.max(0, startsAt - now) : NaN;
  const dd = Math.floor(left / 864e5), hh = Math.floor((left % 864e5) / 36e5), mm = Math.floor((left % 36e5) / 6e4);
  const heroLogo = next?.categoria ? CATEGORY_LOGOS[String(next.categoria).toLowerCase()] : undefined;

  useEffect(() => {
    if (!can("calendar", "view")) return;
    supabase.rpc("twitch_next_race").then(({ data }) => setNext(((data ?? []) as Row[])[0] ?? null));
  }, [can]);

  return (
    <>
      <header className="dash-head">
        <div>
          <span className="dash-date">{new Date(now).toLocaleDateString("it-IT", { timeZone: "Europe/Rome", weekday: "long", day: "numeric", month: "long" })}</span>
          <h2>Ciao{profile?.display_name ? `, ${profile.display_name}` : ""}</h2>
        </div>
      </header>
      {!isLmu && can("calendar", "view") && (
        <section className={`hero${next ? "" : " hero-empty"}`} aria-label="Prossima gara">
          {next ? (
            <>
              {heroLogo ? <img className="hero-logo" src={heroLogo} alt="" /> : <TrackOutline names={[next.circuito as string, next.gp as string]} size={96} />}
              <div className="hero-main">
                <span className="hero-kicker">Prossima gara · {next.categoria} · Round {next.round_number}</span>
                <h3>{next.gp}</h3>
                <span className="hero-sub">{next.circuito ? `${next.circuito} · ` : ""}{itDate(next.starts_on)}{next.start_time ? ` · partenza ${String(next.start_time).slice(0, 5)}` : ""}</span>
              </div>
              {Number.isFinite(left) && (
                <div className="countdown" aria-label="Tempo alla partenza">
                  <div><b>{dd}</b><span>GIORNI</span></div>
                  <div><b>{String(hh).padStart(2, "0")}</b><span>ORE</span></div>
                  <div><b>{String(mm).padStart(2, "0")}</b><span>MIN</span></div>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="hero-main"><span className="hero-kicker">Prossima gara</span><h3>Nessuna gara in programma</h3></div>
              <button className="btn" onClick={() => go("calendar")}>Apri il calendario</button>
            </>
          )}
        </section>
      )}
      {profile?.role === "admin" && <SystemHealthLine go={go} />}
      {(!isLmu || can("race_control", "view") || can("appeals", "view") || can("drivers", "update")) && (
        <div className="home-cols">
          <TodoCard can={can} go={go} />
          {!isLmu && <AbsencesCard next={next} can={can} />}
        </div>
      )}
      <div className="tiles">
        {counts.open !== undefined && (
          <button className="card tile interactive" onClick={() => go("race_control")}>
            <span className="tile-label">Segnalazioni aperte</span><strong>{counts.open}</strong><span className="tile-link">Race Control →</span>
          </button>
        )}
        {counts.drivers !== undefined && (
          <button className="card tile interactive" onClick={() => go("drivers")}>
            <span className="tile-label">Piloti iscritti</span><strong>{counts.drivers}</strong><span className="tile-link">Piloti →</span>
          </button>
        )}
        {counts.posted !== undefined && (
          <button className="card tile interactive" onClick={() => go("announcements")}>
            <span className="tile-label">Comunicati su Discord</span><strong>{counts.posted}</strong><span className="tile-link">Comunicati →</span>
          </button>
        )}
      </div>
      {!isLmu && seasons.seasonId && (
        <SeasonPanel seasonId={seasons.seasonId} cats={cats.rows} teams={teams.rows} can={can} go={go} />
      )}
      {(news.length > 0 || activity.length > 0) && (
        <div className="home-cols">
          {activity.length > 0 && (
            <div className="card">
              <h3>Attività recente</h3>
              {activity.map((a) => (
                <div key={a.id as string} className="news-row">
                  <strong>{OPL[a.operation as string] ?? String(a.operation)} · {MODULES.find((m) => m.key === a.module)?.label ?? String(a.module ?? "—")}</strong>
                  <span className="muted small">{new Date(a.at as string).toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {(a.actor_email as string) ?? "sistema"}</span>
                </div>
              ))}
            </div>
          )}
          {news.length > 0 && (
          <div className="card">
            <h3>Ultimi comunicati</h3>
            {news.map((n) => (
              <div key={n.id} className="news-row">
                <div className="news-meta"><span className="kind-chip" style={{ background: kindOf(n.kind).color }}>{kindOf(n.kind).label.toUpperCase()}</span>N. {n.number} · {itDate(n.issued_on)}{n.discord_posted_at ? " · su Discord" : ""}</div>
                <strong>{n.title}</strong>
              </div>
            ))}
          </div>
          )}
        </div>
      )}
      <div className="grid twitch-grid">
        <TwitchStatus compact />
        {isLmu && can("endurance", "view") && <LmuOnlineCard />}
        {isLmu && lmu.length === 0 && <div className="card"><h3>Special events</h3><p className="muted">Nessun evento in programma.</p></div>}
        {isLmu && lmu.map((e) => (
          <div key={e.id} className="card lmu-dash race-tile">
            <span className="muted small">Le Mans Ultimate · special event</span>
            <div className="race-tile-body">
              <div>
                <h3>{e.name}</h3>
                <p className="muted small">{e.race_day ? itDate(e.race_day) : `Settimana del ${itDate(e.week_start)}`}{(e.slots ?? []).length ? ` · ${(e.slots as string[]).slice(0, 3).join(", ")}${e.slots.length > 3 ? ` e altre ${e.slots.length - 3}` : ""}` : " · orari non ancora pubblicati"}</p>
                <p><strong>{e.yes}</strong> ci sono · <strong>{e.maybe}</strong> forse · <strong>{e.crews}</strong> equipaggi</p>
              </div>
              <TrackOutline names={[e.track as string, e.name as string]} />
            </div>
          </div>
        ))}
      </div>
      <div className="dash-note">
        <p className="muted small">
          Gli amministratori possono modificare a mano qualsiasi dato; ogni modifica resta nel registro operazioni.
          {isLmu ? "Presenze ed equipaggi si pubblicano su Discord dalla pagina Special events."
            : "Quando un risultato diventa ufficiale, risultato e classifiche partono da soli sui canali Discord impostati."}
        </p>
      </div>
    </>
  );
}
