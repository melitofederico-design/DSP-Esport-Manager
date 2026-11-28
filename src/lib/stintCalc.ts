// Calcolo degli stint per una gara a tempo (Le Mans Ultimate). Nessun accesso a dati esterni: solo numeri inseriti dall'utente.
export interface StintParams {
  raceMin: number;        // durata gara (minuti)
  lapSec: number;         // tempo medio sul giro (secondi)
  perLap: number;         // consumo a giro (litri oppure % di energia virtuale)
  capacity: number;       // serbatoio (litri) oppure 100 (%)
  unit: "L" | "%";
  reserveLaps: number;    // giri di riserva da non consumare
  maxStintMin: number;    // durata massima di uno stint in minuti (0 = nessun limite)
  pitLossSec: number;     // tempo perso per entrare/uscire dai box
  stopSec: number;        // fermo alla piazzola (rifornimento + cambio pilota)
  tyreExtraSec: number;   // tempo in più se si cambiano le gomme
  tyresEvery: number;     // cambio gomme ogni N soste (0 = mai)
  equal: boolean;         // stint di lunghezza uguale
  drivers: string[];      // ordine di guida
  maxDriveMin: number;    // massimo minuti di guida per pilota (0 = nessun limite)
  assign: Record<string, string>; // correzioni a mano: numero stint -> pilota
}

export const DEFAULTS: StintParams = {
  raceMin: 360, lapSec: 210, perLap: 3.5, capacity: 90, unit: "L", reserveLaps: 1, maxStintMin: 0,
  pitLossSec: 25, stopSec: 35, tyreExtraSec: 10, tyresEvery: 0, equal: true, drivers: [], maxDriveMin: 0, assign: {},
};

export interface Stint { n: number; driver: string; laps: number; startSec: number; endSec: number; driveSec: number; fuel: number; pitSec: number; }
export interface StintResult {
  stints: Stint[]; totalLaps: number; stops: number; totalFuel: number; pitTotalSec: number; finishSec: number;
  maxLapsPerStint: number; perDriver: { driver: string; sec: number; stints: number; over: boolean }[]; warnings: string[];
}

export function calcStints(p: StintParams): StintResult {
  const warnings: string[] = [];
  const empty: StintResult = { stints: [], totalLaps: 0, stops: 0, totalFuel: 0, pitTotalSec: 0, finishSec: 0, maxLapsPerStint: 0, perDriver: [], warnings };
  if (!(p.raceMin > 0) || !(p.lapSec > 0) || !(p.perLap > 0) || !(p.capacity > 0)) { warnings.push("Inserisci durata gara, tempo sul giro, consumo a giro e serbatoio."); return empty; }
  const byFuel = Math.floor(p.capacity / p.perLap) - Math.max(0, p.reserveLaps);
  const byTime = p.maxStintMin > 0 ? Math.floor((p.maxStintMin * 60) / p.lapSec) : Infinity;
  const maxLaps = Math.min(byFuel, byTime);
  if (!(maxLaps >= 1)) { warnings.push("Con questo consumo il serbatoio non basta nemmeno per un giro (riserva compresa)."); return empty; }
  const raceSec = p.raceMin * 60;
  const stopLen = (k: number) => p.pitLossSec + p.stopSec + (p.tyresEvery > 0 && k % p.tyresEvery === 0 ? p.tyreExtraSec : 0);

  // 1) simulazione: si guida fino a fine serbatoio, poi sosta; si finisce il giro in corso allo scadere del tempo
  let t = 0, k = 0; const laps: number[] = [];
  for (let guard = 0; guard < 200; guard++) {
    const remaining = raceSec - t;
    if (remaining <= maxLaps * p.lapSec) { laps.push(Math.max(1, Math.ceil(remaining / p.lapSec))); break; }
    laps.push(maxLaps); k++; t += maxLaps * p.lapSec + stopLen(k);
  }
  // 2) stint uguali: stesso numero di sosta, giri distribuiti in modo uniforme
  if (p.equal && laps.length > 1) {
    const total = laps.reduce((a, b) => a + b, 0), n = laps.length, base = Math.floor(total / n), extra = total % n;
    for (let i = 0; i < n; i++) laps[i] = base + (i < extra ? 1 : 0);
  }
  // 3) tempi, carburante e piloti
  const stints: Stint[] = []; let clock = 0, pitTotal = 0;
  const who = (i: number) => p.assign[String(i + 1)] || (p.drivers.length ? p.drivers[i % p.drivers.length] : "—");
  laps.forEach((l, i) => {
    const drive = l * p.lapSec, last = i === laps.length - 1, pit = last ? 0 : stopLen(i + 1);
    stints.push({ n: i + 1, driver: who(i), laps: l, startSec: clock, endSec: clock + drive, driveSec: drive, fuel: l * p.perLap, pitSec: pit });
    clock += drive + pit; pitTotal += pit;
  });
  const per = new Map<string, { sec: number; stints: number }>();
  stints.forEach((s) => { const e = per.get(s.driver) ?? { sec: 0, stints: 0 }; e.sec += s.driveSec; e.stints++; per.set(s.driver, e); });
  const perDriver = [...per.entries()].map(([driver, v]) => ({ driver, ...v, over: p.maxDriveMin > 0 && v.sec > p.maxDriveMin * 60 }));
  perDriver.filter((d) => d.over).forEach((d) => warnings.push(`${d.driver} guida più del massimo consentito (${p.maxDriveMin} min).`));
  if (clock > raceSec + p.lapSec * 2) warnings.push("Il piano supera di molto la durata della gara: controlla i tempi di sosta.");
  return { stints, totalLaps: laps.reduce((a, b) => a + b, 0), stops: laps.length - 1, totalFuel: stints.reduce((a, s) => a + s.fuel, 0), pitTotalSec: pitTotal, finishSec: clock, maxLapsPerStint: maxLaps, perDriver, warnings };
}

export const fmtHms = (sec: number) => {
  const s = Math.round(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
};
// "3:30.5" o "210" o "3:30" -> secondi
export const parseLap = (v: string): number => {
  const s = v.trim().replace(",", ".");
  if (!s) return 0;
  if (s.includes(":")) { const [m, r] = s.split(":"); return Number(m) * 60 + Number(r); }
  return Number(s);
};
export const fmtLap = (sec: number) => `${Math.floor(sec / 60)}:${(sec % 60).toFixed(1).padStart(4, "0")}`;
