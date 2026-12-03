import { useMemo } from "react";
import type { Row } from "./CrudPage";
import DriverTag from "./DriverTag";
import { posLabel, titleFight, type Round, type Scoring } from "../lib/titleFight";
import { fmtPts } from "../lib/points";

const pts = (n: number) => `${n} ${n === 1 ? "punto" : "punti"}`;

// Dashboard: lotta per il titolo con tutti gli scenari (chi è ancora in corsa, cosa serve al prossimo round).
// Solo matematica sui punti: le parità esatte le decidono i piazzamenti (prima le vittorie).
export default function TitleFightCard({ drivers, rounds, scoring, color, catCode }: {
  drivers: Row[]; rounds: Round[] | null; scoring: Scoring; color: (r: Row) => string | undefined; catCode: string;
}) {
  const f = useMemo(() => rounds ? titleFight(
    drivers.map((d) => ({ id: d.driver_id as string, name: d.nickname as string, points: Number(d.points ?? 0) })), rounds, scoring) : null,
  [drivers, rounds, scoring]);
  const row = (id: string) => drivers.find((d) => d.driver_id === id);
  const leaderRow = drivers[0];
  const zone = scoring.race.length;

  if (!f) {
    // senza calendario si mostra solo il distacco tra i primi due
    const gap = Number(drivers[0].points ?? 0) - Number(drivers[1].points ?? 0);
    return (
      <div className="card title-fight">
        <h3>Lotta per il titolo · {catCode}</h3>
        <p style={{ margin: 0 }}><strong>{drivers[0].nickname as string}</strong> <span className="muted">su</span> <strong>{drivers[1].nickname as string}</strong>: {pts(gap)} di vantaggio.</p>
      </div>
    );
  }

  const n = f.next;
  return (
    <div className="card title-fight">
      <h3>Lotta per il titolo · {catCode}</h3>
      <div className="tf-leader">
        <span className="muted small">In testa</span>
        <DriverTag name={f.leader.name} color={color(leaderRow)} number={leaderRow.race_number as number | undefined} />
        <strong className="tf-points">{fmtPts(f.leader.points)}</strong>
      </div>

      {f.roundsLeft === 0 ? (
        <p className="small tf-verdict"><strong>Stagione conclusa</strong>{f.decided ? `: ${f.leader.name} è campione.` : ": in caso di parità decidono i piazzamenti (prima le vittorie)."}</p>
      ) : f.decided ? (
        <p className="small tf-verdict"><strong>{f.leader.name} è campione matematico</strong>: nessuno può più raggiungerlo nei {f.roundsLeft} round rimasti ({pts(f.maxLeft)} in palio).</p>
      ) : (
        <p className="muted small" style={{ margin: "4px 0 10px" }}>
          {f.roundsLeft} {f.roundsLeft === 1 ? "round rimasto" : "round rimasti"}, fino a {pts(f.maxLeft)} in palio per pilota
          {" "}(gara {scoring.race[0]}{scoring.pole ? ` + pole ${scoring.pole}` : ""}{scoring.fastestLap ? ` + giro veloce ${scoring.fastestLap}` : ""}{scoring.sprint.length ? `, sprint ${scoring.sprint[0]}` : ""}).
        </p>
      )}

      {f.contenders.length > 0 && (
        <>
          <span className="muted small">Ancora in corsa</span>
          <div className="tf-list">
            {f.contenders.map((c) => {
              const r = row(c.id);
              const out = c.eliminatedIfLosesBy;
              return (
                <div key={c.id} className="tf-row">
                  <span className="tf-name"><DriverTag name={c.name} color={r ? color(r) : undefined} number={r?.race_number as number | undefined} /></span>
                  <span className="tf-gap">−{c.gap}</span>
                  <span className="tf-note muted small">
                    {c.onlyTie && f.roundsLeft === 0 ? "a pari punti: decidono i piazzamenti"
                      : c.onlyTie ? "può arrivare solo a pari punti: deve vincere tutto e sperare nei piazzamenti"
                      : n && out > n.max ? "non può essere escluso al prossimo round"
                      : n && out <= 0 ? `al prossimo round deve fare almeno ${-out + 1} punti più di ${f.leader.name}, altrimenti è fuori`
                      : n ? `fuori se al prossimo round ${f.leader.name} gli prende ${pts(out)} o più` : ""}
                  </span>
                </div>
              );
            })}
          </div>
          {f.eliminated > 0 && <p className="muted small" style={{ margin: "6px 0 0" }}>{f.eliminated === 1 ? "1 pilota con punti è" : `${f.eliminated} piloti con punti sono`} ormai fuori dalla lotta.</p>}
        </>
      )}

      {n && !f.decided && (
        <div className="tf-next">
          <span className="muted small">Prossimo round · R{n.round.round} {n.round.title}{n.round.hasSprint ? " (con sprint)" : ""} · fino a {pts(n.max)}</span>
          {n.canClinch ? (
            <>
              <p className="small" style={{ margin: "6px 0" }}>
                <strong>{f.leader.name} può chiudere il campionato.</strong> Gli serve, nel weekend,{" "}
                {n.needs.map((x, i) => (
                  <span key={x.id}>{i > 0 ? (i === n.needs.length - 1 ? " e " : ", ") : ""}
                    {x.margin > 0 ? <>almeno <strong>{pts(x.margin)}</strong> più di {x.name}</> : <>non perdere più di <strong>{pts(-x.margin)}</strong> da {x.name}</>}
                  </span>
                ))}.
              </p>
              {n.examples && (
                <>
                  <span className="muted small">Esempi con la sola gara contro {n.examples.rival}{n.round.hasSprint || scoring.pole || scoring.fastestLap ? " (sprint, pole e giro veloce possono cambiare il conto)" : ""}</span>
                  <div className="tf-examples">
                    {n.examples.lines.map((l) => {
                      const any = l.rivalWorst === 1 || (l.leaderPos === 1 && l.rivalWorst === 2);
                      return (
                        <div key={l.leaderPos} className="tf-ex">
                          <strong>{f.leader.name} {posLabel(l.leaderPos, zone)}</strong>
                          <span className="muted small">{any ? "campione qualunque sia il piazzamento del rivale" : `campione se ${n.examples!.rival} arriva ${posLabel(l.rivalWorst, zone)}${l.rivalWorst > zone ? "" : " o peggio"}`}</span>
                        </div>
                      );
                    })}
                    {n.examples.lines.length < zone && (
                      <div className="tf-ex"><strong>{f.leader.name} {posLabel(n.examples.lines.length + 1, zone)} o peggio</strong><span className="muted small">con la sola gara non basta: si decide più avanti</span></div>
                    )}
                  </div>
                </>
              )}
              {n.needs.length > 1 && <p className="muted small" style={{ margin: "6px 0 0" }}>Gli esempi valgono contro {n.examples?.rival ?? "il secondo"}: con gli altri rivali serve anche il vantaggio indicato sopra.</p>}
            </>
          ) : (
            <p className="small" style={{ margin: "6px 0" }}>Il titolo <strong>non può essere deciso</strong> al prossimo round: anche vincendo tutto, {f.leader.name} non avrebbe abbastanza vantaggio su {n.needs.filter((x) => x.margin > n.max).map((x) => x.name).join(", ")}.</p>
          )}
        </div>
      )}
      <p className="muted small" style={{ margin: "8px 0 0" }}>A pari punti decidono i piazzamenti in gara (prima le vittorie, poi i secondi posti…), poi quelli in sprint.</p>
    </div>
  );
}
