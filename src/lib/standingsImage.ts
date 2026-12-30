import mascot from "../assets/dsp-logo-mascotte.jpg";
import trackTitan from "../assets/sponsors/track-titan.png";
import directDrive from "../assets/sponsors/directdrive.png";
import wordmark from "../assets/dsp-logo-testo.jpg";
import type { Row } from "../components/CrudPage";
import { textOn } from "./color";
import { supabase } from "./supabase";
import { fmtPts } from "./points";

// Immagine della classifica nello stile pubblicato da DSP: piloti e costruttori nella stessa immagine,
// una colonna per ogni gara (con la bandiera), celle colorate per podio, vincitore Sprint, warning,
// DNF / DSQ / DNP, e legenda. Tema chiaro, sempre a colori.
// Bandiere: progetto "flag-icons" (licenza MIT, vedi src/assets/flags/LICENSE-flag-icons.txt).
const flagFiles = import.meta.glob("../assets/flags/*.svg", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const FLAG: Record<string, string> = {};
Object.entries(flagFiles).forEach(([p, url]) => { FLAG[p.split("/").pop()!.replace(".svg", "")] = url; });

// Paese del circuito (come scritto nel calendario) -> codice bandiera
const COUNTRY_CODE: Record<string, string> = {
  "abu dhabi": "ae", "emirati arabi uniti": "ae", "arabia saudita": "sa", "australia": "au", "azerbaijan": "az", "azerbaigian": "az",
  "brasile": "br", "giappone": "jp", "italia": "it", "paesi bassi": "nl", "olanda": "nl", "qatar": "qa", "spagna": "es", "monaco": "mc",
  "belgio": "be", "austria": "at", "regno unito": "gb", "gran bretagna": "gb", "francia": "fr", "germania": "de", "stati uniti": "us", "usa": "us",
  "canada": "ca", "messico": "mx", "singapore": "sg", "ungheria": "hu", "cina": "cn", "bahrain": "bh", "portogallo": "pt",
};

export type SheetCol = { key: string; kind: "race" | "sprint"; label: string; flag: string | null; played: boolean };
export type SheetCell = { text: string; bg?: string; fg?: string; underline?: boolean; dotted?: boolean };
export type SheetRow = { pos: number; name: string; number?: number | null; color: string | null; pp?: number | null; reprimands?: number; total: number; gap: number; cells: SheetCell[] };
export type StandingsSheet = {
  catCode: string; season: string; round: number | null; roundTitle: string; circuit: string; roundFlag: string | null;
  cols: SheetCol[]; drivers: SheetRow[]; teams: SheetRow[];
  only?: "drivers" | "teams";   // immagine con una sola delle due classifiche (esportazioni)
};

// Colori delle celle (stessi della legenda)
const COL = {
  p1: { bg: "#c9d13e", fg: "#1a1a1a" }, p2: { bg: "#b4b4b4", fg: "#1a1a1a" }, p3: { bg: "#9a4a12", fg: "#ffffff" },
  sprint: { bg: "#f4a3a3", fg: "#1a1a1a" }, warn: "#f5d90a", fastest: "#e01cb0", dnf: "#2b2b2b", dnp: "#ee6a1b", dsq: { bg: "#e8202a", fg: "#ffffff" },
  accent: "#ee5a1b", ink: "#111111", line: "#d7d7d7",
};

export async function fetchStandingsSheet(seasonId: string, categoryId: string, catCode: string): Promise<StandingsSheet | null> {
  const [ev, tm, ds, ts, gr, lic, se] = await Promise.all([
    supabase.from("events").select("*").eq("season_id", seasonId).eq("category_id", categoryId).eq("kind", "race").order("starts_on"),
    supabase.from("teams").select("id, name, short_name, color"),
    supabase.rpc("driver_standings", { p_season: seasonId, p_category: categoryId }),
    supabase.rpc("team_standings", { p_season: seasonId, p_category: categoryId }),
    supabase.rpc("standings_grid", { p_season: seasonId, p_category: categoryId }),
    supabase.rpc("licence_overview", { p_season: seasonId }),
    supabase.from("seasons").select("name").eq("id", seasonId).maybeSingle(),
  ]);
  const bad = [ev, tm, ds, ts, gr, lic, se].find((x) => x.error);
  if (bad?.error) throw new Error(`Dati non caricati, riprova: ${bad.error.message}`);
  const events = (ev.data ?? []) as Row[];
  const grid = (gr.data ?? []) as Row[];
  const driversRaw = ((ds.data ?? []) as Row[]).filter((r) => r.listed);
  if (!events.length || !driversRaw.length) return null;
  const ids = [...new Set(events.map((e) => e.circuit_id).filter(Boolean))] as string[];
  const { data: ci } = ids.length ? await supabase.from("circuits").select("id, name, country").in("id", ids) : { data: [] };
  const circuits = (ci ?? []) as Row[];
  const teams = (tm.data ?? []) as Row[];
  const licence = (lic.data ?? []) as Row[];

  const flagOf = (e: Row): string | null => {
    const c = circuits.find((x) => x.id === e.circuit_id);
    const code = COUNTRY_CODE[String(c?.country ?? "").trim().toLowerCase()];
    return code && FLAG[code] ? FLAG[code] : null;
  };
  const hasSession = (e: Row, kind: string) => grid.some((g) => g.event_id === e.id && g.kind === kind);

  // colonne: per ogni gara l'eventuale Sprint (prima) e poi la Gara
  const cols: SheetCol[] = [];
  let sprintN = 0;
  events.forEach((e) => {
    const label = String(e.title ?? "").toUpperCase();
    if (e.has_sprint || hasSession(e, "sprint")) {
      sprintN += 1;
      cols.push({ key: `${e.id}:sprint`, kind: "sprint", label: `SPRINT ${sprintN}`, flag: flagOf(e), played: hasSession(e, "sprint") });
    }
    cols.push({ key: `${e.id}:race`, kind: "race", label, flag: flagOf(e), played: hasSession(e, "race") });
  });
  const colIndex = (g: Row) => cols.findIndex((c) => c.key === `${g.event_id}:${g.kind}`);

  // piloti
  const driverCell = (driverId: string, ci: number): SheetCell => {
    const c = cols[ci];
    if (!c.played) return { text: "-" };
    const g = grid.find((x) => x.driver_id === driverId && colIndex(x) === ci);
    if (!g) return { text: "-" };
    const cell: SheetCell = { text: fmtPts(g.points) };
    if (g.status === "dnf") return { text: "DNF", fg: COL.dnf };
    if (g.status === "dnp") return { text: "DNP", fg: COL.dnp };
    if (g.status === "dsq") return { text: "DSQ", bg: COL.dsq.bg, fg: COL.dsq.fg };
    const pos = g.final_position as number | null;
    if (c.kind === "sprint") { if (pos === 1) { cell.bg = COL.sprint.bg; cell.fg = COL.sprint.fg; } }
    else if (pos === 1) { cell.bg = COL.p1.bg; cell.fg = COL.p1.fg; }
    else if (pos === 2) { cell.bg = COL.p2.bg; cell.fg = COL.p2.fg; }
    else if (pos === 3) { cell.bg = COL.p3.bg; cell.fg = COL.p3.fg; }
    if (g.is_pole) cell.underline = true;
    if (g.is_fastest) cell.fg = COL.fastest;
    if (Number(g.warnings) > 0) { cell.dotted = true; cell.bg = COL.warn; cell.fg = COL.ink; }
    return cell;
  };
  const lead = Number(driversRaw[0]?.points ?? 0);
  const drivers: SheetRow[] = driversRaw.map((d) => {
    const l = licence.find((x) => x.driver_id === d.driver_id);
    return {
      pos: d.rank_position, name: String(d.nickname), number: d.race_number, color: (teams.find((t) => t.id === d.team_id)?.color as string) ?? null,
      pp: l ? l.balance : null, reprimands: l ? Number(l.reprimands ?? 0) : 0, total: Number(d.points), gap: Number(d.points) - lead,
      cells: cols.map((_, i) => driverCell(d.driver_id as string, i)),
    };
  });

  // team: punti di ogni gara sommando tutte le vetture del team (come la classifica costruttori)
  const teamRowsRaw = (ts.data ?? []) as Row[];
  const teamPts = (teamId: string, ci: number): number | null => {
    const rows = grid.filter((g) => g.team_id === teamId && colIndex(g) === ci);
    return rows.length ? rows.reduce((a, g) => a + Number(g.points ?? 0), 0) : null;
  };
  const teamVals = teamRowsRaw.map((t) => cols.map((_, i) => teamPts(t.team_id as string, i)));
  const tLead = Number(teamRowsRaw[0]?.points ?? 0);
  const teamsOut: SheetRow[] = teamRowsRaw.map((t, ri) => ({
    pos: t.rank_position, name: String(t.name).toUpperCase(), color: (t.color as string) ?? null, total: Number(t.points), gap: Number(t.points) - tLead,
    cells: cols.map((c, i): SheetCell => {
      if (!c.played) return { text: "-" };
      const v = teamVals[ri][i];
      if (v === null) return { text: "0" };
      const cell: SheetCell = { text: fmtPts(v) };
      // podio tra i team della colonna (1°, 2°, 3° punteggio); nella Sprint solo il vincitore
      const distinct = [...new Set(teamVals.map((r) => r[i]).filter((x): x is number => x !== null && x > 0))].sort((a, b) => b - a);
      const rank = distinct.indexOf(v);
      if (v > 0) {
        if (c.kind === "sprint") { if (rank === 0) { cell.bg = COL.sprint.bg; cell.fg = COL.sprint.fg; } }
        else { const s = [COL.p1, COL.p2, COL.p3][rank]; if (s) { cell.bg = s.bg; cell.fg = s.fg; } }
      }
      return cell;
    }),
  }));

  // ultimo appuntamento con risultati: titolo laterale
  const playedEvents = events.filter((e) => hasSession(e, "race") || hasSession(e, "sprint"));
  const last = playedEvents[playedEvents.length - 1];
  const lastCircuit = circuits.find((x) => x.id === last?.circuit_id);
  return {
    catCode, season: String(se.data?.name ?? ""), round: (last?.round_number as number) ?? null, roundTitle: String(last?.title ?? ""),
    circuit: String(lastCircuit?.name ?? ""), roundFlag: last ? flagOf(last) : null, cols, drivers, teams: teamsOut,
  };
}

// ---------------------------------------------------------------------------
const FONT = `"Inter", "Segoe UI", system-ui, sans-serif`;
const DISPLAY = `"Space Grotesk", "Segoe UI", system-ui, sans-serif`;
function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => resolve(null); i.src = src; });
}

