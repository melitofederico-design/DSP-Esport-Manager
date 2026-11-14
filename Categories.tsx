import CrudPage from "../components/CrudPage";
import { useGame } from "../lib/game";
import { CATEGORY_LOGOS, LOGO_OPTIONS } from "../lib/logos";
import { nameOf, useRows } from "../lib/options";

export default function Categories() {
  const { game } = useGame();
  const gid = game?.id;
  const champs = useRows("championships", "name", (q) => q.eq("game_id", gid), gid, !!gid);
  const champIds = champs.rows.map((c) => c.id as string);

  return (
    <>
      <h2>Categorie{game ? ` – ${game.name}` : ""}</h2>
      {gid && champs.rows.length === 0 && <p className="muted">Per questo gioco non c'è ancora un campionato: crealo in “Campionati e stagioni”.</p>}
      <CrudPage
        title="Categorie" table="categories" module="categories" orderBy="sort_order" newLabel="Nuova categoria"
        ready={champIds.length > 0} reloadKey={champIds.join(",")} scope={(q) => q.in("championship_id", champIds)}
        defaults={{ championship_id: champIds[0], active: true, sort_order: 0 }}
        fields={[
          { key: "championship_id", label: "Campionato", type: "select", options: champs.rows.map((c) => ({ value: c.id, label: c.name })), required: true },
          { key: "code", label: "Sigla (es. F1, F2, F3)", required: true },
          { key: "name", label: "Nome", required: true },
          { key: "logo_key", label: "Logo", type: "select", options: LOGO_OPTIONS, emptyLabel: "— nessun logo —" },
          { key: "sort_order", label: "Ordine", type: "number" },
          { key: "active", label: "Attiva", type: "checkbox" },
        ]}
        columns={[
          { key: "logo_key", label: "", render: (r) => (CATEGORY_LOGOS[r.logo_key] ? <img className="cat-logo" src={CATEGORY_LOGOS[r.logo_key]} alt="" /> : "—") },
          { key: "code", label: "Sigla" },
          { key: "name", label: "Nome" },
          { key: "championship_id", label: "Campionato", render: (r) => nameOf(champs.rows, r.championship_id) },
          { key: "active", label: "Attiva", render: (r) => (r.active ? "Sì" : "No") },
        ]}
      />
    </>
  );
}
