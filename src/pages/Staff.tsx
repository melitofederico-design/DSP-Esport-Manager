import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import CrudPage, { Row } from "../components/CrudPage";
import { useRows } from "../lib/options";

// Staff e iscrizioni (Amministrazione, solo amministratori; richiesta DSP del 19/12/2026, migrazione 0079).
// - Staff: chi aiuta DSP e con quale ruolo. Si riempie anche da solo dal modulo d'iscrizione.
// - Iscrizioni: le risposte del modulo Google della stagione, ciascuna con l'esito del confronto con l'anagrafica
//   (pilota aggiornato, pilota nuovo, da verificare). Il controllo gira da solo ogni 15 minuti.
const BASE_ROLES = ["Amministratore", "Moderatore", "Giudice di gara", "Commissione FIA", "Team Valutazioni", "Academy",
  "Commento (regia)", "Regia", "Addetto inviti", "Grafica", "Social", "Streamer"];
const KIND: Record<string, string> = { official: "Pilota ufficiale", wild_card: "Wild card", staff: "Staff", other: "Altro" };

export default function Staff() {
  const [tab, setTab] = useState<"staff" | "signups">("staff");
  const drivers = useRows("drivers", "nickname");
  const driver = (id: unknown) => drivers.rows.find((d) => d.id === id);
  const [staffRoles, setStaffRoles] = useState<string[]>([]);
  const [signups, setSignups] = useState<Row[]>([]);
  const [settings, setSettings] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    const [st, sg, sr] = await Promise.all([
      supabase.from("signup_settings").select("enabled, last_run_at, last_result").eq("id", 1).maybeSingle(),
      supabase.from("season_signups").select("*").order("created_at", { ascending: false }),
      supabase.from("staff_members").select("roles"),
    ]);
    setSettings((st.data as Row) ?? null);
    setSignups((sg.data as Row[]) ?? []);
    setStaffRoles([...new Set(((sr.data as Row[]) ?? []).flatMap((r) => (r.roles as string[]) ?? []))]);
  }, []);
  useEffect(() => { void load(); }, [load, tick]);

  async function importNow() {
    setBusy(true); setMsg(null);
    const { data, error } = await supabase.functions.invoke("iscrizioni-sync", { body: {} });
    setBusy(false);
    if (error || data?.error) setMsg({ ok: false, text: `Importazione non riuscita: ${data?.error ?? error?.message}` });
    else setMsg({ ok: true, text: `Importate: ${data.nuovi} piloti nuovi, ${data.aggiornati} aggiornati, ${data.da_verificare} da verificare, ${data.staff} nello staff, ${data.gia_importate} già importate.` });
    setTick((t) => t + 1);
  }

  const roleOptions = [...new Set([...BASE_ROLES, ...staffRoles])].map((r) => ({ value: r, label: r }));
  const when = (v: unknown) => (v ? new Date(String(v)).toLocaleString("it-IT", { timeZone: "Europe/Rome", dateStyle: "short", timeStyle: "short" }) : "—");

  return (
    <div>
      <h2>Staff e iscrizioni</h2>
      <div className="tabs">
        <button className={tab === "staff" ? "active" : ""} onClick={() => setTab("staff")}>Staff</button>
        <button className={tab === "signups" ? "active" : ""} onClick={() => setTab("signups")}>Iscrizioni dal modulo</button>
      </div>

      {tab === "staff" && (
        <>
          <p className="small-note">Chi aiuta DSP e con quale ruolo. Chi si iscrive come staff (o indica un ruolo) nel modulo della stagione viene aggiunto da solo. Email e telefoni li vedono solo gli amministratori.</p>
          <CrudPage
            title="Staff" table="staff_members" module="drivers" orderBy="full_name" newLabel="Nuovo membro dello staff" reloadKey={tick}
            defaults={{ active: true, roles: [] }} onChanged={() => setTick((t) => t + 1)}
            searchText={(r) => `${((r.roles as string[]) ?? []).join(" ")} ${driver(r.driver_id)?.nickname ?? ""}`}
            fields={[
              { key: "full_name", label: "Nome e cognome", required: true },
              { key: "roles", label: "Ruoli", type: "multi", options: roleOptions },
              { key: "driver_id", label: "È anche il pilota", type: "select", options: drivers.rows.map((d) => ({ value: d.id, label: String(d.nickname) })) },
              { key: "discord", label: "Discord (ID o nome utente)" },
              { key: "ea_id", label: "ID EA" },
              { key: "email", label: "Email" },
              { key: "phone", label: "Telefono" },
              { key: "active", label: "Attivo", type: "checkbox" },
              { key: "notes", label: "Note", type: "textarea" },
            ]}
            columns={[
              { key: "full_name", label: "Nome e cognome" },
              { key: "roles", label: "Ruoli", render: (r) => ((r.roles as string[]) ?? []).length
                ? <span className="game-chips">{(r.roles as string[]).map((x) => <span key={x} className="game-chip">{x}</span>)}</span> : <span className="badge off">da assegnare</span> },
              { key: "driver_id", label: "Pilota", render: (r) => String(driver(r.driver_id)?.nickname ?? "—") },
              { key: "discord", label: "Discord" },
              { key: "active", label: "Attivo", render: (r) => (r.active ? "Sì" : "No") },
            ]}
          />
        </>
      )}

      {tab === "signups" && (
        <>
          <p className="small-note">
            Le risposte del modulo d'iscrizione della stagione, controllate da sole ogni 15 minuti. Per ogni risposta l'app cerca il pilota per email,
            telefono, Discord, ID EA e nome e cognome: se lo trova aggiorna la sua scheda, se non trova nessuno lo aggiunge all'anagrafica,
            se trova più piloti possibili non cambia niente e la segna "da verificare".
          </p>
          <p className="small-note">Ultimo controllo: {when(settings?.last_run_at)}{settings?.last_result ? ` · ${String(settings.last_result)}` : ""}{settings && !settings.enabled ? " · controllo automatico spento" : ""}</p>
          <div className="toolbar"><button className="btn primary" disabled={busy} onClick={() => void importNow()}>{busy ? "Importazione…" : "Importa adesso"}</button></div>
          {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Inviata</th><th>Tipo</th><th>Nome</th><th>ID EA</th><th>Pilota</th><th>Esito</th></tr></thead>
              <tbody>
                {signups.map((s) => (
                  <tr key={String(s.id)} className={String(s.outcome).startsWith("da verificare") ? "row-warn" : undefined}>
                    <td>{String(s.submitted)}</td>
                    <td>{KIND[String(s.kind)] ?? String(s.kind)}</td>
                    <td>{[s.first_name, s.last_name].filter(Boolean).join(" ") || "—"}</td>
                    <td>{String(s.ea_id ?? "—")}</td>
                    <td>{String(driver(s.driver_id)?.nickname ?? "—")}</td>
                    <td>{String(s.outcome)}</td>
                  </tr>
                ))}
                {!signups.length && <tr><td colSpan={6}>Nessuna iscrizione importata.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