export async function renderStandingsCanvas(sh: StandingsSheet, logo?: string): Promise<HTMLCanvasElement> {
  await Promise.all([document.fonts.load(`700 18px ${FONT}`), document.fonts.load(`700 40px ${DISPLAY}`)]).catch(() => undefined);
  const flagUrls = [...new Set([...sh.cols.map((c) => c.flag), sh.roundFlag].filter(Boolean))] as string[];
  const [catImg, mark, mas, sp1, sp2, ...flagImgs] = await Promise.all([logo ? loadImage(logo) : Promise.resolve(null), loadImage(wordmark), loadImage(mascot), loadImage(trackTitan), loadImage(directDrive), ...flagUrls.map(loadImage)]);
  const flagImg = (u: string | null) => (u ? flagImgs[flagUrls.indexOf(u)] ?? null : null);

  const scale = 2, M = 22, stripW = 116, rowH = 30, cellW = 76;
  const wPos = 40, wName = 300, wPP = 38, wR = 38, wTot = 70, wGap = 62;
  const left = wPos + wName + wPP + wR;                       // blocco pilota/team
  const tableW = left + wTot + wGap + sh.cols.length * cellW;
  const X0 = M + stripW;
  const W = X0 + tableW + M;
  const titleH = 70, headH = 56, legendH = 140;
  const showD = sh.only !== "teams", showT = sh.only !== "drivers";
  // la prima classifica ha almeno l'altezza che serve alla striscia laterale (bandiera e nome del GP)
  const minBody = 420;
  const bodyH = (n: number, first: boolean) => Math.max(n * rowH, first ? minBody : 0);
  const H = M + (showD ? titleH + headH + bodyH(sh.drivers.length, true) : 0) + (showD && showT ? 24 : 0)
    + (showT ? titleH + headH + bodyH(sh.teams.length, !showD) : 0) + legendH + M;

  const cv = document.createElement("canvas");
  cv.width = W * scale; cv.height = H * scale;
  const ctx = cv.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 3; ctx.strokeRect(1.5, 1.5, W - 3, H - 3);

  const hatch = (x: number, y: number, w: number) => {           // fascia a strisce oblique
    ctx.fillStyle = COL.ink;
    for (let sx = x; sx < x + w - 14; sx += 30) { ctx.beginPath(); ctx.moveTo(sx + 12, y); ctx.lineTo(sx + 28, y); ctx.lineTo(sx + 16, y + 20); ctx.lineTo(sx, y + 20); ctx.closePath(); ctx.fill(); }
  };
  const title = (a: string, b: string, y: number) => {
    ctx.font = `800 44px ${DISPLAY}`; ctx.textAlign = "left";
    ctx.fillStyle = COL.accent; ctx.fillText(a, X0, y + 30);
    const wa = ctx.measureText(a + " ").width;
    ctx.fillStyle = COL.ink; ctx.fillText(b, X0 + wa, y + 30);
    const wb = ctx.measureText(b).width;
    hatch(X0 + wa + wb + 24, y + 20, Math.max(0, tableW - wa - wb - 24 - 150));
  };
  const cellText = (c: SheetCell, x: number, y: number, w: number) => {
    if (c.bg) { ctx.fillStyle = c.bg; ctx.fillRect(x, y, w, rowH); }
    if (c.dotted) { ctx.fillStyle = "#111"; for (let dx = x + 3; dx < x + w; dx += 5) for (let dy = y + 3; dy < y + rowH; dy += 5) ctx.fillRect(dx, dy, 1.3, 1.3); }
    ctx.font = `600 18px ${FONT}`; ctx.textAlign = "center"; ctx.fillStyle = c.fg ?? COL.ink;
    ctx.fillText(c.text, x + w / 2, y + rowH / 2 + 1);
    if (c.underline) { const tw = ctx.measureText(c.text).width; ctx.fillRect(x + w / 2 - tw / 2, y + rowH / 2 + 10, tw, 2); }
  };

  const header = (y: number, firstLabel: string) => {
    ctx.fillStyle = COL.ink; ctx.font = `600 12px ${FONT}`; ctx.textAlign = "left";
    ctx.fillText(firstLabel, X0 + wPos + 4, y + 40);
    ctx.textAlign = "center";
    if (firstLabel === "PILOTA") { ctx.fillText("N°", X0 + wPos + wName - 16, y + 40); ctx.fillText("PP", X0 + wPos + wName + wPP / 2, y + 40); ctx.fillText("R", X0 + wPos + wName + wPP + wR / 2, y + 40); }
    ctx.fillText("TOT", X0 + left + wTot / 2, y + 40); ctx.fillText("DIST.", X0 + left + wTot + wGap / 2, y + 40);
    sh.cols.forEach((c, i) => {
      const cx = X0 + left + wTot + wGap + i * cellW + cellW / 2;
      const img = flagImg(c.flag);
      if (img) { ctx.drawImage(img, cx - 30, y + 2, 60, 30); ctx.strokeStyle = "#bbb"; ctx.lineWidth = 0.5; ctx.strokeRect(cx - 30, y + 2, 60, 30); }
      ctx.font = `600 ${c.kind === "sprint" ? 11 : 10}px ${FONT}`; ctx.fillStyle = c.kind === "sprint" ? "#e0242c" : COL.ink;
      let lab = c.label; while (ctx.measureText(lab).width > cellW - 4 && lab.length > 3) lab = lab.slice(0, -1);
      ctx.fillText(lab, cx, y + 44);
    });
  };

  const rows = (list: SheetRow[], y: number, isDriver: boolean) => {
    list.forEach((r, i) => {
      const ry = y + i * rowH;
      // posizione
      ctx.fillStyle = COL.ink; ctx.fillRect(X0, ry, wPos - 4, rowH - 2);
      ctx.fillStyle = "#fff"; ctx.font = `800 17px ${FONT}`; ctx.textAlign = "center"; ctx.fillText(String(r.pos), X0 + (wPos - 4) / 2, ry + rowH / 2);
      // nome sul colore della vettura / del team
      const bg = r.color && /^#?[0-9a-f]{6}$/i.test(r.color) ? (r.color.startsWith("#") ? r.color : `#${r.color}`) : "#dddddd";
      const nameW = isDriver ? wName : wName + wPP + wR;
      ctx.fillStyle = bg; ctx.fillRect(X0 + wPos, ry, nameW, rowH - 2);
      ctx.fillStyle = textOn(bg) ?? COL.ink; ctx.textAlign = "left"; ctx.font = `700 17px ${FONT}`;
      let nm = r.name; while (ctx.measureText(nm).width > nameW - 70 && nm.length > 3) nm = nm.slice(0, -1);
      ctx.fillText(nm, X0 + wPos + 36, ry + rowH / 2 + 1);
      if (isDriver && r.number != null) { ctx.textAlign = "right"; ctx.fillText(String(r.number), X0 + wPos + wName - 8, ry + rowH / 2 + 1); }
      ctx.fillStyle = COL.ink; ctx.textAlign = "center"; ctx.font = `500 13px ${FONT}`;
      if (isDriver) {
        ctx.fillText(r.pp == null ? "" : String(r.pp), X0 + wPos + wName + wPP / 2, ry + rowH / 2);
        ctx.fillText(r.reprimands ? String(r.reprimands) : "-", X0 + wPos + wName + wPP + wR / 2, ry + rowH / 2);
      }
      ctx.font = `800 19px ${FONT}`; ctx.fillText(fmtPts(r.total), X0 + left + wTot / 2, ry + rowH / 2 + 1);
      ctx.font = `500 12px ${FONT}`; ctx.fillStyle = "#444";
      ctx.fillText(fmtPts(r.gap), X0 + left + wTot + wGap / 2, ry + rowH / 2);
      r.cells.forEach((c, k) => {
        const x = X0 + left + wTot + wGap + k * cellW;
        ctx.strokeStyle = COL.line; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, ry + 0.5, cellW - 1, rowH - 2);
        cellText(c, x + 1, ry, cellW - 2);
      });
    });
  };

  // striscia laterale (a fianco della prima classifica): bandiera e nome dell'appuntamento
  const strip = (stripTop: number, stripH: number) => {
    const rf = flagImg(sh.roundFlag);
    const sy = stripTop + 8;
    if (rf) ctx.drawImage(rf, M + 8, sy, 100, 66);
    ctx.save();
    ctx.translate(M + stripW / 2 - 14, stripTop + stripH - 6); ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "left"; ctx.fillStyle = COL.ink;
    const season = sh.season.replace(/^season/i, "Stagione").toUpperCase(), rnd = sh.round ? `ROUND ${sh.round}` : "";
    const parts: [string, string][] = [[season + " ", COL.ink], [rnd ? rnd + " " : "", COL.accent], [rnd ? `- GP ${sh.roundTitle.toUpperCase()}` : "", COL.ink]];
    // il titolo laterale si rimpicciolisce per stare nello spazio sotto la bandiera
    const avail = stripH - (rf ? 96 : 20);
    let fs = 34;
    const total = () => { ctx.font = `800 ${fs}px ${DISPLAY}`; return parts.reduce((a, [t]) => a + ctx.measureText(t).width, 0); };
    while (total() > avail && fs > 14) fs -= 1;
    ctx.font = `800 ${fs}px ${DISPLAY}`;
    let tx = 0;
    parts.forEach(([t, col]) => { ctx.fillStyle = col; ctx.fillText(t, tx, 0); tx += ctx.measureText(t).width; });
    ctx.font = `700 20px ${FONT}`; ctx.fillStyle = COL.ink; ctx.fillText(sh.circuit, 0, 34);
    ctx.restore();
  };
  // una sezione: titolo, intestazione e righe; la prima ha anche logo, scritta DSP e striscia laterale
  const section = (y: number, first: boolean, isDriver: boolean) => {
    if (first && catImg) { const h = 108, w = (catImg.width / catImg.height) * h; ctx.drawImage(catImg, M, y, w, h); }
    title("CLASSIFICA", isDriver ? "PILOTI" : "COSTRUTTORI", y);
    if (first && mark) { const h = 44, w = (mark.width / mark.height) * h; ctx.drawImage(mark, W - M - w, y + 4, w, h); }
    header(y + titleH - 10, isDriver ? "PILOTA" : "TEAM");
    const top = y + titleH + headH - 10;
    const list = isDriver ? sh.drivers : sh.teams;
    rows(list, top, isDriver);
    const h = bodyH(list.length, first);
    if (first) strip(top, h);
    return top + h;
  };

  let end = M;
  if (showD) end = section(M, true, true);
  if (showT) end = section(showD ? end + 24 : M, !showD, false);

  // ---- legenda
  const ly = end + 22;
  ctx.fillStyle = COL.ink; ctx.font = `700 26px ${DISPLAY}`; ctx.textAlign = "left"; ctx.fillText("LEGENDA:", X0 + 4, ly + 34);
  const items: { sample: SheetCell; l1: string; l2?: string }[] = [
    ...(showD ? [{ sample: { text: "PP" }, l1: "PUNTI", l2: "PATENTE" }, { sample: { text: "R" }, l1: "REPRIMENDE" }] : []),
    { sample: { text: "25", bg: COL.p1.bg }, l1: "1°" }, { sample: { text: "18", bg: COL.p2.bg }, l1: "2°" }, { sample: { text: "15", bg: COL.p3.bg, fg: "#fff" }, l1: "3°" },
    { sample: { text: "8", bg: COL.sprint.bg }, l1: "VINCITORE", l2: "SPRINT" }, { sample: { text: "1", underline: true }, l1: "POLE", l2: "POSITION" },
    { sample: { text: "1", bg: COL.warn, dotted: true }, l1: "WARNING" }, { sample: { text: "1", fg: COL.fastest }, l1: "GIRO", l2: "VELOCE" },
    { sample: { text: "DNF", fg: COL.dnf }, l1: "NON HA", l2: "FINITO" }, { sample: { text: "DSQ", bg: COL.dsq.bg, fg: "#fff" }, l1: "SQUALIFICATO" },
    { sample: { text: "DNP", fg: COL.dnp }, l1: "NON HA", l2: "PARTECIPATO" },
  ];
  let lx = X0 + 150;
  const sw = 62;
  items.forEach((it) => {
    cellText(it.sample, lx + 8, ly + 4, 44);
    ctx.font = `500 11px ${FONT}`; ctx.fillStyle = "#333"; ctx.textAlign = "center";
    const iw = Math.max(sw, ctx.measureText(it.l1).width + 20, it.l2 ? ctx.measureText(it.l2).width + 20 : 0);
    ctx.fillText(it.l1, lx + iw / 2, ly + 48); if (it.l2) ctx.fillText(it.l2, lx + iw / 2, ly + 61);
    lx += iw;
  });
  // sponsor in basso a destra (loghi forniti da DSP, su fondo nero come negli originali)
  let sx = W - M;
  [sp2, sp1].forEach((img) => {
    if (!img) return;
    const ar = img.width / img.height, h = Math.min(46, 200 / ar), w = ar * h;   // altezza uguale, ma il logo molto largo si restringe
    sx -= w; ctx.drawImage(img, sx, H - M - 50 + (46 - h) / 2, w, h); sx -= 14;
  });
  if (mas) { const h = 96, w = (mas.width / mas.height) * h; ctx.drawImage(mas, M, H - M - h - 6, w, h); }
  return cv;
}
