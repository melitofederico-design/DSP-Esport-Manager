import { useEffect, useState } from "react";
import { clearPrefill, openTarget, peekPrefill, takeTab, useOpenTab } from "../lib/deepLink";
import { supabase } from "../lib/supabase";
import CrudPage, { Row } from "../components/CrudPage";
import DriverTag from "../components/DriverTag";
import DriverRequests from "../components/DriverRequests";
import { useAuth } from "../lib/auth";
import { useGame } from "../lib/game";
import { labelOf, nameOf, useRows } from "../lib/options";
import { useSeasons } from "../lib/seasons";

const PLATFORMS = ["PC", "PlayStation", "Xbox"].map((p) => ({ value: p, label: p }));
const ENTRY_STATUS = [
  { value: "active", label: "Attivo" },
  { value: "vacant", label: "Sedile vacante" },
  { value: "withdrawn", label: "Ritirato" },
];

const ENTRY_ROLE = [
  { value: "official", label: "Pilota ufficiale" },
  { value: "wild_card", label: "Wild card" },
];

// registry = Anagrafica iscritti (tutti, sezione Generale); altrimenti i piloti del gioco scelto
export default function Drivers({ registry = false }: { registry?: boolean }) {
  const { game, games } = useGame();
  const gid = game?.id;
  const code = game?.code ?? "";
  const isLmu = code === "lmu";
  const showAll = registry;
  const gameName = (c: string) => games.find((g) => g.code === c)?.name ?? c;
  const { profile, can } = useAuth();
  const isAdmin = profile?.role === "admin";
  const canManage = can("drivers", "update");
  // Arrivo da "Nuovi piloti su Discord" (Race Control): scheda del nuovo pilota già compilata; salvata, si collega
  // alla richiesta Discord e si torna alle indisponibilità (scelta DSP del 11/12/2026)
  const [fromDiscord] = useState(() => (registry ? peekPrefill("registry") : null));
  const [newDriver, setNewDriver] = useState<Row | null>(null);
  useEffect(() => {
    if (!fromDiscord) return;
    clearPrefill();
    const { link_request: _r, ...values } = fromDiscord;
    setNewDriver(values as Row);
  }, [fromDiscord]);
  const [linkMsg, setLinkMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function linkCreated(id: string) {
    const req = fromDiscord?.link_request as string | undefined;
    if (!req) return;
    const { data, error } = await supabase.rpc("discord_link_decide", { p_request: req, p_driver: id, p_approve: true });
    if (error) return setLinkMsg({ ok: false, text: `Pilota creato, ma il collegamento a Discord non è riuscito: ${error.message}. Confermalo da Race Control → Indisponibilità e assenze.` });
    setLinkMsg({ ok: true, text: String(data ?? "Collegato.") });
    openTarget({ page: "race_control", tab: "absences" });
  }
  const [tab, setTab] = useState<"entries" | "drivers" | "contacts" | "requests">(() =>
    (registry && takeTab("registry") === "requests" ? "requests" : registry || isLmu ? "drivers" : "entries"));
  // notifica "nuova richiesta di registrazione": apre le richieste di accesso in Anagrafica iscritti
  useOpenTab(registry ? "registry" : "drivers", (t) => { if (registry && t === "requests") setTab("requests"); });
  // Le Mans Ultimate non ha stagioni (niente iscrizioni); l'anagrafica generale non ha iscrizioni
  useEffect(() => { if ((isLmu || registry) && tab === "entries") setTab("drivers"); }, [isLmu, registry, tab]);
  const [tick, setTick] = useState(0);
  const [categoryId, setCategoryId] = useState("");
  const s = useSeasons();
  const drivers = useRows("drivers", "nickname", undefined, tick);
  const teams = useRows("teams", "name", (q) => q.eq("game_id", gid), gid, !!gid);
  const champId = s.season?.championship_id as string | undefined;
  const cats = useRows("categories", "sort_order", (q) => q.eq("championship_id", champId), champId, !!champId);
  const cat = cats.rows.some((c) => c.id === categoryId) ? categoryId : "";
  const team = (id: unknown) => teams.rows.find((t) => t.id === id);
  const driver = (id: unknown) => drivers.rows.find((d) => d.id === id);

  function setSeasonIdSafe(id: string) {
    s.setSeasonId(id);
    setCategoryId("");
  }
  function entryWarnings(rows: Row[]): string[] {
    const out: string[] = [];
    cats.rows.forEach((c) => {
      const mine = rows.filter((r) => r.category_id === c.id);
      const nums = new Map<number, number>();
      mine.forEach((r) => { if (r.race_number !== null && r.status !== "withdrawn") nums.set(r.race_number, (nums.get(r.race_number) ?? 0) + 1); });
      nums.forEach((n, num) => { if (n > 1) out.push(`${c.code}: il numero ${num} è usato da ${n} piloti.`); });
      const perTeam = new Map<string, number>();
      mine.forEach((r) => { if (r.team_id && r.driver_id && r.status === "active") perTeam.set(r.team_id, (perTeam.get(r.team_id) ?? 0) + 1); });
      perTeam.forEach((n, id) => { if (n > 2) out.push(`${c.code}: ${team(id)?.short_name ?? team(id)?.name ?? "team"} ha ${n} piloti attivi.`); });
    });
    const noTeam = rows.filter((r) => r.driver_id && r.status === "active" && r.role !== "wild_card" && !r.team_id).length;
    if (noTeam) out.push(`${noTeam} piloti ufficiali attivi senza team.`);
    const wcTeam = rows.filter((r) => r.driver_id && r.status === "active" && r.role === "wild_card" && r.team_id).length;
    if (wcTeam) out.push(`${wcTeam} wild card con un team assegnato: se hanno ottenuto il sedile, cambia il titolo in "Pilota ufficiale".`);
    return out;
  }
  function driverWarnings(rows: Row[]): string[] {
    const out: string[] = [];
    const pending = rows.filter((r) => String(r.notes ?? "").includes("PROBABILE")).length;
    if (pending) out.push(`${pending} piloti con abbinamento al modulo iscrizioni da confermare: scrivi PROBABILE nella ricerca per vederli. Correggi il nome se serve e cancella la nota.`);
    const odd = rows.filter((r) => r.licence_points !== null && (r.licence_points < 0 || r.licence_points > 8)).length;
    if (odd) out.push(`${odd} piloti con punti patente fuori dall'intervallo 0–8.`);
    const noGame = rows.filter((r) => !(r.games ?? []).length).length;
    if (noGame) out.push(`${noGame} piloti senza gioco: non compaiono né in F1 né in Le Mans Ultimate finché non scegli il gioco nella scheda.`);
    return out;
  }

  return (
    <>
      <h2>{registry ? "Anagrafica iscritti DSP" : `Piloti${game ? ` – ${game.name}` : ""}`}</h2>
      <div className="tabs">
        {!isLmu && !registry && <button className={tab === "entries" ? "active" : ""} onClick={() => setTab("entries")}>Iscrizioni alla stagione</button>}
        <button className={tab === "drivers" ? "active" : ""} onClick={() => setTab("drivers")}>{registry ? "Tutti gli iscritti" : `Piloti ${game?.name ?? ""}`}</button>
        {registry && isAdmin && <button className={tab === "contacts" ? "active" : ""} onClick={() => setTab("contacts")}>Contatti (solo amministratori)</button>}
        {registry && canManage && <button className={tab === "requests" ? "active" : ""} onClick={() => setTab("requests")}>Richieste di accesso piloti</button>}
      </div>

      {tab === "entries" && (
        <>
          <div className="filters">
            <label>Stagione
              <select value={s.seasonId} onChange={(e) => setSeasonIdSafe(e.target.value)}>
                {s.options.length === 0 && <option value="">— nessuna stagione —</option>}
                {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          </div>
          <div className="pills" role="group" aria-label="Categoria">
            {cats.rows.map((c) => (
              <button key={c.id} className={cat === c.id ? "active" : ""} aria-pressed={cat === c.id} onClick={() => setCategoryId(c.id)}>{c.code}</button>
            ))}
            <button className={cat === "" ? "active" : ""} aria-pressed={cat === ""} onClick={() => setCategoryId("")}>Tutte</button>
          </div>
          <CrudPage
            title="Iscrizioni" table="entries" module="drivers" orderBy="race_number" newLabel="Nuova iscrizione"
            ready={!!s.seasonId} reloadKey={`${s.seasonId}:${cat}`}
            scope={(q) => (cat ? q.eq("season_id", s.seasonId).eq("category_id", cat) : q.eq("season_id", s.seasonId))}
            defaults={{ season_id: s.seasonId, category_id: cat || undefined, status: "active", role: "official" }}
            warnings={entryWarnings}
            fields={[
              { key: "category_id", label: "Categoria", type: "select", options: cats.rows.map((c) => ({ value: c.id, label: `${c.code} – ${c.name}` })), required: true },
              { key: "driver_id", label: "Pilota", type: "select", options: drivers.rows.map((d) => ({ value: d.id, label: d.nickname })), emptyLabel: "— sedile vacante —" },
              { key: "team_id", label: "Team", type: "select", options: teams.rows.map((t) => ({ value: t.id, label: t.name })), emptyLabel: "— nessun team —" },
              { key: "role", label: "Titolo", type: "select", options: ENTRY_ROLE, required: true, help: "Wild card = pilota ufficiale senza sedile (regolamento 5.4)" },
              { key: "race_number", label: "Numero di gara", type: "number" },
              { key: "status", label: "Stato", type: "select", options: ENTRY_STATUS, required: true },
              { key: "notes", label: "Note", type: "textarea" },
            ]}
            columns={[
              { key: "driver_id", label: "Pilota", render: (r) => (
                <DriverTag
                  name={r.driver_id ? nameOf(drivers.rows, r.driver_id, "nickname") : "sedile vacante"}
                  color={team(r.team_id)?.color} number={r.race_number} empty={!r.driver_id}
                />
              ) },
              { key: "category_id", label: "Cat.", render: (r) => nameOf(cats.rows, r.category_id, "code") },
              { key: "team_id", label: "Team", render: (r) => (r.team_id ? team(r.team_id)?.short_name ?? team(r.team_id)?.name ?? "?" : "—") },
              { key: "role", label: "Titolo", render: (r) => (r.driver_id ? <span className={`badge${r.role === "wild_card" ? " on" : ""}`}>{r.role === "wild_card" ? "Wild card" : "Pilota ufficiale"}</span> : "—") },
              { key: "pp", label: "Patente", render: (r) => {
                const pp = driver(r.driver_id)?.licence_points;
                return pp === null || pp === undefined ? "—" : <span className={`pp${pp <= 3 ? " low" : ""}`}>{pp} {pp === 1 ? "punto" : "punti"} su 8</span>;
              } },
              { key: "status", label: "Stato", render: (r) => labelOf(ENTRY_STATUS, r.status) },
            ]}
          />
        </>
      )}

      {tab === "drivers" && (
        <>
        {fromDiscord && <p className="small-note">Nuovo pilota dalla richiesta Discord di <strong>{String(fromDiscord.nickname ?? "")}</strong>: controlla i campi e salva. Il pilota viene collegato a Discord e la sua scelta registrata con l'ora del primo clic.</p>}
        {linkMsg && <p className={linkMsg.ok ? "ok" : "alert"}>{linkMsg.text}</p>}
        <p className="small-note">{registry
          ? "Tutti gli iscritti DSP, di qualunque gioco: ogni persona è una sola scheda. Nella scheda scegli a quali giochi partecipa."
          : `Solo chi gioca a ${game?.name ?? "questo gioco"}. Per aggiungere qui un iscritto già presente, spunta il gioco nella sua scheda (anche da Anagrafica iscritti).`}</p>
        <CrudPage
          title={registry ? "Iscritti" : `Piloti ${game?.name ?? ""}`} table="drivers" module="drivers" orderBy="nickname" newLabel="Nuovo pilota"
          scope={(q) => (showAll || !code ? q : q.contains("games", [code]))} reloadKey={`${code}|${showAll}|${tick}`}
          defaults={{ active: true, licence_points: isLmu || registry ? null : 5, games: !registry && code ? [code] : [] }} warnings={driverWarnings} onChanged={() => setTick((t) => t + 1)}
          openNew={newDriver} onCreated={fromDiscord ? (id) => void linkCreated(id) : undefined}
          fields={[
            { key: "nickname", label: "Nickname", required: true },
            { key: "games", label: "Giochi", type: "multi", options: games.map((g) => ({ value: g.code, label: g.name })), help: "Si aggiungono anche da soli: iscrizione a una stagione F1, presenza o equipaggio Le Mans Ultimate." },
            { key: "full_name", label: "Nome e cognome" },
            { key: "platform", label: "Piattaforma", type: "select", options: PLATFORMS },
            { key: "licence_points", label: "Punti patente (PP)", type: "number", help: "Cambiarlo qui crea una rettifica nella pagina Patenti a punti" },
            { key: "discord_username", label: "Utente Discord" },
            { key: "discord_user_id", label: "ID utente Discord", help: "Il numero lungo (17-20 cifre): su Discord, Impostazioni → Avanzate → Modalità sviluppatore, poi tasto destro sul pilota → Copia ID utente. Serve per i messaggi privati di Race Control." },
            { key: "registration_ref", label: "N. registrazione modulo" },
            { key: "registered_nickname", label: "Nickname scritto nel modulo" },
            { key: "active", label: "Attivo", type: "checkbox" },
            { key: "notes", label: "Note", type: "textarea" },
          ]}
          columns={[
            { key: "nickname", label: "Nickname" },
            { key: "full_name", label: "Nome e cognome" },
            { key: "games", label: "Giochi", render: (r) => (r.games ?? []).length
              ? <span className="game-chips">{(r.games as string[]).map((c) => <span key={c} className={`game-chip g-${c}`}>{gameName(c)}</span>)}</span> : <span className="badge off">nessuno</span> },
            { key: "platform", label: "Piattaforma" },
            ...(isLmu || registry ? [] : [{ key: "licence_points", label: "PP" }]),
            { key: "active", label: "Attivo", render: (r) => (r.active ? "Sì" : "No") },
            { key: "notes", label: "Note", render: (r) => (r.notes ? <span className="clip" title={r.notes}>{r.notes}</span> : "—") },
          ]}
        />
        </>
      )}

      {tab === "requests" && registry && canManage && (
        <DriverRequests drivers={drivers.rows} onDecided={() => setTick((t) => t + 1)} />
      )}

      {tab === "contacts" && registry && isAdmin && (
        <>
          <p className="small-note">
            Email e telefoni sono visibili e modificabili solo dagli amministratori: i collaboratori non li vedono, qualunque permesso abbiano.
            Nel registro operazioni resta scritto chi li modifica, ma non i valori.
          </p>
          <CrudPage
            title="Contatti piloti" table="driver_contacts" module="drivers" orderBy="created_at" newLabel="Nuovo contatto" reloadKey={tick}
            searchText={(r) => `${driver(r.driver_id)?.nickname ?? ""} ${driver(r.driver_id)?.full_name ?? ""}`}
            sortRows={(a, b) => String(driver(a.driver_id)?.nickname ?? "").localeCompare(String(driver(b.driver_id)?.nickname ?? ""), "it", { sensitivity: "base" })}
            fields={[
              { key: "driver_id", label: "Pilota", type: "select", options: drivers.rows.map((d) => ({ value: d.id, label: d.nickname })), required: true },
              { key: "email", label: "Email" },
              { key: "phone", label: "Telefono" },
              { key: "notes", label: "Note", type: "textarea" },
            ]}
            columns={[
              { key: "driver_id", label: "Pilota", render: (r) => driver(r.driver_id)?.nickname ?? "?" },
              { key: "full_name", label: "Nome e cognome", render: (r) => driver(r.driver_id)?.full_name ?? "—" },
              { key: "email", label: "Email" },
              { key: "phone", label: "Telefono" },
            ]}
          />
        </>
      )}
    </>
  );
}
