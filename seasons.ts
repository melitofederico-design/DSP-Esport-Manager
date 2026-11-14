import { useEffect, useMemo, useState } from "react";
import { useGame } from "./game";
import { useRows } from "./options";

// Campionati e stagioni del gioco selezionato + stagione su cui si sta lavorando.
export function useSeasons(tick: unknown = 0) {
  const { game } = useGame();
  const gid = game?.id;
  const champs = useRows("championships", "name", (q) => q.eq("game_id", gid), `${gid}:${tick}`, !!gid);
  const champIds = champs.rows.map((c) => c.id as string);
  const key = champIds.join(",");
  const seasons = useRows("seasons", "created_at", (q) => q.in("championship_id", champIds), `${key}:${tick}`, champIds.length > 0);
  const [seasonId, setSeasonId] = useState("");

  const options = useMemo(
    () => seasons.rows.map((s) => ({
      value: s.id as string,
      label: `${champs.rows.find((c) => c.id === s.championship_id)?.name ?? "?"} – ${s.name}`,
    })),
    [seasons.rows, champs.rows]
  );
  useEffect(() => {
    if (!seasons.rows.some((s) => s.id === seasonId)) {
      setSeasonId((seasons.rows.find((s) => s.status === "active") ?? seasons.rows[0])?.id ?? "");
    }
  }, [seasons.rows, seasonId]);

  const season = seasons.rows.find((s) => s.id === seasonId) ?? null;
  return { champs: champs.rows, champIds, seasons: seasons.rows, options, seasonId, setSeasonId, season };
}
