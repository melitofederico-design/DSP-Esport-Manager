// Lotta per il titolo: chi può ancora vincere il campionato e cosa serve al prossimo round.
// Calcolo solo matematico sui punti (classifica attuale + punti ancora in palio). A pari punti il
// titolo lo decidono i piazzamenti (prima le vittorie, poi i secondi posti…): qui una parità
// esatta viene segnalata come tale, senza indovinare chi la vincerebbe.

export type Scoring = {
  race: number[];        // punti per posizione in gara (1° = indice 0)
  sprint: number[];      // punti per posizione nella sprint
  pole: number;          // bonus pole
  fastestLap: number;    // bonus giro veloce (di norma solo se si arriva nei primi fastestLapTopN)
  fastestLapTopN: number | null;
};

// Regolamento DSP (migrazione 0008): gara 25-18-15-12-10-8-6-4-2-1, pole +1, giro veloce +1 nei primi 10, sprint 8…1
export const DEFAULT_SCORING: Scoring = {
  race: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1],
  sprint: [8, 7, 6, 5, 4, 3, 2, 1],
  pole: 1,
  fastestLap: 1,
  fastestLapTopN: 10,
};

export type Standing = { id: string; name: string; points: number };
export type Round = { round: number; title: string; hasSprint: boolean };

// punti massimi che un pilota può fare in un round
export const roundMax = (s: Scoring, hasSprint: boolean) =>
  (s.race[0] ?? 0) + s.pole + s.fastestLap + (hasSprint ? s.sprint[0] ?? 0 : 0);

const racePts = (s: Scoring, pos: number) => s.race[pos - 1] ?? 0;   // pos oltre la zona punti = 0

export type Contender = {
  id: string; name: string; points: number;
  gap: number;               // punti dal primo
  maxFinal: number;          // punti massimi a fine campionato
  onlyTie: boolean;          // può arrivare solo a pari punti con il primo (decidono i piazzamenti)
  // prossimo round: quanti punti di vantaggio deve prendergli il primo per escluderlo.
  // <= 0: è già matematicamente fuori dopo il prossimo round qualunque cosa accada (non succede per chi è in corsa);
  // > roundMax: non può essere escluso al prossimo round.
  eliminatedIfLosesBy: number;
};

// Il primo arriva leaderPos: è campione se il rivale arriva rivalWorst o peggio
// (rivalWorst = la miglior posizione libera, cioè 1° o 2° se il primo vince: qualunque piazzamento del rivale)
export type Example = { leaderPos: number; rivalWorst: number };

export type TitleFight = {
  leader: Standing;
  roundsLeft: number;
  maxLeft: number;                     // punti ancora in palio per pilota
  decided: boolean;                    // titolo già assegnato matematicamente
  contenders: Contender[];             // in corsa, escluso il primo
  eliminated: number;                  // piloti con punti ormai fuori dalla lotta
  next: null | {
    round: Round;
    max: number;                       // punti massimi in palio nel prossimo round
    canClinch: boolean;                // il primo può chiudere il campionato al prossimo round
    needs: { id: string; name: string; margin: number }[];   // vantaggio minimo da prendere su ciascun rivale
    examples: { rival: string; lines: Example[] } | null;    // esempi con la sola gara (senza sprint e bonus) contro il secondo
  };
};

export function titleFight(standings: Standing[], rounds: Round[], scoring: Scoring = DEFAULT_SCORING): TitleFight | null {
  const st = [...standings].sort((a, b) => b.points - a.points);
  if (st.length < 2) return null;
  const leader = st[0];
  const maxLeft = rounds.reduce((sum, r) => sum + roundMax(scoring, r.hasSprint), 0);
  const next = rounds[0] ?? null;
  const nextMax = next ? roundMax(scoring, next.hasSprint) : 0;
  const after = maxLeft - nextMax;   // punti in palio dopo il prossimo round

  const inRace = st.slice(1).filter((d) => d.points + maxLeft >= leader.points);
  const contenders: Contender[] = inRace.map((d) => ({
    id: d.id, name: d.name, points: d.points,
    gap: leader.points - d.points,
    maxFinal: d.points + maxLeft,
    onlyTie: d.points + maxLeft === leader.points,
    eliminatedIfLosesBy: d.points + after - leader.points + 1,
  }));
  const decided = contenders.length === 0;

  let nextInfo: TitleFight["next"] = null;
  if (next && !decided) {
    const needs = contenders.map((c) => ({ id: c.id, name: c.name, margin: c.eliminatedIfLosesBy }));
    const canClinch = needs.every((n) => n.margin <= nextMax);
    let examples: { rival: string; lines: Example[] } | null = null;
    if (canClinch) {
      // contro il secondo: per ogni posizione del primo in gara, la posizione del rivale che basta
      const rival = contenders[0];
      const need = rival.eliminatedIfLosesBy;
      const lines: Example[] = [];
      const zone = scoring.race.length;
      for (let p = 1; p <= zone; p++) {
        // prima posizione del rivale (dall'alto) per cui la differenza basta, saltando quella del primo
        let q = 0;
        for (let pos = 1; pos <= zone + 1; pos++) {
          if (pos === p) continue;
          if (racePts(scoring, p) - racePts(scoring, pos) >= need) { q = pos; break; }
        }
        if (!q) break;   // da qui in giù il primo non basta più da solo
        lines.push({ leaderPos: p, rivalWorst: q });
      }
      examples = lines.length ? { rival: rival.name, lines } : null;
    }
    nextInfo = { round: next, max: nextMax, canClinch, needs, examples };
  }

  return {
    leader, roundsLeft: rounds.length, maxLeft, decided, contenders,
    eliminated: st.length - 1 - contenders.length,
    next: nextInfo,
  };
}

// "4°", oppure "fuori dalla zona punti" per la posizione subito dopo l'ultima che dà punti
export const posLabel = (pos: number, zone: number) => (pos > zone ? "fuori dai punti" : `${pos}°`);
