import { useEffect, useState } from "react";
import { CareerView } from "../../components/Career";
import type { PageKey } from "../PilotaApp";
import type { Ctx } from "../shared";

// ------------------------------------------------------------------ La mia carriera
// Stessa scheda della pagina Statistiche → Carriera dello staff (un solo modulo). Il pilota parte dalla
// propria carriera e può aprire quella degli altri o confrontarsi; penalità e patente le vede solo per sé.
export function CareerPage(ctx: Ctx) {
  const mine: string = ctx.me?.driver?.id ?? "";
  const [id, setId] = useState(mine);
  useEffect(() => { if (!id && mine) setId(mine); }, [id, mine]);
  return (
    <>
      <h2>La mia carriera</h2>
      {mine && id !== mine && <p className="small-note"><button className="link" onClick={() => setId(mine)}>Torna alla mia carriera</button></p>}
      <CareerView driverId={id} onDriver={setId} discord={false} go={(p) => ctx.go((p === "hall_of_fame" ? "hall" : p) as PageKey)} />
    </>
  );
}
