import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import DriverTag from "../components/DriverTag";
import { absenceTexts, absentLine, findAbsent } from "../lib/absences";
import type { Row } from "../components/CrudPage";
import { useAuth } from "../lib/auth";
import { useGame } from "../lib/game";
import { parseGap } from "../lib/gap";
import { IS_ANDROID, readResultImage, readScreenWithAi, type AiReader } from "../lib/ocr";
import { aliasesToLearn, driverCandidates, emptyLine, fastestLapEligible, fillTeamsFromEntries, footerPicker, outLabel, lineWarnings, mergeReads, ocrRowsToLines, pickAward, roleFor, teamCandidates, type Line, type MergedRead } from "../lib/resultImport";
import type { OcrResult } from "../lib/ocr";
import { defaultMessage, listChannels, publishTable, type Channel } from "../lib/discord";
import { CATEGORY_LOGOS } from "../lib/logos";
import { buildTable, type TableKind } from "../lib/tables";
import { itDate, useRows } from "../lib/options";
import { useSeasons } from "../lib/seasons";
import { supabase } from "../lib/supabase";
import { Badge } from "../components/ui";
import Modal, { ConfirmModal } from "../components/Modal";
import { HowTo } from "../components/PhoneFold";
import { checkGp, eventForGp, gpLabel, type GpCheck } from "../lib/gpMatch";
import { fmtPts, POINTS_FACTORS } from "../lib/points";

const ROLES = [
  { value: "official", label: "Pilota ufficiale" },
  { value: "wild_card", label: "Wild card" },
  { value: "substitute", label: "Sostituto" },
];
const STATUSES = [
  { value: "classified", label: "Classificato" },
  { value: "dnf", label: "Ritirato (DNF)" },
  { value: "dnp", label: "Non partito (DNP)" },
  { value: "dsq", label: "Squalificato (DSQ)" },
];
const ADJ = [
  { value: "time_penalty", label: "Penalità in secondi" },
  { value: "points", label: "Punti tolti o aggiunti" },
  { value: "disqualification", label: "Squalifica" },
];

type PngRead = { name: string; url: string; read: OcrResult };
const num = (v: string): number | null => (v.trim() === "" || isNaN(Number(v)) ? null : Number(v));

