import CrudPage from "../components/CrudPage";
import { useGame } from "../lib/game";

export default function Teams() {
  const { game } = useGame();
  const gid = game?.id;
  return (
    <>
      <h2>Team{game ? ` – ${game.name}` : ""}</h2>
      <CrudPage
        title="Team" table="teams" module="teams" orderBy="name" newLabel="Nuovo team"
        ready={!!gid} reloadKey={gid} scope={(q) => q.eq("game_id", gid)} defaults={{ game_id: gid, active: true }}
        fields={[
          { key: "name", label: "Nome completo", required: true },
          { key: "short_name", label: "Nome breve" },
          { key: "color", label: "Colore", help: "Formato #rrggbb, es. #ed1c24" },
          { key: "active", label: "Attivo", type: "checkbox" },
          { key: "notes", label: "Note", type: "textarea" },
        ]}
        columns={[
          { key: "color", label: "", render: (r) => <span className="swatch" style={{ background: r.color ?? "transparent" }} /> },
          { key: "name", label: "Nome" },
          { key: "short_name", label: "Breve" },
          { key: "active", label: "Attivo", render: (r) => (r.active ? "Sì" : "No") },
        ]}
      />
    </>
  );
}
