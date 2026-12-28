// Dati FINTI per il controllo automatico delle pagine (nessun dato reale, nessun collegamento al database).
// I nomi sono lunghi come quelli veri, per scoprire testi tagliati e tabelle che escono dallo schermo.
// makeData("staff" | "pilota") restituisce le tabelle (DB) e le funzioni del database (RPC) simulate.
function makeData(who) {
  // ---------------------------------------------------------------- dati di prova (nomi lunghi come quelli veri)
  const nick = ["T Rossi FAKE","PROVA_PILOTA01","TST zFulmine99","TST LAMPO77","TST Nebbia","TST GIOVANNINO","tst_pilotaprova","TST MrProva42","HW_t3stpilot","PilotaFinto123","TST ANDREA","Provolone","BIANCHI_TST","PROVAPROVA1111","Collaudo00","TSTGlacier22","Finto_mann0","TST Dado","TST Scintilla","VERDIAL","Sostituto non identificato (Aston Martin)","OD xFinto17"];
  const teamsRaw = ["Mercedes-AMG Petronas F1 Team|#27F4D2","Oracle Red Bull Racing|#3671C6","McLaren Mastercard F1 Team|#FF8000","Scuderia Ferrari HP|#E8002D","MoneyGram Haas F1 Team|#B6BABD","Atlassian Williams Racing|#64C4FF","Visa Cash App Racing Bulls|#6692FF","Aston Martin Aramco F1 Team|#229971","Audi Revolut F1 Team|#BB0A30","BWT Alpine F1 Team|#0093CC","Cadillac Formula 1 Team|#909090"];
  const teams = teamsRaw.map((t, i) => { const [name, color] = t.split('|'); return { id: 't' + i, game_id: 'g1', name, short_name: name.split(' ')[0], color }; });
  const drivers = nick.map((n, i) => ({ id: 'd' + i, nickname: n, active: i < 20, platform: 'PC', licence_points: 5 - (i % 4), discord_username: n.toLowerCase().replace(/\s/g, ''), games: ['f1'] }));
  const cats = [{ id: 'cat1', championship_id: 'c1', code: 'F1', name: 'Formula 1', sort_order: 1, logo_key: null }, { id: 'cat2', championship_id: 'c1', code: 'F2', name: 'Formula 2', sort_order: 2, logo_key: null }];
  const circuits = ['Bahrain', 'Arabia Saudita', 'Australia', 'Giappone', 'Cina', 'Miami', 'Emilia Romagna', 'Monaco', 'Canada', 'Spagna', 'Austria', 'Gran Bretagna'];
  const events = []; cats.forEach((c, ci) => circuits.forEach((t, i) => events.push({ id: `e${ci}_${i}`, season_id: 's1', category_id: c.id, kind: 'race', title: `Gran Premio ${t}`, round_number: i + 1,
    starts_on: `2026-${String(9 + Math.floor(i / 4)).padStart(2, '0')}-${String(1 + (i % 4) * 7).padStart(2, '0')}`, start_time: '21:30', status: i < 7 ? 'completed' : 'scheduled', has_sprint: i % 3 === 0, circuit_id: null, notes: null })));
  const entries = drivers.slice(0, 20).map((d, i) => ({ id: 'en' + i, season_id: 's1', category_id: i < 14 ? 'cat1' : 'cat2', driver_id: d.id, team_id: teams[i % 11].id, role: i === 12 ? 'wild_card' : 'official', status: 'active', race_number: [7, 75, 25, 92, 44, 16, 1, 63, 81, 23, 4, 55, 10, 22, 31, 14, 3, 11, 27, 18][i] }));
  const sessions = events.filter((e) => e.status === 'completed').map((e, i) => ({ id: 's' + e.id, event_id: e.id, kind: 'race', status: 'official', winner_time: '1:32:44,512', pole_driver_id: 'd1', pole_time: '1:29,331', fastest_lap_driver_id: 'd2', fastest_lap_time: '1:31,004', driver_of_the_race_id: 'd3', created_at: e.starts_on }));
  const PTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  const results = []; sessions.forEach((s) => { const ev = events.find((e) => e.id === s.event_id); entries.filter((e) => e.category_id === ev.category_id).forEach((en, k) => results.push({ id: `r${s.id}_${k}`, session_id: s.id, finish_order: k + 1, driver_id: en.driver_id, team_id: en.team_id, role: en.role, status: k === 9 ? 'dnf' : 'classified', gap_ms: k ? k * 2345 : null, laps_behind: 0, gap_text: k ? `+${(k * 2.345).toFixed(3).replace('.', ',')}` : null, grid: ((k + 3) % 14) + 1, pits: 1, game_penalty: k === 4 ? '+5 Sec' : null, png_points: PTS[k] ?? 0, notes: null })); });
  const decisions = Array.from({ length: 8 }, (_, i) => ({ id: 'dec' + i, report_id: null, season_id: 's1', category_id: 'cat1', event_id: `e0_${i % 7}`, target_session_id: `se0_${i % 7}`, driver_id: 'd' + (i + 2), outcome: 'sanction', time_penalty_seconds: i % 2 ? 5 : null, position_penalty: null, disqualified: false, licence_points: i % 3 ? 1 : null, warning: i === 3, reprimand: false, back_of_grid_next: false, standings_points: null, reason: 'Contatto alla curva 1 con perdita di posizione del pilota coinvolto, giudicato evitabile dal collegio dei giudici.', decided_at: '2026-10-0' + (i + 1) + 'T21:00:00Z', status: 'active', notes: null }));
  const reports = Array.from({ length: 6 }, (_, i) => ({ id: 'rep' + i, code: `F1-R${i + 1}-00${i + 1}`, event_id: `e0_${i}`, session_kind: 'race', reporter_driver_id: 'd' + i, reporter_name: nick[i], involved_driver_ids: ['d' + (i + 1)], involved_names: nick[i + 1], lap: String(3 + i), corner: 'T' + (i + 1), description: 'Mi ha spinto fuori pista in uscita di curva, ho perso tre posizioni e ho danneggiato l\'ala anteriore.', media_urls: ['https://youtu.be/abc'], submitted_at: '2026-10-0' + (i + 1) + 'T22:00:00Z', source: 'import', status: i < 3 ? 'open' : 'decided', notes: null }));
  const DB = {
    profiles: [{ id: 'u1', role: who === 'pilota' ? 'driver' : 'admin', driver_id: who === 'pilota' ? 'd4' : null, active: true, display_name: who === 'pilota' ? 'TST Nebbia' : 'Amministratore Prova', language: 'it', must_change_password: false, email: 'admin@test.local' }],
    permissions: [], judge_categories: [],
    games: [{ id: 'g1', code: 'f1', name: 'F1', sort_order: 1 }, { id: 'g2', code: 'lmu', name: 'Le Mans Ultimate', sort_order: 2 }],
    championships: [{ id: 'c1', game_id: 'g1', name: 'DSP F1 26', status: 'active' }],
    seasons: [{ id: 's1', championship_id: 'c1', name: 'Season 1', status: 'active', created_at: '2026-08-01', starts_on: '2026-09-01' }],
    categories: cats, events, drivers, teams, entries, sessions, results, decisions, incident_reports: reports,
    driver_aliases: [{ id: 'a1', driver_id: 'd4', alias: 'Nebbia' }], result_adjustments: [], circuits: circuits.map((c, i) => ({ id: 'ci' + i, name: c, country: c })),
    scoring_rules: [{ id: 'sr1', season_id: 's1', session_kind: 'race', points: PTS, pole_points: 1, fastest_lap_points: 1, fastest_lap_top_n: 10 }],
    licence_movements: [], appeals: [], regulations: [{ id: 'reg1', title: 'Regolamento sportivo DSP F1 26', version: '1.3', championship_id: 'c1', body: 'Art. 1 …', created_at: '2026-08-01' }],
    announcements: [{ id: 'an1', number: 12, title: 'Cambio orario Gran Premio di Monaco', body: 'La gara è anticipata alle 21:00.', season_id: 's1', created_at: '2026-10-10', published_at: '2026-10-10' }],
    audit_log: Array.from({ length: 30 }, (_, i) => ({ id: i, at: '2026-11-2' + (i % 9) + 'T10:00:00Z', table_name: 'results', operation: ['UPDATE', 'INSERT', 'DELETE'][i % 3], row_id: 'r' + i, user_id: 'u1', actor_email: i % 4 ? 'admin@test.local' : null, reason: i % 5 ? null : 'Correzione dopo il ricorso', module: 'results', diff: { points: [10, 12] } })),
    health_acks: [{ key: 'verdicts', level: 'bad', until: '2099-12-31T10:00:00Z', note: 'decise su Discord', acked_name: 'Amministratore Prova', acked_at: '2026-12-01T10:00:00Z' }],
    lmu_events: [], lmu_crews: [], lmu_stints: [], lmu_online_races: [], lmu_car_form: [{ circuito: 'Indianapolis', classe: 'HYPERCAR', fetched_at: '2026-12-28T10:00:00Z', auto: [['Genesis GMR-001', 74711, 28, 31], ['BMW M Hybrid V8', 74770, 19, 21], ['Peugeot 9X8 EVO', 74900, 10, 12], ['Ferrari 499P', 75100, 15, 9]].map(([nome, giro_ms, scelta, vittorie]) => ({ nome, giro_ms, versione: 'V1.5', gare: 40, scelta, vittorie, podi: null })) }], lmu_bop: [{ article_id: 'b1', version: '1.5.0.2', valid_from: '2026-12-15', published_at: '2026-12-15T10:00:00Z', page_url: 'https://guide.lemansultimate.com/', tracks: require('./lmu-bop.json') }], availability: [], discord_channels: [], app_releases: [],
  };
  const standings = (cat) => entries.filter((e) => e.category_id === cat).map((e, i) => ({ listed: true, rank_position: i + 1, nickname: nick[+e.driver_id.slice(1)], driver_id: e.driver_id, race_number: e.race_number, team_id: e.team_id, wins: i ? 0 : 3, starts: 7, points: 180 - i * 12, races: Object.fromEntries(Array.from({ length: 7 }, (_, k) => [`e${cat === 'cat1' ? 0 : 1}_${k}`, PTS[(i + k) % 10]])) }));
  const RPC = {
    driver_standings: (b) => standings(b?.p_category ?? 'cat1'),
    career_drivers: () => drivers.map((d) => ({ driver_id: d.id, nickname: d.nickname, active: d.active })),
    career_teams: () => teams.map((t) => ({ team_id: t.id, name: t.name, color: t.color })),
    discord_channel_list: () => [{ id: 'ch1', name: '#classifiche', topics: ['standings', 'stats'] }],
    pilota_me: () => ({ driver: { id: 'd4', nickname: 'TST Nebbia', platform: 'PC', games: ['f1'] }, entries: [{ season_id: 's1', category_id: 'cat1', season_status: 'active', team_id: 't4', race_number: 44 }], licence: [] }),
    pilota_calendar: () => events.map((e) => ({ id: e.id, category_id: e.category_id, category_code: cats.find((c) => c.id === e.category_id)?.code, round: e.round_number, title: e.title,
      starts_on: e.starts_on, ends_on: null, start_time: e.start_time, status: e.status, has_sprint: e.has_sprint, circuit: null, stream_url: null, vod_url: null })),
    pilota_lmu: () => [
      { id: 'l1', name: 'Bahrain 8 Ore', status: 'scheduled', race_day: '2026-12-19', week_start: '2026-12-15', duration_hours: 8, track: 'Bahrain', official_url: null, counts: { yes: 6, maybe: 2 },
        mine: { status: 'yes', class: 'GT3', slots: ['Sab 15:00'] }, classes: ['Hypercar', 'LMP2', 'GT3'], slots: ['Sab 15:00', 'Dom 03:00'], crews: [{ name: 'DSP #1', car_number: 91, class: 'GT3', car_model: 'Porsche 911 GT3 R', slot: 'Sab 15:00', members: ['TST Nebbia', 'TST Brina'], is_mine: true }] },
      { id: 'l2', name: 'Sebring 12 Ore', status: 'completed', race_day: '2026-11-21', week_start: '2026-11-17', duration_hours: 12, track: 'Sebring', counts: { yes: 9, maybe: 0 }, mine: null, classes: [], slots: [], crews: [] }],
    pilota_seasons: () => [{ id: 's1', name: 'Season 1', championship: 'DSP F1 26', status: 'active' }],
    driver_career: (b) => ({ driver: { id: b.p_driver, nickname: 'TST Nebbia', active: true, aliases: ['Nebbia'] }, titles: [{ kind: 'driver', category: 'F1', year: 2022, season_label: 'Season 1', team: 'Scuderia Ferrari HP', to_verify: false }], wins_history: [{ category: 'F1', year: 2022, season_label: 'Season 1', wins: 7 }], wins_history_total: 7,
      totals: { races: 7, sprints: 2, wins: 0, podiums: 2, top10: 7, poles: 0, fastest_laps: 1, dotr: 0, points: 132, dnf: 0, dnp: 0, dsq: 0, avg_finish: 5.1, avg_grid: 6.0, positions_gained: 4, as_official: 7, as_wild_card: 0, as_substitute: 0, first_race: '2026-09-01' },
      seasons: [{ season: 'Season 1', season_id: 's1', category: 'F1', category_id: 'cat1', team: 'MoneyGram Haas F1 Team', team_color: '#B6BABD', races: 7, wins: 0, podiums: 2, points: 132, position: 5 }], lmu: { events: [], minutes: 0, honours: [] }, discipline: null }),
    pilota_hall_of_fame: () => ({ titles: [{ year: 2022, season_label: 'Season 1', category_code: 'F1', kind: 'driver', driver_names: ['TST Nebbia'], team_name: 'Ferrari', status: 'confirmed' }], wins: [{ name: 'TST Nebbia', total: 31 }] }),
    // Salute del sistema: una voce gialla, una rossa e una resa verde a mano (health_acks)
    system_health: () => {
      const now = new Date().toISOString();
      return {
        checked_at: now,
        jobs: [{ name: 'twitch-sync', schedule: '*/2 * * * *', active: true, last_run: now, last_status: 'succeeded', last_message: null, last_ok: now, runs_24h: 720, failed_24h: 3 }],
        http: { total_24h: 40, ok_24h: 40, errors_24h: 0, errors_1h: 0, total_1h: 2, last_error: null },
        twitch: { checked_at: now, last_error: null, is_live: false, channel_set: true },
        segnalazioni: { auto: true, last_at: now, last_result: 'ok' }, lmu: { auto: false, last_at: null, last_result: null },
        ai: { answers_7d: 4, suggestions_7d: 2, reserve_7d: 0, last_at: now },
        discord: { channels: 2, posts_7d: 5, failed_7d: 0, last3_failed: false, last_error: null, last_error_at: null },
        release: { version: '0.50.0', published: true, published_at: now, created_at: now, android: true },
        space: { db_bytes: 60e6, files_bytes: 100e6, files_count: 80 }, quality: { warnings: 0 }, requests: { pending: 0, oldest_at: null },
        events: { errors_24h: 0, warnings_24h: 0, recent: [] },
        results: [{ event_id: 'e1', title: 'Gran Premio di Monaco', round: 5, category: 'F1', starts_on: '2026-11-01', missing: false, provisional: true }],
        verdicts: { open: 12, late: 9, late_7d: 4, oldest_due: '2026-10-01T22:59:00Z' },
      };
    },
    pilota_lookup: () => ({ categories: cats.map((c) => ({ id: c.id, code: c.code, name: c.name })), teams }),
  };


  return { DB, RPC };
}

module.exports = { makeData };