export default function Results() {
  const { can } = useAuth();
  const { game } = useGame();
  const gid = game?.id;
  const s = useSeasons();
  const champId = s.season?.championship_id as string | undefined;
  const cats = useRows("categories", "sort_order", (q) => q.eq("championship_id", champId), champId, !!champId);
  const [categoryId, setCategoryId] = useState("");
  const cat = cats.rows.some((c) => c.id === categoryId) ? categoryId : (cats.rows[0]?.id as string | undefined) ?? "";
  const events = useRows("events", "starts_on", (q) => q.eq("season_id", s.seasonId).eq("category_id", cat).eq("kind", "race"), `${s.seasonId}:${cat}`, !!s.seasonId && !!cat);
  const drivers = useRows("drivers", "nickname");
  const circuits = useRows("circuits", "name");
  const champs = useRows("championships", "name");
  const teams = useRows("teams", "name", (q) => q.eq("game_id", gid), gid, !!gid);
  const aliases = useRows("driver_aliases", "alias");
  const entries = useRows("entries", "race_number", (q) => q.eq("season_id", s.seasonId).eq("category_id", cat), `${s.seasonId}:${cat}`, !!s.seasonId && !!cat);
  // iscrizioni di tutta la stagione (tutte le categorie): servono a riconoscere sostituti e wild card
  // regola del giro veloce della stagione: vale solo entro i primi N (null = nessun limite)
  const raceRule = useRows("scoring_rules", "session_kind", (q) => q.eq("season_id", s.seasonId).eq("session_kind", "race"), s.seasonId, !!s.seasonId);
  const flTopN = (raceRule.rows[0]?.fastest_lap_top_n as number | null | undefined) ?? null;
  const seasonEntries = useRows("entries", "race_number", (q) => q.eq("season_id", s.seasonId), s.seasonId, !!s.seasonId);
  const catCode = (id: string) => String(cats.rows.find((c) => c.id === id)?.code ?? "altra categoria");
  const roleOf = (driverId: string) => roleFor(driverId, cat, seasonEntries.rows, catCode);

  const [eventId, setEventId] = useState("");
  const event = events.rows.find((e) => e.id === eventId) ?? null;
  // indisponibilità segnate per la gara scelta: controllo presenze dopo la lettura dei PNG
  const availability = useRows("availability", "declared_at", (q) => q.eq("event_id", eventId), eventId, !!eventId);
  const [kind, setKind] = useState<"race" | "sprint">("race");
  const [session, setSession] = useState<Row | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  // com'era la tabella all'ultimo caricamento dal database: serve a sapere se ci sono modifiche non salvate
  const [savedSnap, setSavedSnap] = useState("");
  const [meta, setMeta] = useState<Row>({});
  const [classif, setClassif] = useState<Row[]>([]);
  const [adjs, setAdjs] = useState<Row[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [adjForm, setAdjForm] = useState<Row>({ result_id: "", kind: "time_penalty", seconds: "", points: "", reason: "" });
  // secondo lettore con l'IA (Groq): scelta ricordata su questo dispositivo
  const aiFallback = useRef("");   // Android: perché l'IA non ha letto (i PNG sono stati letti sul telefono)
  const [useAi, setUseAi] = useState(() => { try { return localStorage.getItem("dsp.pngAi") !== "0"; } catch { return true; } });
  const toggleAi = (v: boolean) => { setUseAi(v); try { localStorage.setItem("dsp.pngAi", v ? "1" : "0"); } catch { /* niente */ } };
  const aiReader: AiReader = async (kind, image) => {
    const { data, error } = await supabase.functions.invoke("png-reader", { body: { kind, image }, timeout: 65_000 });
    if (error) return { ok: false, error: error.message };
    return data?.ok ? { ok: true, model: String(data.model), data: data.data ?? {} } : { ok: false, error: String(data?.error ?? "risposta vuota") };
  };
  const [ocr, setOcr] = useState<{ done: number; total: number; file: number; files: number } | null>(null);
  const [reads, setReads] = useState<PngRead[]>([]);        // PNG letti per questa sessione (uno o due)
  useEffect(() => { setReads([]); }, [eventId, kind]);
  // PNG di un altro GP: non si caricano finché non si sceglie cosa fare
  const [wrongGp, setWrongGp] = useState<{ reads: PngRead[]; failed: string[]; add: boolean; check: Exclude<GpCheck, { ok: true }>; target: Row | null } | null>(null);
  useEffect(() => { setWrongGp(null); }, [eventId, kind]);
  // "Vai alla gara giusta": i PNG letti passano alla gara scelta appena è caricata
  const [carry, setCarry] = useState<{ eventId: string; reads: PngRead[]; failed: string[] } | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  // Discord: quando il risultato diventa ufficiale si pubblicano risultato e classifiche
  const [channels, setChannels] = useState<Channel[]>([]);
  const [autoDiscord, setAutoDiscord] = useState(true);
  useEffect(() => { if (can("exports", "create")) listChannels().then(setChannels).catch(() => setChannels([])); }, [can]);
  const resultChannels = channels.filter((c) => c.topics.includes("results")).map((c) => c.id);
  const standingsChannels = channels.filter((c) => c.topics.includes("standings")).map((c) => c.id);

  useEffect(() => {
    if (!events.rows.some((e) => e.id === eventId)) {
      const past = events.rows.filter((e) => e.status === "completed");
      setEventId(((past[past.length - 1] ?? events.rows[0])?.id as string) ?? "");
    }
  }, [events.rows, eventId]);
  useEffect(() => { if (kind === "sprint" && event && !event.has_sprint) setKind("race"); }, [event, kind]);

  const load = useCallback(async () => {
    setMsg(null);
    setLoadedKey("");
    const key = `${eventId}:${kind}`;
    if (!eventId) { setSession(null); setLines([]); setClassif([]); setAdjs([]); return; }
    const { data: ss } = await supabase.from("sessions").select("*").eq("event_id", eventId).eq("kind", kind).maybeSingle();
    setSession(ss ?? null);
    setMeta(ss ?? {});
    if (!ss) { setLines([]); setSavedSnap(JSON.stringify({ lines: [], meta: {} })); setClassif([]); setAdjs([]); setLoadedKey(key); return; }
    const [{ data: rs }, { data: cl }] = await Promise.all([
      supabase.from("results").select("*").eq("session_id", ss.id).order("finish_order"),
      supabase.rpc("session_classification", { p_session: ss.id }),
    ]);
    const res = (rs ?? []) as Row[];
    const loaded: Line[] = res.map((r) => ({
      id: r.id, version: r.version, driver_id: r.driver_id, team_id: r.team_id ?? "", role: r.role,
      gap_text: r.gap_text ?? "", grid: r.grid?.toString() ?? "", pits: r.pits?.toString() ?? "",
      game_penalty: r.game_penalty ?? "", png_points: r.png_points?.toString() ?? "", notes: r.notes ?? "",
      laps: r.laps_done?.toString() ?? "",
    }));
    setLines(loaded);
    setSavedSnap(JSON.stringify({ lines: loaded, meta: ss }));
    setClassif((cl ?? []) as Row[]);
    if (res.length) {
      const { data: ad } = await supabase.from("result_adjustments").select("*").in("result_id", res.map((r) => r.id)).order("created_at");
      setAdjs((ad ?? []) as Row[]);
    } else setAdjs([]);
    setLoadedKey(key);
  }, [eventId, kind]);
  useEffect(() => { void load(); }, [load]);

  const driverName = (id: unknown) => drivers.rows.find((d) => d.id === id)?.nickname ?? "?";
  const team = (id: unknown) => teams.rows.find((t) => t.id === id);
  const official = session?.status === "official";
  const dirty = !!loadedKey && !!session && JSON.stringify({ lines, meta }) !== savedSnap;
  const canEdit = official ? can("results", "approve") : can("results", session ? "update" : "create");

  // Avvisi (non bloccanti) sulle righe in modifica
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const warnings = useMemo(() => lineWarnings(lines, entries.rows, driverName), [lines, entries.rows, drivers.rows]);

  async function createSession(prefill = true): Promise<Row | null> {
    if (!event) return null;
    setBusy(true);
    const { data, error } = await supabase.from("sessions").insert({ event_id: event.id, kind }).select("*").single();
    if (error) { setBusy(false); setMsg({ ok: false, text: error.message }); return null; }
    if (!prefill) { setBusy(false); setSession(data); setMeta(data); return data; }
    // Precompila con gli iscritti della categoria: si riordinano e si correggono dopo
    const pre = entries.rows.filter((e) => e.driver_id && e.status === "active")
      .map((e, i) => ({ session_id: data.id, finish_order: i + 1, driver_id: e.driver_id, team_id: e.team_id, role: e.role === "wild_card" ? "wild_card" : "official", status: "dnp", gap_text: "DNP" }));
    if (pre.length) {
      const r = await supabase.from("results").insert(pre);
      if (r.error) setMsg({ ok: false, text: r.error.message });
    }
    setBusy(false);
    await load();
    return data;
  }

  // Lettura automatica dei PNG: compila la tabella, poi si controlla e si salva.
  // Con 22 piloti la schermata del gioco ne mostra una parte: si caricano due PNG (insieme, oppure
  // il secondo con "Aggiungi un altro PNG"); le righe si uniscono per posizione, senza doppioni.
  async function importPngs(files: File[], add: boolean) {
    if (!event || !files.length) return;
    aiFallback.current = "";
    setMsg(null);
    setWrongGp(null);
    const done: PngRead[] = add ? [...reads] : [];
    const failed: string[] = [];
    // i PNG si leggono insieme (più lettori in parallelo); l'avanzamento è la media di tutti
    const prog = files.map(() => 0);
    const show = () => setOcr({ done: prog.reduce((a, b) => a + b, 0), total: files.length, file: Math.min(files.length, prog.filter((x) => x >= 1).length + 1), files: files.length });
    show();
    const readOne = async (f: File, k: number, ai: AiReader | undefined): Promise<OcrResult | null> => {
      try {
        return await readResultImage(f, (d, t) => { prog[k] = Math.min(0.99, d / Math.max(1, t)); show(); }, ai);
      } catch (e) {
        failed.push(`${f.name}: ${e instanceof Error ? e.message : String(e)}`);
        return null;
      } finally { prog[k] = 1; show(); }
    };
    let results: (OcrResult | null)[];
    if (IS_ANDROID && useAi) {
      // Android: la lettura sul telefono è lenta, quindi legge prima l'IA (un PNG alla volta, per non superare
      // il limite al minuto di Groq). Se l'IA non risponde, quel PNG e i successivi si leggono sul telefono.
      results = [];
      let aiDown = "";
      for (let k = 0; k < files.length; k++) {
        if (!aiDown) {
          prog[k] = 0.5; show();
          try { results.push(await readScreenWithAi(files[k], aiReader)); prog[k] = 1; show(); continue; }
          catch (e) { aiDown = e instanceof Error ? e.message : String(e); }
        }
        results.push(await readOne(files[k], k, undefined));
      }
      if (aiDown) aiFallback.current = `Lettura con l'IA non riuscita (${aiDown}): i PNG rimasti sono stati letti sul telefono.`;
    } else {
      results = await Promise.all(files.map((f, k) => readOne(f, k, useAi ? aiReader : undefined)));
    }
    // nell'ordine in cui sono stati scelti
    results.forEach((read, k) => { if (read) done.push({ name: files[k].name, url: URL.createObjectURL(files[k]), read }); });
    setOcr(null);
    if (!done.length) { setMsg({ ok: false, text: `Lettura del PNG non riuscita. ${failed.join(" ")}` }); return; }
    // il GP scritto nel PNG deve essere quello della gara scelta (Australia non va in Giappone)
    const check = checkGp(done.map((x) => x.read.gp ?? null), eventText(event));
    if (!check.ok) {
      const target = check.reason === "other_event" ? eventForGp(check.png, events.rows.filter((e) => e.id !== event.id), eventText) : null;
      setWrongGp({ reads: done, failed, add, check, target });
      return;
    }
    await acceptReads(done, failed, add);
  }

  // Giri della Gara calcolati dal regolamento: giri della gara vera × lunghezza del campionato (50%), per eccesso.
  // Sprint: un terzo dei giri della gara vera (≈100 km, come le Sprint reali), poi la stessa percentuale.
  // I giri scritti a mano in "Giri della gara" vincono sempre (stessa regola di dsp.auto_laps).
  const circuit = circuits.rows.find((x) => x.id === event?.circuit_id);
  const pct = Number(champs.rows.find((c) => c.id === s.season?.championship_id)?.race_length_pct ?? 50);
  const realLaps = circuit?.race_laps ? (kind === "sprint" ? Math.round(Number(circuit.race_laps) / 3) : Number(circuit.race_laps)) : null;
  const autoLaps = realLaps ? Math.ceil((realLaps * pct) / 100) : null;
  const totalLaps = num(String(meta.total_laps ?? "")) ?? autoLaps;

  // Titolo, circuito e paese della gara: servono a riconoscere il GP
  function eventText(e: Row): string {
    const c = circuits.rows.find((x) => x.id === e.circuit_id);
    return [e.title, c?.name, c?.country].filter(Boolean).join(" ");
  }

  async function acceptReads(done: PngRead[], failed: string[], add: boolean) {
    setWrongGp(null);
    if (!session) { const ss = await createSession(false); if (!ss) return; }
    setReads(done);
    applyReads(done, failed, add);
  }

  function dropWrongGp() {
    if (!wrongGp) return;
    const keep = new Set(reads.map((x) => x.url));
    wrongGp.reads.forEach((x) => { if (!keep.has(x.url)) URL.revokeObjectURL(x.url); });
    setWrongGp(null);
  }

  function goToRightEvent() {
    if (!wrongGp?.target) return;
    const fresh = wrongGp.reads.filter((x) => !reads.some((r) => r.url === x.url));
    setCarry({ eventId: String(wrongGp.target.id), reads: fresh, failed: wrongGp.failed });
    setWrongGp(null);
    setEventId(String(wrongGp.target.id));
  }
  useEffect(() => {
    if (!carry || carry.eventId !== eventId || loadedKey !== `${eventId}:${kind}`) return;
    const c = carry;
    setCarry(null);
    void acceptReads(c.reads, c.failed, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carry, eventId, kind, loadedKey]);

  // Toglie un PNG caricato per sbaglio: la tabella si ricalcola con gli altri,
  // oppure torna com'era salvata se non ne resta nessuno
  function removeRead(i: number) {
    const gone = reads[i];
    const rest = reads.filter((_, k) => k !== i);
    URL.revokeObjectURL(gone.url);
    setReads(rest);
    if (rest.length) applyReads(rest, [], false);
    else void load().then(() => setMsg({ ok: true, text: `Tolto ${gone.name}: la tabella è tornata com'era salvata.` }));
  }

  // Android: quali PNG ha letto l'IA (prima lettura) e se a un certo punto si è passati al telefono
  function aiSummary(all: PngRead[]): string[] {
    const byAi = all.filter((x) => x.read.aiModel);
    const models = [...new Set(byAi.map((x) => x.read.aiModel))].join(", ");
    return [byAi.length ? `Letti con l'IA (${models}): ${byAi.length} PNG su ${all.length}. Controlla con le immagini.` : "", aiFallback.current];
  }

  function applyReads(all: PngRead[], failed: string[], added: boolean) {
    const r = mergeReads(all.map((x) => x.read), { fastestTopN: kind === "race" ? flTopN : null });
    const driverCands = driverCandidates(drivers.rows, aliases.rows);
    // solo la schermata delle qualifiche e/o quella dei premi: si aggiornano pole e pilota del giorno, le righe restano come sono
    if (!r.rows.length && all.some((x) => x.read.kind === "qualifying" || x.read.kind === "awards")) {
      const inRace = lines.filter((l) => l.driver_id);
      const texts: string[] = [];
      let ok = !r.notes.length;
      if (all.some((x) => x.read.kind === "qualifying")) {
        const pickPole = inRace.length ? footerPicker(inRace, driverCands) : footerPicker(driverCands.map((c) => ({ ...emptyLine(), driver_id: c.value })), driverCands);
        const id = pickPole(r.pole?.name);
        if (id) setMeta((m) => ({ ...m, pole_driver_id: id, pole_time: r.pole?.time || m.pole_time || "" }));
        texts.push(id ? `Pole dalle qualifiche: ${driverName(id)}${r.pole?.time ? ` in ${r.pole.time}` : ""}.` : `Pole non riconosciuta${r.pole?.name ? ` ("${r.pole.name}")` : ""}: sceglila a mano.`);
        ok = ok && !!id;
      }
      const a = applyAwards(r, inRace, driverCands, meta.fastest_lap_driver_id ?? "");
      texts.push(...a.texts);
      ok = ok && a.ok;
      setMsg({ ok, text: [...aiSummary(all), ...texts, ...(r.info ?? []), ...r.notes, failed.length ? `Non letti: ${failed.join(" ")}` : "", "Controlla e premi Salva risultato."].filter(Boolean).join(" ") });
      return;
    }
    const { lines: read, skipped } = ocrRowsToLines(r.rows, driverCands, teamCandidates(teams.rows), (id) => roleOf(id).role);
    const pick = footerPicker(read, driverCands);
    // controllo presenze: gli ufficiali iscritti che non sono nel PNG vanno in fondo come DNP
    const absent = event ? findAbsent(read, entries.rows, availability.rows, String(event.starts_on)) : [];
    const withTeams = fillTeamsFromEntries(read, entries.rows);
    const out = [...withTeams.lines, ...absent.map(absentLine)];
    setLines(out);
    setMeta((m) => ({
      ...m,
      pole_driver_id: pick(r.pole?.name), pole_time: r.pole?.time ?? "",
      fastest_lap_driver_id: kind === "race" ? pick(r.fastestLap?.name) : "", fastest_lap_time: kind === "race" ? r.fastestLap?.time ?? "" : "",
      driver_of_the_race_id: pick(r.driverOfTheRace) || m.driver_of_the_race_id || "",
      // tempo del vincitore solo se c'è la 1ª posizione
      winner_time: r.rows[0] && (r.rows[0].pos ?? 1) === 1 ? out[0]?.gap_text ?? "" : m.winner_time ?? "",
    }));
    const aw = applyAwards(r, out, driverCands, kind === "race" ? pick(r.fastestLap?.name) : "");
    const unknown = out.filter((l) => !l.driver_id).length;
    const catCode = String(cats.rows.find((c) => c.id === cat)?.code ?? "");
    const notes = [
      `Letto ${all.length === 1 ? "il PNG" : `${all.length} PNG`}: ${r.rows.filter((x) => !x.missing).length} piloti.`,
      unknown ? `${unknown} da scegliere a mano (evidenziati).` : "Tutti i piloti riconosciuti.",
      ...aiSummary(all),
      r.kind && r.kind !== kind ? `Attenzione: il PNG sembra una ${r.kind === "sprint" ? "Sprint" : "Gara"}, ma hai selezionato ${kind === "sprint" ? "la Sprint" : "la Gara"}.` : "",
      // il gioco F1 scrive "FORMULA 1" anche quando si corre la F2 DSP: si avvisa solo se il PNG dice F2/F3
      r.series && r.series !== "F1" && catCode && r.series !== catCode.toUpperCase() ? `Attenzione: il PNG è di ${r.series.replace("F", "Formula ")}, ma hai selezionato la categoria ${catCode}.` : "",
      withTeams.filled ? `Scuderia presa dall'iscrizione per ${withTeams.filled} piloti (nel PNG non si leggeva o era diversa).` : "",
      ...rolesSummary(out),
      ...absenceTexts(absent, (id) => String(driverName(id)), unknown, String(event?.starts_on ?? "")),
      ...aw.texts,
      ...(aw.flInfo ? [] : r.info ?? []),
      ...r.notes,
      skipped.length ? `Ignorate righe senza pilota (${skipped.join(", ")}).` : "",
      failed.length ? `Non letti: ${failed.join(" ")}` : "",
      added ? "Le correzioni fatte a mano prima di aggiungere il PNG vanno ricontrollate." : "",
      "Controlla con le immagini e poi premi Salva risultato.",
    ].filter(Boolean).join(" ");
    setMsg({ ok: !unknown && !r.notes.length && !failed.length && aw.ok, text: notes });
  }

  // Schermata dei premi di fine gara: il pilota del giorno si prende da lì (resta modificabile a mano);
  // vittoria e giro più veloce servono da controllo con la classifica. Si cerca tra i piloti della gara, se ci sono.
  function applyAwards(r: MergedRead, ls: Line[], driverCands: ReturnType<typeof driverCandidates>, fastestNow: string): { texts: string[]; ok: boolean; flInfo?: boolean } {
    if (!r.awards) return { texts: [], ok: true };
    const inRace = new Set(ls.map((l) => l.driver_id).filter(Boolean));
    const pool = inRace.size ? driverCands.filter((c) => inRace.has(c.value)) : driverCands;
    const dotd = pickAward(r.awards.dotd, pool);
    const fl = kind === "race" ? pickAward(r.awards.fastest, pool) : "";
    const win = pickAward(r.awards.winner, pool);
    const texts: string[] = [];
    if (dotd) setMeta((m) => ({ ...m, driver_of_the_race_id: dotd }));
    texts.push(dotd ? `Pilota del giorno dalla schermata dei premi: ${driverName(dotd)}.`
      : `Pilota del giorno non riconosciuto${r.awards.dotd[0] ? ` (letto "${r.awards.dotd[0]}")` : ""}: sceglilo a mano con "Modifica" in "Pole, giro veloce, pilota del giorno".`);
    // giro più veloce dai premi (chi l'ha fatto davvero): se è fuori dai primi N o ritirato il punto bonus
    // non va a nessuno (lo calcola il database), e si avvisa una volta sola
    // fuori dai primi N o ritirato: il giro veloce non si segna (né tempo né punto, scelta DSP del 10/12/2026)
    const flIdx = fl ? ls.findIndex((l) => l.driver_id === fl) : -1;
    const flOut = flIdx >= 0 && !fastestLapEligible(flIdx + 1, ls[flIdx].gap_text, kind === "race" ? flTopN : null);
    let flInfo = false;
    if (flOut) {
      flInfo = true;
      setMeta((m) => (m.fastest_lap_driver_id === fl ? { ...m, fastest_lap_driver_id: "", fastest_lap_time: "" } : m));
      texts.push(`Giro più veloce di ${driverName(fl)} (${outLabel(flIdx + 1, ls[flIdx].gap_text)}): ${flTopN ? `fuori dai primi ${flTopN}` : "non classificato"}, il giro veloce non si segna (né tempo né punto bonus).`);
    } else {
      if (fl && !fastestNow) setMeta((m) => (m.fastest_lap_driver_id ? m : { ...m, fastest_lap_driver_id: fl }));
      if (fl && fastestNow && fl !== fastestNow) texts.push(`Attenzione: nei premi il giro più veloce è di ${driverName(fl)}, nella classifica di ${driverName(fastestNow)}. Controlla.`);
    }
    const first = ls.find((l) => l.driver_id)?.driver_id;
    if (win && first && ls.length > 1 && win !== first) texts.push(`Attenzione: nei premi ha vinto ${driverName(win)}, nella classifica è primo ${driverName(first)}. La schermata dei premi è di questa gara?`);
    return { texts, ok: !!dotd, flInfo };
  }

  // Riepilogo dei ruoli riconosciuti in automatico (sostituti e wild card), da controllare prima di salvare
  function rolesSummary(ls: Line[]): string[] {
    const subs: string[] = [], wild: string[] = [], unknown: string[] = [];
    ls.forEach((l) => {
      if (!l.driver_id) return;
      const r = roleOf(l.driver_id);
      const n = String(driverName(l.driver_id));
      if (r.role === "wild_card") wild.push(n);
      else if (r.role === "substitute" && r.unregistered) unknown.push(n);
      else if (r.role === "substitute") subs.push(`${n} (${r.from})`);
    });
    return [
      subs.length ? `Sostituti da un'altra categoria: ${subs.join(", ")}.` : "",
      wild.length ? `Wild card: ${wild.join(", ")}.` : "",
      unknown.length ? `Non iscritti a nessuna categoria, messi come sostituti: ${unknown.join(", ")}. Controlla.` : "",
    ].filter(Boolean);
  }

  async function newDriverFromRead(i: number) {
    const l = lines[i];
    if (!l.read) return;
    // Creato con il nome letto: si può correggere in Piloti > Anagrafica
    const { data, error } = await supabase.from("drivers").insert({ nickname: l.read.trim(), notes: "Creato dalla lettura di un PNG dei risultati: controlla il nickname." }).select("id").single();
    if (error) return setMsg({ ok: false, text: error.message });
    await drivers.reload();
    setLine(i, { driver_id: data.id, read: undefined, role: "substitute" });   // pilota nuovo: non iscritto
  }

  function move(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= lines.length) return;
    const n = [...lines];
    [n[i], n[j]] = [n[j], n[i]];
    setLines(n);
  }
  const setLine = (i: number, patch: Partial<Line>) => setLines(lines.map((l, k) => (k === i ? { ...l, ...patch } : l)));

  async function save(): Promise<boolean> {
    if (!session) return false;
    if (lines.some((l) => !l.driver_id)) { setMsg({ ok: false, text: "Ogni riga deve avere un pilota (o eliminala)." }); return false; }
    setBusy(true);
    setMsg(null);
    try {
      const sm = await supabase.from("sessions").update({
        pole_driver_id: meta.pole_driver_id || null, pole_time: meta.pole_time || null,
        fastest_lap_driver_id: meta.fastest_lap_driver_id || null, fastest_lap_time: meta.fastest_lap_time || null,
        driver_of_the_race_id: meta.driver_of_the_race_id || null, winner_time: meta.winner_time || null, notes: meta.notes || null,
        total_laps: num(String(meta.total_laps ?? "")),
      }).eq("id", session.id).eq("version", session.version).select("id");
      if (sm.error) throw new Error(sm.error.message);
      if (!sm.data?.length) throw new Error("Il risultato è stato modificato da un altro utente: ricarica la pagina.");

      const { data: current } = await supabase.from("results").select("id").eq("session_id", session.id);
      const keep = new Set(lines.filter((l) => l.id).map((l) => l.id));
      const removed = ((current ?? []) as Row[]).filter((r) => !keep.has(r.id)).map((r) => r.id);
      if (removed.length) {
        const d = await supabase.from("results").delete().in("id", removed);
        if (d.error) throw new Error(d.error.message);
      }
      // Ordini temporanei alti per evitare conflitti durante il riordino
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        const g = parseGap(l.gap_text, i === 0);
        const row = {
          session_id: session.id, finish_order: i + 1, driver_id: l.driver_id, team_id: l.team_id || null, role: l.role,
          status: g?.status ?? "classified", gap_ms: g?.gapMs ?? null, laps_behind: g?.lapsBehind ?? 0, gap_text: l.gap_text || null,
          grid: num(l.grid), pits: num(l.pits), game_penalty: l.game_penalty || null, png_points: num(l.png_points), notes: l.notes || null,
          laps_done: num(l.laps ?? ""),
        };
        const r = l.id ? await supabase.from("results").update(row).eq("id", l.id) : await supabase.from("results").insert(row);
        if (r.error) throw new Error(`Riga ${i + 1} (${driverName(l.driver_id)}): ${r.error.message}`);
      }
      // nomi del PNG scelti a mano: la prossima volta il pilota si riconosce da solo
      const learn = aliasesToLearn(lines, drivers.rows, aliases.rows);
      const learned: string[] = [];
      for (const a of learn) {
        const ins = await supabase.from("driver_aliases").insert(a);
        if (!ins.error) learned.push(`"${a.alias}" = ${driverName(a.driver_id)}`);
      }
      // assenze non segnalate entro le 20:00: la sanzione si registra da sola (migrazione 0065)
      let sanctions = "";
      // solo dalla Gara (la Sprint si carica prima: chi manca lì può ancora correre la Gara)
      if (event && kind === "race" && lines.some((l) => parseGap(l.gap_text, false)?.status === "dnp")) {
        const { data: sx, error: se } = await supabase.rpc("absence_auto_sanctions", { p_event: event.id });
        const list = (sx ?? []) as Row[];
        if (se) sanctions = ` Sanzioni per le assenze non registrate (${se.message}): confermale in Race Control → Assenze.`;
        else if (list.length) sanctions = ` Sanzioni registrate in automatico per assenza non segnalata: ${list.map((x) => `${x.nickname} (-${x.licence_points} patente${x.back_of_grid_next ? ", ultima posizione al prossimo GP" : ""})`).join(", ")}. Si annullano da Penalità.`;
      }
      await load();
      setMsg({ ok: true, text: `Risultato salvato. Classifica ricalcolata.${sanctions}${learned.length ? ` Ricordati i nomi del gioco: ${learned.join(", ")}.` : ""}` });
      return true;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  // Provvisorio / ufficiale: cambia solo lo stato. Le righe in modifica (PNG letti, correzioni) restano;
  // per "Rendi ufficiale" con modifiche non salvate si salva prima (prima la tabella si ricaricava e le perdeva).
  async function setOfficial(v: boolean) {
    if (!session) return;
    if (v && dirty) { if (!(await save())) return; }
    const r = await supabase.from("sessions").update({ status: v ? "official" : "provisional" }).eq("id", session.id).select("*").single();
    if (r.error) return setMsg({ ok: false, text: r.error.message });
    setSession(r.data as Row);
    const { data: cl } = await supabase.rpc("session_classification", { p_session: session.id });
    setClassif((cl ?? []) as Row[]);
    if (!v && dirty) setMsg({ ok: false, text: "Risultato riportato a provvisorio. Le modifiche non sono ancora salvate: premi Salva risultato." });
    if (v && autoDiscord && (resultChannels.length || standingsChannels.length)) await publishOfficial(session.id as string);
  }

  // Punti ridotti per tutta la sessione (gara accorciata ecc.): 100%, 75% o 50%, con i decimali
  // La conferma è una finestra dell'app (window.confirm nell'app Windows/Android non è affidabile) e dopo il
  // cambio si ricarica solo la classifica: le righe in modifica (PNG letti, correzioni a mano) restano come sono.
  const [factorAsk, setFactorAsk] = useState<number | null>(null);
  async function setFactor(f: number) {
    setFactorAsk(null);
    if (!session || Number(session.points_factor ?? 1) === f) return;
    const label = POINTS_FACTORS.find((x) => x.value === f)?.label ?? `${f * 100}%`;
    const r = await supabase.from("sessions").update({ points_factor: f }).eq("id", session.id).select("*").single();
    if (r.error) return setMsg({ ok: false, text: r.error.message });
    setSession(r.data as Row);
    const { data: cl } = await supabase.rpc("session_classification", { p_session: session.id });
    setClassif((cl ?? []) as Row[]);
    setMsg({ ok: true, text: f === 1 ? "Punti pieni ripristinati." : `${label} applicato: i punti (anche pole e giro veloce) sono ridotti, con i decimali. Le penalità in punti dei giudici restano intere.` });
  }

  async function publishOfficial(sessionId: string) {
    const catRow = cats.rows.find((c) => c.id === cat);
    const ctx = { seasonId: s.seasonId, categoryId: cat, catCode: (catRow?.code as string) ?? "", sessionId,
      label: `${s.options.find((o) => o.value === s.seasonId)?.label ?? ""} · ${catRow?.name ?? ""}` };
    const logo = catRow?.logo_key ? CATEGORY_LOGOS[catRow.logo_key as string] : undefined;
    const jobs: [TableKind, string[]][] = [["race", resultChannels], ["drivers", standingsChannels], ["teams", standingsChannels]];
    const ok: string[] = [], failed: string[] = [];
    setMsg({ ok: true, text: "Risultato ufficiale. Pubblicazione su Discord in corso…" });
    for (const [k, chans] of jobs) {
      if (!chans.length) continue;
      try {
        const t = await buildTable(k, ctx);
        if (!t || !t.rows.length) continue;
        const r = await publishTable(chans, t, defaultMessage(t), logo);
        if (r.ok.length) ok.push(t.title);
        failed.push(...r.failed);
      } catch (e) { failed.push(e instanceof Error ? e.message : String(e)); }
    }
    setMsg(failed.length
      ? { ok: false, text: `Risultato ufficiale. Discord: pubblicati ${ok.length}, non riusciti: ${failed.join(" · ")}` }
      : { ok: true, text: `Risultato ufficiale e pubblicato su Discord: ${ok.join(", ")}.` });
  }

  const [metaOpen, setMetaOpen] = useState(false);
  const [adjOpen, setAdjOpen] = useState(false);
  async function addAdj() {
    if (!adjForm.result_id) return setMsg({ ok: false, text: "Scegli il pilota a cui si riferisce la decisione." });
    const row = {
      result_id: adjForm.result_id, kind: adjForm.kind, reason: adjForm.reason || null,
      seconds: adjForm.kind === "time_penalty" ? num(String(adjForm.seconds)) : null,
      points: adjForm.kind === "points" ? num(String(adjForm.points)) : null,
    };
    if (row.kind === "time_penalty" && row.seconds === null) return setMsg({ ok: false, text: "Indica i secondi." });
    if (row.kind === "points" && row.points === null) return setMsg({ ok: false, text: "Indica i punti (negativi per toglierli)." });
    const r = await supabase.from("result_adjustments").insert(row);
    if (r.error) return setMsg({ ok: false, text: r.error.message });
    setAdjForm({ result_id: "", kind: "time_penalty", seconds: "", points: "", reason: "" });
    setAdjOpen(false);
    await load();
  }
  async function toggleAdj(a: Row) {
    const r = await supabase.from("result_adjustments").update({ active: !a.active }).eq("id", a.id).select("id");
    if (r.error) return setMsg({ ok: false, text: r.error.message });
    await load();
  }

  const mismatch = classif.filter((c) => c.png_points !== null && c.png_points !== c.points && c.adjustment_points === 0 && c.penalty_seconds === 0 && c.status !== "dsq");
  const lineOptions = lines.map((l) => ({ id: l.id, name: driverName(l.driver_id) })).filter((x) => x.id);

  return (
    <>
      <h2>Risultati di gara{game ? ` – ${game.name}` : ""}</h2>
      <div className="filters filters-2">
        <label>Stagione
          <select value={s.seasonId} onChange={(e) => s.setSeasonId(e.target.value)}>
            {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label>Gara
          <select value={`${eventId}|${kind}`} onChange={(e) => {
            const [id, k] = e.target.value.split("|");
            setEventId(id); setKind(k === "sprint" ? "sprint" : "race"); setReads([]);
          }}>
            {events.rows.length === 0 && <option value="|race">— nessuna gara —</option>}
            {events.rows.flatMap((e) => {
              const base = `R${e.round_number ?? "?"} · ${e.title} · ${itDate(e.starts_on)}`;
              return e.has_sprint
                ? [<option key={`${e.id}s`} value={`${e.id}|sprint`}>{base} · Sprint</option>, <option key={`${e.id}r`} value={`${e.id}|race`}>{base} · Gara</option>]
                : [<option key={e.id} value={`${e.id}|race`}>{base}</option>];
            })}
          </select>
        </label>
      </div>
      <div className="pills pills-fill" role="group" aria-label="Categoria">
        {cats.rows.map((c) => (
          <button key={c.id} className={cat === c.id ? "active" : ""} aria-pressed={cat === c.id} onClick={() => setCategoryId(c.id)}>{c.code}</button>
        ))}
      </div>

      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
      {wrongGp && event && (
        <div className="card" role="alert" style={{ borderColor: "var(--danger, #d33)" }}>
          <p className="alert" style={{ marginTop: 0 }}>
            {wrongGp.check.reason === "other_event"
              ? `Questi PNG sono del GP ${gpLabel(wrongGp.check.png)}, ma hai scelto ${event.title}. Non è stato caricato niente.`
              : `I PNG sono di gare diverse (${wrongGp.check.pngs.map(gpLabel).join(" e ")}): carica solo quelli della stessa gara. Non è stato caricato niente.`}
          </p>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            {wrongGp.target && <button className="btn primary" onClick={goToRightEvent}>Vai a {String(wrongGp.target.title)} (round {String(wrongGp.target.round_number ?? "?")}) e usa questi PNG</button>}
            <button className="btn" onClick={dropWrongGp}>Annulla</button>
            <button className="btn" onClick={() => void acceptReads(wrongGp.reads, wrongGp.failed, wrongGp.add)}>Usa comunque per {event.title}</button>
          </div>
          <p className="small-note">«Usa comunque» solo se il nome della gara letto dal PNG è sbagliato.</p>
        </div>
      )}

      {event && canEdit && (
        <div className="card">
          <div className="row between" style={{ flexWrap: "wrap" }}>
            <div>
              <strong>Carica il PNG del risultato</strong>
              <HowTo style={{ margin: "4px 0 0" }}>
                La schermata dei risultati del gioco: l'app legge posizioni, piloti, team, griglia, soste, distacchi, punti, pole (chi partiva 1°) e giro veloce (il tempo in viola).
                Con più piloti di quelli visibili servono due PNG: scegli entrambi insieme, oppure aggiungi il secondo dopo; le righe ripetute si contano una volta sola.
                Nel distacco va sempre il tempo, mai la penalità: se il gioco mostra la penalità al posto del tempo (x1 (+3 sec.)) il distacco si prende dall'altro PNG
                (il tempo del gioco comprende già la penalità); se manca, aggiungi uno screenshot della stessa schermata fatto qualche secondo dopo o scrivilo a mano.
                Per il tempo della pole aggiungi lo screenshot di fine qualifiche (con la 1ª posizione in cima): pole e tempo si prendono da lì.
                Per il pilota del giorno aggiungi lo screenshot dei premi di fine gara (Vittoria, Giro più veloce, Pilota del giorno…): il nome si prende dal riquadro "Pilota del giorno"
                e si può sempre cambiare a mano con "Modifica" in "Pole, giro veloce, pilota del giorno".
                Poi controlli e premi Salva: nulla viene salvato prima.
              </HowTo>
            </div>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <label className="btn primary" style={{ display: "inline-flex", alignItems: "center", margin: 0, color: "var(--on-accent)" }}>
                {ocr ? `Lettura${ocr.files > 1 ? ` ${ocr.file}/${ocr.files}` : ""}… ${Math.round((ocr.done / Math.max(1, ocr.total)) * 100)}%` : "Scegli PNG"}
                <input type="file" accept="image/png,image/jpeg,image/webp" multiple style={{ display: "none" }} disabled={!!ocr}
                  onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void importPngs(f, false); }} />
              </label>
              {reads.length > 0 && !ocr && (
                <label className="btn" style={{ display: "inline-flex", alignItems: "center", margin: 0 }}>
                  Aggiungi un altro PNG
                  <input type="file" accept="image/png,image/jpeg,image/webp" multiple style={{ display: "none" }}
                    onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void importPngs(f, true); }} />
                </label>
              )}
            </div>
          </div>
          <label className="check" style={{ marginTop: 8 }}>
            <input type="checkbox" checked={useAi} disabled={!!ocr} onChange={(e) => toggleAi(e.target.checked)} /> Controllo con l'IA (secondo lettore)
          </label>
          <p className="small-note">{useAi
            ? (IS_ANDROID
              ? "Sul telefono i PNG li legge prima l'IA (Groq), molto più veloce della lettura sul dispositivo; se l'IA non risponde si legge sul telefono. I controlli (griglia, distacchi, piloti iscritti) restano gli stessi. Le immagini non vengono salvate."
              : "Se la lettura sul dispositivo ha dubbi (caselle vuote, distacchi fuori ordine, righe perse), la tabella viene inviata all'IA (Groq) e le due letture si confrontano: dove non coincidono compare un avviso. Le immagini non vengono salvate.")
            : "Solo lettura sul dispositivo: nessuna immagine esce dall'app."}</p>
          {ocr && ocr.done === 0 && <p className="small-note">La prima lettura prepara il riconoscimento del testo: può richiedere qualche secondo in più.</p>}
        </div>
      )}

      {reads.length > 0 && session && (
        <details className="card" open>
          <summary style={{ cursor: "pointer" }}>{reads.length === 1 ? "Immagine caricata (per il controllo)" : `Immagini caricate (${reads.length}) (per il controllo)`}</summary>
          {reads.map((x, i) => (
            <div key={x.url} style={{ marginTop: 10 }}>
              <div className="row" style={{ gap: 8, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
                <span className="small-note" style={{ wordBreak: "break-all" }}>{x.name}{x.read.gp ? ` · GP ${gpLabel(x.read.gp)}` : ""}</span>
                <button className="btn" disabled={!!ocr} onClick={() => removeRead(i)} title="Toglie questa immagine e rilegge la tabella con le altre">Togli questo PNG</button>
              </div>
              <img src={x.url} alt={`PNG del risultato: ${x.name}`} style={{ width: "100%", marginTop: 6, borderRadius: 8 }} />
            </div>
          ))}
        </details>
      )}

      {event && !session && (
        <div className="card">
          <p>Nessun risultato caricato per {kind === "sprint" ? "la Sprint" : "la Gara"} di {event.title}.</p>
          <p className="small-note">In alternativa al PNG: parti con tutti gli iscritti della categoria, li metti nell'ordine d'arrivo e completi i distacchi a mano.</p>
          {can("results", "create") && <button className="btn primary" disabled={busy} onClick={() => void createSession()}>Inserisci a mano</button>}
        </div>
      )}

      {session && (
        <>
          <div className="card session-bar">
            <div className="session-state">
              <span className={`badge${official ? " on" : ""}`}>{official ? "Ufficiale" : "Provvisorio"}</span>
              <span className="muted small">{kind === "sprint" ? "Sprint" : "Gara"} · {event ? `R${event.round_number ?? "?"} ${event.title}` : ""}</span>
            </div>
            {can("results", "approve") && (
              <div className="row" style={{ flexWrap: "wrap" }}>
                {!official && (resultChannels.length > 0 || standingsChannels.length > 0) && (
                  <label className="check"><input type="checkbox" checked={autoDiscord} onChange={(e) => setAutoDiscord(e.target.checked)} /> Pubblica su Discord risultato e classifiche</label>
                )}
                {official && can("exports", "create") && (resultChannels.length > 0 || standingsChannels.length > 0) && (
                  <button className="btn" onClick={() => void publishOfficial(session.id as string)}>Ripubblica su Discord</button>
                )}
                <button className="btn" onClick={() => void setOfficial(!official)}>{official ? "Riporta a provvisorio" : "Rendi ufficiale"}</button>
                {canEdit && dirty && <span role="status" style={{ alignSelf: "center" }}><Badge tone="warning" dot>Modifiche non salvate</Badge></span>}
                {canEdit && <button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? "Salvataggio…" : "Salva risultato"}</button>}
              </div>
            )}
          </div>

          <section className="crud">
            <div className="row between"><h3>Ordine d'arrivo <span className="muted count">come nel PNG · {lines.length} righe</span></h3>
              {canEdit && <button className="btn small" onClick={() => setLines([...lines, emptyLine()])}>+ Aggiungi riga</button>}
            </div>
            {warnings.length > 0 && <div className="warn"><strong>Avvisi (non bloccanti):</strong><ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>}
            <div className="card table-wrap edit-table">
              <table>
                <thead><tr><th>#</th><th>Pilota</th><th>Team</th><th>Titolo</th><th>Distacco</th><th>Griglia</th><th>Pit</th><th>Pen. gioco</th><th>Punti PNG</th><th title="Giri completati: vuoto = calcolati dai giri della gara (scrivili per i ritirati)">Giri</th><th></th></tr></thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={l.id ?? `n${i}`}>
                      <td><strong>{i + 1}</strong></td>
                      <td>
                        <select value={l.driver_id} disabled={!canEdit} style={!l.driver_id ? { borderColor: "var(--danger)" } : undefined} onChange={(e) => {
                          const en = entries.rows.find((x) => x.driver_id === e.target.value);
                          const v = e.target.value;
                          const patch = { driver_id: v, team_id: l.team_id || en?.team_id || "", read: undefined, ...(v ? { role: roleOf(v).role } : {}) };
                          // era tra gli assenti aggiunti come DNP (riga nuova, non salvata): quella riga si toglie
                          setLines(lines.map((x, k) => (k === i ? { ...x, ...patch } : x))
                            .filter((x, k) => !(k !== i && v && x.driver_id === v && !x.id && x.gap_text === "DNP")));
                        }}>
                          <option value="">—</option>
                          {drivers.rows.map((d) => <option key={d.id} value={d.id}>{d.nickname}</option>)}
                        </select>
                        {l.read && !l.driver_id && (
                          <div className="small-note" style={{ margin: "4px 0 0" }}>
                            Letto: <strong>{l.read}</strong>
                            {can("drivers", "create") && <button className="link" onClick={() => void newDriverFromRead(i)}>crea nuovo pilota</button>}
                          </div>
                        )}
                      </td>
                      <td>
                        <select value={l.team_id} disabled={!canEdit} onChange={(e) => setLine(i, { team_id: e.target.value })}>
                          <option value="">—</option>
                          {teams.rows.map((t) => <option key={t.id} value={t.id}>{t.short_name ?? t.name}</option>)}
                        </select>
                      </td>
                      <td>
                        <select value={l.role} disabled={!canEdit} onChange={(e) => setLine(i, { role: e.target.value })}>
                          {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                        </select>
                      </td>
                      <td><input className="in-gap" value={l.gap_text} disabled={!canEdit} placeholder={i === 0 ? "45:33,511" : "+6,348"} onChange={(e) => setLine(i, { gap_text: e.target.value })} /></td>
                      <td><input className="in-num" value={l.grid} disabled={!canEdit} onChange={(e) => setLine(i, { grid: e.target.value })} /></td>
                      <td><input className="in-num" value={l.pits} disabled={!canEdit} onChange={(e) => setLine(i, { pits: e.target.value })} /></td>
                      <td><input className="in-pen" value={l.game_penalty} disabled={!canEdit} placeholder="+5 Sec" onChange={(e) => setLine(i, { game_penalty: e.target.value })} /></td>
                      <td><input className="in-num" value={l.png_points} disabled={!canEdit} onChange={(e) => setLine(i, { png_points: e.target.value })} /></td>
                      <td><input className="in-num" value={l.laps ?? ""} disabled={!canEdit} aria-label="Giri completati"
                        placeholder={(() => { const g = parseGap(l.gap_text, i === 0); const t = totalLaps; return t && (g?.status ?? "classified") === "classified" ? String(Math.max(t - (g?.lapsBehind ?? 0), 0)) : ""; })()}
                        onChange={(e) => setLine(i, { laps: e.target.value })} /></td>
                      <td className="actions">
                        {canEdit && <>
                          <button className="btn small" aria-label="Sposta su" onClick={() => move(i, -1)}>↑</button>
                          <button className="btn small" aria-label="Sposta giù" onClick={() => move(i, 1)}>↓</button>
                          <button className="btn small danger" onClick={() => setLines(lines.filter((_, k) => k !== i))}>Togli</button>
                        </>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="crud">
            <div className="row between"><h3>Pole, giro veloce, pilota del giorno, giri</h3>
              {canEdit && <button className="btn small" onClick={() => setMetaOpen(true)}>Modifica</button>}</div>
            <div className="card form-card">
              <dl className="kv meta-kv">
                <dt>Pole position</dt><dd>{meta.pole_driver_id ? driverName(meta.pole_driver_id) : "—"}{meta.pole_time ? ` · ${meta.pole_time}` : ""}</dd>
                {kind === "race" && <><dt>Giro veloce</dt><dd>{meta.fastest_lap_driver_id ? driverName(meta.fastest_lap_driver_id) : "—"}{meta.fastest_lap_time ? ` · ${meta.fastest_lap_time}` : ""}</dd></>}
                <dt>Driver of the Race</dt><dd>{meta.driver_of_the_race_id ? driverName(meta.driver_of_the_race_id) : "—"}</dd>
                <dt>Tempo del vincitore</dt><dd>{meta.winner_time || "—"}</dd>
                <dt>Giri della gara</dt><dd>{meta.total_laps || (autoLaps
                  ? <>{autoLaps} <span className="muted">{kind === "sprint" ? `(automatici: ${pct}% dei ${realLaps} giri della Sprint vera)` : `(automatici: ${pct}% dei ${realLaps} giri della gara vera)`}</span></>
                  : <span className="muted">non indicati (servono per le statistiche dei giri)</span>)}</dd>
              </dl>
            </div>
            {metaOpen && (
              <Modal kicker="Modifica" title="Pole, giro veloce, pilota del giorno, giri" busy={busy} onClose={() => setMetaOpen(false)}
                footer={<>
                  <button className="btn" disabled={busy} onClick={() => setMetaOpen(false)}>Chiudi</button>
                  <button className="btn primary" disabled={busy} onClick={() => void save().then(() => setMetaOpen(false))}>{busy ? "Salvataggio…" : "Salva risultato"}</button>
                </>}>
            <div className="form-grid">
              <label>Pole position
                <select value={meta.pole_driver_id ?? ""} disabled={!canEdit} onChange={(e) => setMeta({ ...meta, pole_driver_id: e.target.value })}>
                  <option value="">—</option>
                  {lines.map((l) => <option key={l.driver_id} value={l.driver_id}>{driverName(l.driver_id)}</option>)}
                </select>
              </label>
              <label>Tempo pole<input value={meta.pole_time ?? ""} disabled={!canEdit} onChange={(e) => setMeta({ ...meta, pole_time: e.target.value })} /></label>
              {kind === "race" && <>
                <label>Giro veloce
                  <select value={meta.fastest_lap_driver_id ?? ""} disabled={!canEdit} onChange={(e) => setMeta({ ...meta, fastest_lap_driver_id: e.target.value })}>
                    <option value="">—</option>
                    {lines.map((l) => <option key={l.driver_id} value={l.driver_id}>{driverName(l.driver_id)}</option>)}
                  </select>
                </label>
                <label>Tempo giro veloce<input value={meta.fastest_lap_time ?? ""} disabled={!canEdit} onChange={(e) => setMeta({ ...meta, fastest_lap_time: e.target.value })} /></label>
              </>}
              <label>Driver of the Race
                <select value={meta.driver_of_the_race_id ?? ""} disabled={!canEdit} onChange={(e) => setMeta({ ...meta, driver_of_the_race_id: e.target.value })}>
                  <option value="">—</option>
                  {lines.map((l) => <option key={l.driver_id} value={l.driver_id}>{driverName(l.driver_id)}</option>)}
                </select>
              </label>
              <label>Tempo del vincitore<input value={meta.winner_time ?? ""} disabled={!canEdit} onChange={(e) => setMeta({ ...meta, winner_time: e.target.value })} /></label>
              <label>Giri della gara<input type="number" min={1} max={500} inputMode="numeric" value={meta.total_laps ?? ""} placeholder={autoLaps ? String(autoLaps) : ""} disabled={!canEdit} onChange={(e) => setMeta({ ...meta, total_laps: e.target.value })} />
                <span className="field-hint">{autoLaps ? `Vuoto = ${autoLaps} giri, calcolati dal regolamento (${pct}% della gara vera). Scrivili solo se la gara è stata diversa. ` : "Servono per i giri completati nelle statistiche. "}Ogni pilota: giri della gara meno i giri di ritardo; per i ritirati scrivili nella colonna "Giri".</span></label>
            </div>
                {msg && !msg.ok && <p className="alert">{msg.text}</p>}
              </Modal>
            )}
          </section>

          <section className="crud">
            <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
              <h3>Classifica calcolata <span className="muted count">{classif.length} piloti</span></h3>
              <div className="pills" role="group" aria-label="Punti della sessione">
                {POINTS_FACTORS.map((f) => (
                  <button key={f.value} className={Number(session.points_factor ?? 1) === f.value ? "active" : ""} disabled={!canEdit}
                    title={f.value === 1 ? "Punti normali" : `Tutti i piloti prendono il ${f.value * 100}% dei punti`}
                    onClick={() => { if (Number(session.points_factor ?? 1) !== f.value) setFactorAsk(f.value); }}>
                    {f.value === 1 ? "Punti pieni" : `${f.value * 100}%`}
                  </button>
                ))}
              </div>
            </div>
            {factorAsk !== null && (
              <ConfirmModal title={`${POINTS_FACTORS.find((x) => x.value === factorAsk)?.label ?? ""} per tutti?`} danger={false} confirmLabel="Applica"
                text={`Vale per tutti i piloti di questa ${kind === "sprint" ? "Sprint" : "Gara"} (anche pole e giro veloce). I punti in classifica cambiano subito.`}
                onConfirm={() => void setFactor(factorAsk)} onClose={() => setFactorAsk(null)} />
            )}
            {Number(session.points_factor ?? 1) !== 1 && <p className="small-note">Questa sessione assegna il {Number(session.points_factor) * 100}% dei punti a tutti (anche pole e giro veloce).</p>}
            {mismatch.length > 0 && (
              <div className="warn"><strong>Punti diversi dal PNG:</strong><ul>{mismatch.map((m) => <li key={m.result_id}>{driverName(m.driver_id)}: calcolati {fmtPts(m.points)}, nel PNG {m.png_points}</li>)}</ul></div>
            )}
            <div className="card table-wrap">
              <table>
                <thead><tr><th>Pos.</th><th>Pilota</th><th>Titolo</th><th>Stato</th><th>Pen. giudici</th><th className="num">Punti</th></tr></thead>
                <tbody>
                  {classif.map((c) => (
                    <tr key={c.result_id}>
                      <td><strong>{c.final_position ?? "—"}</strong></td>
                      <td><DriverTag name={driverName(c.driver_id)} color={team(c.team_id)?.color} /></td>
                      <td>{ROLES.find((r) => r.value === c.role)?.label}</td>
                      <td>{STATUSES.find((x) => x.value === c.status)?.label}</td>
                      <td>{c.penalty_seconds || c.adjustment_points ? <span className="pen-list">
                        {c.penalty_seconds ? <span className="pen-chip">+{c.penalty_seconds} s</span> : null}
                        {c.adjustment_points ? <span className="pen-chip pts">{c.adjustment_points > 0 ? "+" : ""}{c.adjustment_points} pt</span> : null}
                      </span> : <span className="muted">—</span>}</td>
                      <td className="num"><strong>{fmtPts(c.points)}</strong>{Number(c.bonus_points) ? <span className="muted"> (+{fmtPts(c.bonus_points)} bonus)</span> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="crud">
            <div className="row between"><h3>Decisioni dei giudici <span className="muted count">{adjs.length}</span></h3>
              {can("penalties", "create") && lineOptions.length > 0 && <button className="btn primary small" onClick={() => { setMsg(null); setAdjOpen(true); }}>+ Nuova decisione</button>}</div>
            <p className="small-note">Non cambiano il risultato caricato: la classifica si ricalcola da sola. Una decisione annullata (es. ricorso accolto) resta nello storico.</p>
            <div className="card table-wrap">
              <table>
                <thead><tr><th>Pilota</th><th>Decisione</th><th>Motivo</th><th>Stato</th><th></th></tr></thead>
                <tbody>
                  {adjs.map((a) => {
                    const l = lines.find((x) => x.id === a.result_id);
                    return (
                      <tr key={a.id}>
                        <td>{l ? driverName(l.driver_id) : "?"}</td>
                        <td>{a.kind === "time_penalty" ? `+${a.seconds} s` : a.kind === "points" ? `${a.points > 0 ? "+" : ""}${a.points} punti` : "Squalifica"}</td>
                        <td className="clip">{a.reason ?? "—"}</td>
                        <td><span className={`badge${a.active ? " on" : ""}`}>{a.active ? "Attiva" : "Annullata"}</span></td>
                        <td className="actions">{can("penalties", "update") && <button className="btn small" onClick={() => void toggleAdj(a)}>{a.active ? "Annulla" : "Riattiva"}</button>}</td>
                      </tr>
                    );
                  })}
                  {adjs.length === 0 && <tr><td colSpan={5} className="muted">Nessuna decisione.</td></tr>}
                </tbody>
              </table>
            </div>
            {adjOpen && (
              <Modal kicker="Nuova" title="Decisione dei giudici" onClose={() => setAdjOpen(false)}
                footer={<><button className="btn" onClick={() => setAdjOpen(false)}>Annulla</button><button className="btn primary" onClick={() => void addAdj()}>Aggiungi decisione</button></>}>
              <div className="form-grid">
                <label>Pilota
                  <select value={adjForm.result_id} onChange={(e) => setAdjForm({ ...adjForm, result_id: e.target.value })}>
                    <option value="">—</option>
                    {lineOptions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </label>
                <label>Decisione
                  <select value={adjForm.kind} onChange={(e) => setAdjForm({ ...adjForm, kind: e.target.value })}>
                    {ADJ.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
                  </select>
                </label>
                {adjForm.kind === "time_penalty" && <label>Secondi<input type="number" value={adjForm.seconds} onChange={(e) => setAdjForm({ ...adjForm, seconds: e.target.value })} /></label>}
                {adjForm.kind === "points" && <label>Punti (negativi per toglierli)<input type="number" value={adjForm.points} onChange={(e) => setAdjForm({ ...adjForm, points: e.target.value })} /></label>}
                <label className="wide">Motivo<textarea rows={2} value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} /></label>
              </div>
              {msg && !msg.ok && <p className="alert">{msg.text}</p>}
              </Modal>
            )}
          </section>
        </>
      )}
    </>
  );
}
