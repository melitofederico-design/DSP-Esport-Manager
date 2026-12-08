import { useState } from "react";
import CrudPage from "../components/CrudPage";
import { useAuth } from "../lib/auth";
import { useGame } from "../lib/game";
import { STATUS, itDate, labelOf, nameOf, useRows } from "../lib/options";

export default function Championships() {
  const { profile } = useAuth();
  const { game, reloadGames } = useGame();
  const [tick, setTick] = useState(0);
  const gid = game?.id;
  const champs = useRows("championships", "name", (q) => q.eq("game_id", gid), `${gid}:${tick}`, !!gid);
  const champIds = champs.rows.map((c) => c.id as string);
  const champOptions = champs.rows.map((c) => ({ value: c.id as string, label: c.name as string }));

  return (
    <>
      <h2>Campionati e stagioni{game ? ` – ${game.name}` : ""}</h2>
      <CrudPage
        title="Campionati" table="championships" module="championships" orderBy="name" newLabel="Nuovo campionato"
        ready={!!gid} reloadKey={gid} scope={(q) => q.eq("game_id", gid)} defaults={{ game_id: gid, status: "active", race_length_pct: 50 }}
        onChanged={() => setTick((t) => t + 1)}
        fields={[
          { key: "name", label: "Nome", required: true },
          { key: "status", label: "Stato", type: "select", options: STATUS, required: true },
          { key: "race_length_pct", label: "Lunghezza delle gare (%)", type: "number", required: true, help: "Percentuale della gara vera prevista dal regolamento (DSP: 50). Serve a calcolare i giri di ogni gara." },
          { key: "description", label: "Descrizione", type: "textarea" },
        ]}
        columns={[
          { key: "name", label: "Nome" },
          { key: "status", label: "Stato", render: (r) => labelOf(STATUS, r.status) },
          { key: "race_length_pct", label: "Lunghezza gare", render: (r) => (r.race_length_pct ? `${r.race_length_pct}%` : "—") },
          { key: "description", label: "Descrizione" },
        ]}
      />
      <CrudPage
        title="Stagioni" table="seasons" module="championships" orderBy="created_at" newLabel="Nuova stagione"
        ready={champIds.length > 0} reloadKey={`${champIds.join(",")}:${tick}`} scope={(q) => q.in("championship_id", champIds)}
        defaults={{ championship_id: champIds[0], status: "active" }}
        fields={[
          { key: "championship_id", label: "Campionato", type: "select", options: champOptions, required: true },
          { key: "name", label: "Nome", required: true },
          { key: "status", label: "Stato", type: "select", options: STATUS, required: true },
          { key: "starts_on", label: "Inizio", type: "date" },
          { key: "ends_on", label: "Fine", type: "date" },
          { key: "race_start_time", label: "Orario partenza gara (ora italiana)", type: "time" },
          { key: "notes", label: "Note", type: "textarea" },
        ]}
        columns={[
          { key: "championship_id", label: "Campionato", render: (r) => nameOf(champs.rows, r.championship_id) },
          { key: "name", label: "Stagione" },
          { key: "status", label: "Stato", render: (r) => labelOf(STATUS, r.status) },
          { key: "race_length_pct", label: "Lunghezza gare", render: (r) => (r.race_length_pct ? `${r.race_length_pct}%` : "—") },
          { key: "starts_on", label: "Inizio", render: (r) => itDate(r.starts_on) },
          { key: "ends_on", label: "Fine", render: (r) => itDate(r.ends_on) },
          { key: "race_start_time", label: "Partenza", render: (r) => (r.race_start_time ? String(r.race_start_time).slice(0, 5) : "—") },
        ]}
      />
      {profile?.role === "admin" && (
        <CrudPage
          title="Giochi (solo amministratori)" table="games" module="championships" orderBy="sort_order" newLabel="Nuovo gioco"
          onChanged={() => void reloadGames()}
          fields={[
            { key: "name", label: "Nome", required: true },
            { key: "code", label: "Sigla interna (senza spazi)", required: true },
            { key: "sort_order", label: "Ordine", type: "number" },
            { key: "active", label: "Attivo", type: "checkbox" },
          ]}
          defaults={{ active: true, sort_order: 0 }}
          columns={[
            { key: "name", label: "Nome" },
            { key: "code", label: "Sigla" },
            { key: "active", label: "Attivo", render: (r) => (r.active ? "Sì" : "No") },
          ]}
        />
      )}
    </>
  );
}
