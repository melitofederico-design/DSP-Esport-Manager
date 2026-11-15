-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0009 - HALL OF FAME E STATISTICHE
-- * Albo d'oro (campioni piloti e costruttori dal 2017) e vittorie storiche
--   per categoria e stagione, dai documenti DSP del 15/11/2026.
-- * La stagione in corso NON viene importata: vittorie e statistiche 2026
--   sono calcolate dai risultati caricati nel gestionale.
-- * Tutto modificabile dagli amministratori; le righe "da verificare" sono
--   evidenziate nell'app.
-- Nessun dato personale (solo nickname). Si può rieseguire.
-- =====================================================================

create table if not exists dsp.hof_titles (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('driver','constructor')),
  category_code text not null,              -- F1, F2, ... F6 (anche categorie non più attive)
  year          integer not null,
  season_label  text,                       -- Xbox / PC / Season 1 / Season 2 quando l'anno ha due campionati
  team_name     text,
  driver_names  text[] not null default '{}',
  driver_ids    uuid[] not null default '{}',  -- piloti attuali collegati (stesso ordine dei nomi, null se storico)
  status        text not null default 'confirmed' check (status in ('confirmed','to_verify')),
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  version       integer not null default 1
);

create table if not exists dsp.hof_wins (
  id            uuid primary key default gen_random_uuid(),
  category_code text not null,
  year          integer not null,
  season_label  text,
  driver_name   text not null,              -- nome storico (grafia unificata)
  source_name   text,                       -- come scritto nel foglio originale
  driver_id     uuid references dsp.drivers(id) on delete set null,
  wins          integer not null check (wins >= 0),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  version       integer not null default 1
);
create index if not exists hof_wins_cat_idx on dsp.hof_wins (category_code, year);

do $$
declare r record;
begin
  for r in select * from (values ('hof_titles'), ('hof_wins')) as v(t) loop
    execute format('alter table dsp.%I enable row level security', r.t);
    execute format('drop trigger if exists %I on dsp.%I', r.t || '_touch', r.t);
    execute format('create trigger %I before update on dsp.%I for each row execute function dsp.touch_row()', r.t || '_touch', r.t);
    execute format('drop trigger if exists %I on dsp.%I', r.t || '_audit', r.t);
    execute format('create trigger %I after insert or update or delete on dsp.%I for each row execute function dsp.audit_row(%L)', r.t || '_audit', r.t, 'standings');
    execute format('drop policy if exists %I on dsp.%I', r.t || '_select', r.t);
    execute format('drop policy if exists %I on dsp.%I', r.t || '_insert', r.t);
    execute format('drop policy if exists %I on dsp.%I', r.t || '_update', r.t);
    execute format('drop policy if exists %I on dsp.%I', r.t || '_delete', r.t);
    execute format('create policy %I on dsp.%I for select to authenticated using (dsp.has_permission(''standings'', ''view''))', r.t || '_select', r.t);
    execute format('create policy %I on dsp.%I for insert to authenticated with check (dsp.has_permission(''standings'', ''create''))', r.t || '_insert', r.t);
    execute format('create policy %I on dsp.%I for update to authenticated using (dsp.has_permission(''standings'', ''update'')) with check (dsp.has_permission(''standings'', ''update''))', r.t || '_update', r.t);
    execute format('create policy %I on dsp.%I for delete to authenticated using (dsp.has_permission(''standings'', ''delete''))', r.t || '_delete', r.t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Vittorie di tutti i tempi: storico importato + gare della stagione in corso
-- ---------------------------------------------------------------------
create or replace function dsp.hof_win_ranking(p_category text default null)
returns table (driver_id uuid, name text, past_wins integer, current_wins integer, total integer)
language sql stable security definer set search_path = dsp, public as $$
  with cur as (
    select c.driver_id as did, count(*)::integer as w
    from dsp.sessions se
    join dsp.events ev on ev.id = se.event_id
    join dsp.categories ca on ca.id = ev.category_id
    cross join lateral dsp.calc_session(se.id) c
    where se.kind = 'race' and c.final_position = 1
      and (p_category is null or ca.code = p_category)
    group by c.driver_id
  ),
  past as (
    select h.driver_id as did, case when h.driver_id is null then lower(h.driver_name) end as nkey,
           min(h.driver_name) as nm, sum(h.wins)::integer as w
    from dsp.hof_wins h
    where p_category is null or h.category_code = p_category
    group by 1, 2
  ),
  allr as (
    select coalesce(p.did, cur.did) as did, p.nkey, p.nm, coalesce(p.w, 0) as pw, coalesce(cur.w, 0) as cw
    from (select * from past where did is not null) p full join cur on cur.did = p.did
    union all
    select null, p.nkey, p.nm, p.w, 0 from past p where p.did is null
  )
  select a.did, coalesce(d.nickname, a.nm), a.pw, a.cw, a.pw + a.cw
  from allr a left join dsp.drivers d on d.id = a.did
  where dsp.has_permission('standings', 'view') and a.pw + a.cw > 0
  order by a.pw + a.cw desc, 2
$$;

-- ---------------------------------------------------------------------
-- Statistiche della stagione per pilota (Gara e Sprint separate)
-- ---------------------------------------------------------------------
create or replace function dsp.driver_season_stats(p_season uuid, p_category uuid)
returns table (
  driver_id uuid, nickname text, races integer, sprints integer, wins integer, podiums integer, top10 integer,
  poles integer, fastest_laps integer, driver_of_the_race integer, dnf integer, dnp integer, dsq integer,
  avg_finish numeric, avg_grid numeric, positions_gained integer, points integer, judge_penalties integer, game_penalties integer
)
language sql stable security definer set search_path = dsp, public as $$
  with sess as (
    select se.* from dsp.sessions se join dsp.events ev on ev.id = se.event_id
    where ev.season_id = p_season and ev.category_id = p_category
  ),
  r as (
    select x.id as sid, x.kind, x.pole_driver_id, x.fastest_lap_driver_id, x.driver_of_the_race_id,
           c.driver_id as did, c.final_position as fpos, c.status as st, c.points as pts,
           res.grid, res.game_penalty,
           (select count(*) from dsp.result_adjustments a where a.result_id = c.result_id and a.active)::integer as adj
    from sess x
    cross join lateral dsp.calc_session(x.id) c
    join dsp.results res on res.id = c.result_id
  )
  select r.did, d.nickname,
    (count(*) filter (where r.kind = 'race' and r.st <> 'dnp'))::integer,
    (count(*) filter (where r.kind = 'sprint' and r.st <> 'dnp'))::integer,
    (count(*) filter (where r.kind = 'race' and r.fpos = 1))::integer,
    (count(*) filter (where r.kind = 'race' and r.fpos <= 3))::integer,
    (count(*) filter (where r.kind = 'race' and r.fpos <= 10))::integer,
    (count(*) filter (where r.kind = 'race' and r.pole_driver_id = r.did))::integer,
    (count(*) filter (where r.kind = 'race' and r.fastest_lap_driver_id = r.did))::integer,
    (count(*) filter (where r.driver_of_the_race_id = r.did))::integer,
    (count(*) filter (where r.st = 'dnf'))::integer,
    (count(*) filter (where r.st = 'dnp'))::integer,
    (count(*) filter (where r.st = 'dsq'))::integer,
    round(avg(r.fpos) filter (where r.kind = 'race'), 1),
    round(avg(r.grid) filter (where r.kind = 'race' and r.st <> 'dnp'), 1),
    (sum(r.grid - r.fpos) filter (where r.kind = 'race' and r.fpos is not null and r.grid is not null))::integer,
    sum(r.pts)::integer,
    sum(r.adj)::integer,
    (count(*) filter (where r.game_penalty is not null and r.game_penalty <> ''))::integer
  from r join dsp.drivers d on d.id = r.did
  where dsp.has_permission('standings', 'view')
  group by r.did, d.nickname
  order by sum(r.pts) desc, d.nickname
$$;

revoke all on dsp.hof_titles, dsp.hof_wins from public, anon, authenticated;
grant select, insert, update, delete on dsp.hof_titles, dsp.hof_wins to authenticated;
grant all on dsp.hof_titles, dsp.hof_wins to service_role;
revoke all on function dsp.hof_win_ranking(text) from public, anon;
revoke all on function dsp.driver_season_stats(uuid, uuid) from public, anon;
grant execute on function dsp.hof_win_ranking(text) to authenticated;
grant execute on function dsp.driver_season_stats(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- DATI STORICI (una sola volta; non sovrascrive modifiche manuali)
-- ---------------------------------------------------------------------
do $seed$
begin
  if exists (select 1 from dsp.seed_log where name = '0009_hall_of_fame') then
    raise notice 'Hall of Fame già caricata: non faccio nulla.';
    return;
  end if;
  insert into dsp.hof_titles (kind, category_code, year, season_label, team_name, driver_names, driver_ids, status, notes)
  select v.kind, v.cat, v.yr, v.lab, v.team, v.names,
         array(select (select dd.id from dsp.drivers dd where dd.nickname = n.nick) from unnest(v.links) with ordinality as n(nick, o) order by n.o),
         v.st, v.note
  from (values
    ('driver','F1',2017,null,'Ferrari',array['Girotti']::text[],array[null]::text[],'confirmed',null),
    ('driver','F1',2018,null,'Mercedes',array['Ghido']::text[],array[null]::text[],'confirmed',null),
    ('driver','F1',2019,null,'Ferrari',array['Lucche']::text[],array[null]::text[],'confirmed',null),
    ('driver','F1',2020,null,'McLaren',array['Hollow']::text[],array['DSP Hollow']::text[],'confirmed',null),
    ('driver','F1',2021,'Xbox','Mercedes',array['MatBarde']::text[],array[null]::text[],'confirmed',null),
    ('driver','F1',2021,'PC','Mercedes',array['RogJako']::text[],array[null]::text[],'confirmed',null),
    ('driver','F1',2022,'Season 1','Ferrari',array['Hollow']::text[],array['DSP Hollow']::text[],'confirmed',null),
    ('driver','F1',2022,'Season 2','McLaren',array['Hollow']::text[],array['DSP Hollow']::text[],'confirmed',null),
    ('driver','F1',2023,'Season 1','Red Bull',array['Hollow']::text[],array['DSP Hollow']::text[],'confirmed',null),
    ('driver','F1',2023,'Season 2','McLaren',array['4ndy']::text[],array['Not_4ndy07']::text[],'confirmed',null),
    ('driver','F1',2024,null,'McLaren',array['Giuliano']::text[],array['DSP GIULIANO']::text[],'confirmed',null),
    ('driver','F1',2025,null,'Ferrari',array['Hollow']::text[],array['DSP Hollow']::text[],'confirmed',null),
    ('driver','F2',2017,null,'Toro Rosso',array['Glacial']::text[],array['DTGlacial25']::text[],'confirmed',null),
    ('driver','F2',2018,null,'Red Bull',array['Gianpy10']::text[],array[null]::text[],'confirmed',null),
    ('driver','F2',2019,null,'Red Bull',array['JeanLukk']::text[],array['JEANLUKK1111']::text[],'confirmed',null),
    ('driver','F2',2020,null,'Renault',array['MatBarde']::text[],array[null]::text[],'confirmed',null),
    ('driver','F2',2021,'Xbox','Mercedes',array['Senna']::text[],array[null]::text[],'confirmed',null),
    ('driver','F2',2021,'PC','Aston Martin',array['StoneFace']::text[],array[null]::text[],'confirmed',null),
    ('driver','F2',2022,'Season 1','Mercedes',array['Nicco260']::text[],array[null]::text[],'confirmed',null),
    ('driver','F2',2022,'Season 2','Mercedes',array['Lucche']::text[],array[null]::text[],'confirmed',null),
    ('driver','F2',2023,'Season 1','Mercedes',array['Giuliano']::text[],array['DSP GIULIANO']::text[],'confirmed',null),
    ('driver','F2',2023,'Season 2','Williams',array['DA_12_10']::text[],array['Da_12_10']::text[],'confirmed',null),
    ('driver','F2',2024,null,'Mercedes',array['Fiaccola']::text[],array['DSP FiaccoLa']::text[],'confirmed',null),
    ('driver','F2',2025,null,'Alpine',array['JeanLukk']::text[],array['JEANLUKK1111']::text[],'confirmed',null),
    ('driver','F3',2018,null,'Ferrari',array['Natsu']::text[],array[null]::text[],'confirmed',null),
    ('driver','F3',2019,null,'Alfa Romeo',array['NonVincoAlFanta']::text[],array[null]::text[],'confirmed',null),
    ('driver','F3',2020,null,'Ferrari',array['Miku']::text[],array[null]::text[],'confirmed',null),
    ('driver','F3',2021,null,'McLaren',array['Dkologno']::text[],array[null]::text[],'confirmed',null),
    ('driver','F3',2022,'Season 1','Mercedes',array['Howking']::text[],array[null]::text[],'confirmed',null),
    ('driver','F3',2022,'Season 2','Red Bull',array['Andrix997']::text[],array[null]::text[],'confirmed',null),
    ('driver','F3',2023,'Season 1','AlphaTauri',array['Divinox']::text[],array[null]::text[],'confirmed',null),
    ('driver','F3',2023,'Season 2','Haas',array['L3onardi']::text[],array['HW_l3onardi']::text[],'confirmed',null),
    ('driver','F3',2024,null,'McLaren',array['MC108414']::text[],array[null]::text[],'confirmed',null),
    ('driver','F3',2025,null,'Aston Martin',array['Smasher']::text[],array[null]::text[],'confirmed',null),
    ('driver','F4',2021,null,'Alpine',array['Iacol']::text[],array[null]::text[],'confirmed',null),
    ('driver','F4',2022,'Season 1','Ferrari',array['Bonni']::text[],array[null]::text[],'confirmed',null),
    ('driver','F4',2022,'Season 2','Alfa Romeo',array['Desso']::text[],array[null]::text[],'confirmed',null),
    ('driver','F4',2023,'Season 1','Aston Martin',array['Deco95']::text[],array[null]::text[],'confirmed',null),
    ('driver','F4',2023,'Season 2','AlphaTauri',array['MC108414']::text[],array[null]::text[],'confirmed',null),
    ('driver','F5',2022,'Season 1','Aston Martin',array['Niko']::text[],array[null]::text[],'confirmed',null),
    ('driver','F5',2022,'Season 2','Alpine',array['Seaworld01']::text[],array[null]::text[],'confirmed',null),
    ('driver','F6',2022,null,'Red Bull',array['BreezyRegent']::text[],array[null]::text[],'confirmed',null),
    ('constructor','F1',2017,null,'Racing Point',array['Giovanni Spena','Mastgiot94']::text[],array[null,null]::text[],'confirmed',null),
    ('constructor','F1',2018,null,'Mercedes',array['Ghido','Jak']::text[],array[null,null]::text[],'confirmed',null),
    ('constructor','F1',2019,null,'Ferrari',array['Lucche','Glacial']::text[],array[null,'DTGlacial25']::text[],'confirmed',null),
    ('constructor','F1',2020,null,'Red Bull',array['Lucche','David25']::text[],array[null,null]::text[],'confirmed',null),
    ('constructor','F1',2021,'Xbox','Ferrari',array['Hollow','Gippo92']::text[],array['DSP Hollow','DSP GIPPO92']::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F1',2021,'PC','Aston Martin',array['L. Cuminetti','Mosgheo']::text[],array[null,null]::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F1',2022,'Season 1','Alfa Romeo',array['Retentivee','RogJako']::text[],array[null,null]::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F1',2022,'Season 2','McLaren',array['Hollow','Gippo92']::text[],array['DSP Hollow','DSP GIPPO92']::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F1',2023,'Season 1','Mercedes',array['Vincenzo Sorice','Nourinho']::text[],array[null,null]::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F1',2023,'Season 2','McLaren',array['4ndy','Lleshidann']::text[],array['Not_4ndy07','T3T_LLESHIDAN']::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F1',2024,null,'McLaren',array['Giuliano','Mosca']::text[],array['DSP GIULIANO','M Mosca VDA']::text[],'confirmed',null),
    ('constructor','F1',2025,null,'Ferrari',array['Hollow','Gippo92']::text[],array['DSP Hollow','DSP GIPPO92']::text[],'confirmed',null),
    ('constructor','F2',2017,null,'Mercedes',array['Checci2990','MarianoDili']::text[],array[null,null]::text[],'confirmed',null),
    ('constructor','F2',2018,null,'Red Bull',array['Gianpy10','NonVincoAlFanta']::text[],array[null,null]::text[],'confirmed',null),
    ('constructor','F2',2019,null,'Toro Rosso',array['DungeonV','Giugiz']::text[],array[null,null]::text[],'confirmed',null),
    ('constructor','F2',2020,null,'Renault',array['MatBarde','Desa46']::text[],array[null,null]::text[],'confirmed',null),
    ('constructor','F2',2021,'Xbox','Mercedes',array['Senna','Bottas']::text[],array[null,null]::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F2',2021,'PC','Aston Martin',array['StoneFace','King_Uthr3d']::text[],array[null,null]::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F2',2022,'Season 1','Mercedes',array['Nicco260','Mistico1']::text[],array[null,null]::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F2',2022,'Season 2','Red Bull',array['Mosgheo','Coutinho']::text[],array[null,null]::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F2',2023,'Season 1','Mercedes',array['Y. Kalenantovich','Nasro']::text[],array['DSP GIULIANO','NASRO']::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F2',2023,'Season 2','Ferrari',array['Andrew','Fiaccola']::text[],array['DSP ANDREW','DSP FiaccoLa']::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F2',2024,null,'Mercedes',array['Fiaccola','MrGian88']::text[],array['DSP FiaccoLa','DSP MrGian88']::text[],'confirmed',null),
    ('constructor','F2',2025,null,'Racing Bulls',array['TommyITA','Wayn3']::text[],array['TommyITA','-TDS_Wayn3-']::text[],'confirmed',null),
    ('constructor','F3',2018,null,'Mercedes',array['Ivy37','Bilot25']::text[],array[null,null]::text[],'confirmed',null),
    ('constructor','F3',2019,null,'Racing Point',array['SpecialOne','MrGian88']::text[],array[null,'DSP MrGian88']::text[],'confirmed',null),
    ('constructor','F3',2020,null,'Ferrari',array['Miku','IronLele']::text[],array[null,null]::text[],'confirmed',null),
    ('constructor','F3',2021,null,'McLaren',array['Dkologno','LucaInno26']::text[],array[null,null]::text[],'confirmed',null),
    ('constructor','F3',2022,'Season 1','Mercedes',array['Howking','JeanLukk']::text[],array[null,'JEANLUKK1111']::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F3',2022,'Season 2','Red Bull',array['Andrix997','Snakeh']::text[],array[null,null]::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F3',2023,'Season 1','AlphaTauri',array['Divinox','Parro Escobar']::text[],array[null,'PARRO ESCOBAR']::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F3',2023,'Season 2','Haas',array['L3onardi','Franci95']::text[],array['HW_l3onardi',null]::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F3',2024,null,'McLaren',array['MC108414','Parro Escobar']::text[],array[null,'PARRO ESCOBAR']::text[],'confirmed',null),
    ('constructor','F3',2025,null,'Aston Martin',array['Smasher','SeniorChecco']::text[],array[null,null]::text[],'confirmed',null),
    ('constructor','F4',2021,null,'Alpine',array['Iacol','Davide']::text[],array[null,null]::text[],'confirmed',null),
    ('constructor','F4',2022,'Season 1','Ferrari',array['Bonni','SeniorChecco']::text[],array[null,null]::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F4',2022,'Season 2','Ferrari',array['Lucky_Vary','Pizza']::text[],array[null,null]::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F4',2023,'Season 1','Aston Martin',array['Deco95','DSP Hawk']::text[],array[null,null]::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F4',2023,'Season 2','Aston Martin',array['Procione1','Procione696']::text[],array[null,'Procione696']::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F5',2022,'Season 1','Aston Martin',array['Niko','Danielono']::text[],array[null,null]::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F5',2022,'Season 2','Alpine',array['Seaworld01','Giordyz_Inno']::text[],array[null,null]::text[],'confirmed','Stagione dedotta dall''ordine dell''elenco DSP (come per i titoli piloti).'),
    ('constructor','F6',2022,null,'Red Bull',array['BreezyRegent','Emme Velo']::text[],array[null,null]::text[],'confirmed',null),
    ('driver','F4',2018,null,null,array['Matty']::text[],array[null]::text[],'to_verify','Titolo 2018 presente nel foglio ''Titoli piloti'' ma non nell''albo d''oro; categoria dedotta dalle vittorie (7 in F4 2018). Natsu e Matty forse stessa persona: da verificare.')
  ) as v(kind, cat, yr, lab, team, names, links, st, note);

  insert into dsp.hof_wins (category_code, year, season_label, driver_name, source_name, driver_id, wins)
  select v.cat, v.yr, v.lab, v.nm, v.src, (select dd.id from dsp.drivers dd where dd.nickname = v.nick), v.w
  from (values
    ('F1',2019,null,'Hollow','HOLLOW','DSP Hollow',3),
    ('F1',2020,null,'Hollow','HOLLOW','DSP Hollow',6),
    ('F1',2021,'Xbox','Hollow','HOLLOW','DSP Hollow',7),
    ('F1',2022,'Season 1','Hollow','HOLLOW','DSP Hollow',4),
    ('F1',2022,'Season 2','Hollow','HOLLOW','DSP Hollow',5),
    ('F1',2023,'Season 1','Hollow','HOLLOW','DSP Hollow',5),
    ('F1',2024,null,'Hollow','HOLLOW','DSP Hollow',2),
    ('F1',2025,null,'Hollow','HOLLOW','DSP Hollow',6),
    ('F1',2024,null,'KALENANTOVICH','KALENANTOVICH','DSP GIULIANO',10),
    ('F1',2025,null,'KALENANTOVICH','KALENANTOVICH','DSP GIULIANO',3),
    ('F1',2018,null,'Ghido','GHIDO',null,11),
    ('F1',2018,null,'Lucche','LUCCHE',null,1),
    ('F1',2019,null,'Lucche','LUCCHE',null,5),
    ('F1',2020,null,'Lucche','LUCCHE',null,3),
    ('F1',2020,null,'GIOBAIA','GIOBAIA',null,5),
    ('F1',2021,'Xbox','GIOBAIA','GIOBAIA',null,4),
    ('F1',2021,'PC','RogJako','ROGJAKO',null,6),
    ('F1',2022,'Season 1','RogJako','ROGJAKO',null,1),
    ('F1',2022,'Season 2','RogJako','ROGJAKO',null,1),
    ('F1',2019,null,'GRAGNA','GRAGNA',null,3),
    ('F1',2020,null,'GRAGNA','GRAGNA',null,1),
    ('F1',2021,'Xbox','GRAGNA','GRAGNA',null,1),
    ('F1',2023,'Season 1','GRAGNA','GRAGNA',null,2),
    ('F1',2024,null,'GRAGNA','GRAGNA',null,1),
    ('F1',2023,'Season 2','NOT_4NDY','NOT_4NDY','Not_4ndy07',5),
    ('F1',2024,null,'NOT_4NDY','NOT_4NDY','Not_4ndy07',3),
    ('F1',2021,'Xbox','MatBarde','MATBARDE',null,5),
    ('F1',2022,'Season 1','MatBarde','MATBARDE',null,1),
    ('F1',2024,null,'MatBarde','MATBARDE',null,1),
    ('F1',2025,null,'M_MOSCA06','M_MOSCA06','M Mosca VDA',6),
    ('F1',2019,null,'DROX','DROX',null,6),
    ('F1',2020,null,'BINOOME','BINOOME',null,4),
    ('F1',2021,'Xbox','BINOOME','BINOOME',null,1),
    ('F1',2022,'Season 1','FACCO','FACCO',null,2),
    ('F1',2022,'Season 2','FACCO','FACCO',null,3),
    ('F1',2021,'PC','Mosgheo','MOSGHEO',null,1),
    ('F1',2023,'Season 1','Mosgheo','MOSGHEO',null,1),
    ('F1',2023,'Season 2','Mosgheo','MOSGHEO',null,3),
    ('F1',2018,null,'Girotti','GIROTTI',null,3),
    ('F1',2019,null,'Girotti','GIROTTI',null,1),
    ('F1',2019,null,'NUVOLARI','NUVOLARI',null,1),
    ('F1',2020,null,'NUVOLARI','NUVOLARI',null,2),
    ('F1',2021,'Xbox','NUVOLARI','NUVOLARI',null,1),
    ('F1',2021,'PC','AURUX','AURUX',null,4),
    ('F1',2021,'Xbox','JUNIORFAMEBOX','JUNIORFAMEBOX',null,2),
    ('F1',2022,'Season 1','JUNIORFAMEBOX','JUNIORFAMEBOX',null,1),
    ('F1',2023,'Season 1','JUNIORFAMEBOX','JUNIORFAMEBOX',null,1),
    ('F1',2021,'PC','NICKMONTI','NICKMONTI','dsp_nickmonti',1),
    ('F1',2023,'Season 2','NICKMONTI','NICKMONTI','dsp_nickmonti',1),
    ('F1',2024,null,'NICKMONTI','NICKMONTI','dsp_nickmonti',1),
    ('F1',2025,null,'NICKMONTI','NICKMONTI','dsp_nickmonti',1),
    ('F1',2021,'PC','DUCAROSSO','DUCAROSSO',null,2),
    ('F1',2022,'Season 1','DUCAROSSO','DUCAROSSO',null,1),
    ('F1',2021,'PC','Retentivee','RETENTIVEE',null,1),
    ('F1',2022,'Season 2','Retentivee','RETENTIVEE',null,2),
    ('F1',2018,null,'Vincenzo Sorice','VINCENZO SORICE',null,1),
    ('F1',2021,'PC','Vincenzo Sorice','VINCENZO SORICE',null,1),
    ('F1',2023,'Season 1','Vincenzo Sorice','VINCENZO SORICE',null,1),
    ('F1',2018,null,'LENAAFFILATO','LENAAFFILATO',null,2),
    ('F1',2018,null,'Glacial','GLACIAL','DTGlacial25',1),
    ('F1',2019,null,'Glacial','GLACIAL','DTGlacial25',1),
    ('F1',2021,'PC','L. Cuminetti','LUCA CUMINETTI',null,2),
    ('F1',2021,'PC','SERPAVE','SERPAVE',null,2),
    ('F1',2024,null,'ZSHADOW96','ZSHADOW96','DSP zShadow96',1),
    ('F1',2025,null,'ZSHADOW96','ZSHADOW96','DSP zShadow96',1),
    ('F1',2025,null,'Gippo92','GIPPO92','DSP GIPPO92',2),
    ('F1',2018,null,'Jak','JAK',null,1),
    ('F1',2018,null,'LECLERC22','LECLERC22',null,1),
    ('F1',2020,null,'MEZA','MEZA',null,1),
    ('F1',2021,'PC','EMACIANCIO','EMACIANCIO',null,1),
    ('F1',2021,'Xbox','OXYDERS','OXYDERS',null,1),
    ('F1',2021,'PC','VMAKING','VMAKING',null,1),
    ('F1',2023,'Season 2','OCEANIC MIKI 130','OCEANIC MIKI 130',null,1),
    ('F1',2023,'Season 2','LLESHIDAN','LLESHIDAN','T3T_LLESHIDAN',1),
    ('F1',2024,null,'Andrix997','ANDRIX997',null,1),
    ('F1',2025,null,'MANCIO','MANCIO',null,1),
    ('F2',2019,null,'JeanLukk','JEANLUKK','JEANLUKK1111',9),
    ('F2',2024,null,'JeanLukk','JEANLUKK','JEANLUKK1111',2),
    ('F2',2025,null,'JeanLukk','JEANLUKK','JEANLUKK1111',3),
    ('F2',2021,'PC','DAVID (BUBBA)','DAVID (BUBBA)',null,5),
    ('F2',2023,'Season 2','DAVID (BUBBA)','DAVID (BUBBA)',null,1),
    ('F2',2024,null,'DAVID (BUBBA)','DAVID (BUBBA)',null,4),
    ('F2',2020,null,'ALEX03','ALEX03',null,7),
    ('F2',2021,'PC','StoneFace','STONEFACE',null,7),
    ('F2',2020,null,'MatBarde','MATBARDE',null,6),
    ('F2',2021,'Xbox','SEB','SEB',null,6),
    ('F2',2018,null,'JACOBEST42','JACOBEST42',null,5),
    ('F2',2018,null,'DROX','DROX',null,5),
    ('F2',2019,null,'SUPERFEDE','SUPERFEDE',null,5),
    ('F2',2021,'PC','King_Uthr3d','KING_UTHR3D',null,5),
    ('F2',2022,'Season 1','Nicco260','NICCO260',null,5),
    ('F2',2021,'Xbox','Coutinho','COUTINHO96',null,3),
    ('F2',2022,'Season 1','Coutinho','COUTINHO96',null,1),
    ('F2',2022,'Season 2','Coutinho','COUTINHO96',null,1),
    ('F2',2022,'Season 2','Mosgheo','MOSGHEO',null,5),
    ('F2',2023,'Season 2','DA_12_10','DA_12_10','Da_12_10',5),
    ('F2',2024,null,'MrGian88','MRGIAN88','DSP MrGian88',2),
    ('F2',2025,null,'MrGian88','MRGIAN88','DSP MrGian88',3),
    ('F2',2018,null,'Gianpy10','GIAMPY10',null,4),
    ('F2',2021,'Xbox','Senna','SENNA',null,4),
    ('F2',2021,'PC','IL_PIOVRA','IL_PIOVRA',null,4),
    ('F2',2021,'Xbox','Andrix997','ANDRIX997',null,3),
    ('F2',2023,'Season 1','Andrix997','ANDRIX997',null,1),
    ('F2',2024,null,'RICKYRDV','RICKYRDV','DSP_RickyRDV',4),
    ('F2',2024,null,'MATTBRUS08','MATTBRUS08',null,2),
    ('F2',2025,null,'MATTBRUS08','MATTBRUS08',null,2),
    ('F2',2025,null,'TommyITA','TOMMYITA','TommyITA',4),
    ('F2',2019,null,'Natsu','NATSU',null,3),
    ('F2',2020,null,'STEVE95','STEVE95',null,3),
    ('F2',2018,null,'SIMONE MJ92','SIMONE MJ92',null,1),
    ('F2',2021,'Xbox','SIMONE MJ92','SIMONE MJ92',null,2),
    ('F2',2022,'Season 1','GRAGNA','GRAGNA',null,3),
    ('F2',2022,'Season 2','Lucche','LUCCHE',null,3),
    ('F2',2023,'Season 1','SHAVESHOV','SHAVESHOV',null,3),
    ('F2',2023,'Season 1','Andrew','ANDREW','DSP ANDREW',1),
    ('F2',2023,'Season 2','Andrew','ANDREW','DSP ANDREW',2),
    ('F2',2025,null,'Wayn3','WAYN3','-TDS_Wayn3-',3),
    ('F2',2018,null,'MAGICPAUL2810','MAGICPAUL2810',null,2),
    ('F2',2020,null,'TROPHICWEEVIL86','TROPHICWEEVIL86',null,2),
    ('F2',2021,'Xbox','WAVIESTSAUCER33','WAVIESTSAUCER33',null,2),
    ('F2',2021,'Xbox','CONDORSICILIANO','CONDORSICILIANO',null,2),
    ('F2',2023,'Season 1','ZSHADOW96','ZSHADOW96','DSP zShadow96',2),
    ('F2',2023,'Season 2','BUBREZ18','BUBREZ18',null,2),
    ('F2',2024,null,'L3onardi','L3ONARDI','HW_l3onardi',2),
    ('F2',2022,'Season 2','BRANCHYTERROR','BRANCHYTERROR',null,1),
    ('F2',2025,null,'BRANCHYTERROR','BRANCHYTERROR',null,1),
    ('F2',2025,null,'JOKER58','JOKER58',null,2),
    ('F2',2018,null,'DAM ZIRI','DAM ZIRI',null,1),
    ('F2',2018,null,'CHECCO','CHECCO',null,1),
    ('F2',2018,null,'KALEMIK78','KALEMIK78',null,1),
    ('F2',2018,null,'SILVERCUBE','SILVERCUBE',null,1),
    ('F2',2019,null,'DungeonV','DUNGEONV',null,1),
    ('F2',2019,null,'GABRY28','GABRY28',null,1),
    ('F2',2019,null,'DAVITREMA','DAVITREMA',null,1),
    ('F2',2019,null,'IGT82','IGT82',null,1),
    ('F2',2020,null,'Desa46','DESA46',null,1),
    ('F2',2020,null,'Mastgiot94','MASTGIOT',null,1),
    ('F2',2020,null,'Howking','HOWKING',null,1),
    ('F2',2020,null,'BIFULCO','BIFULCO',null,1),
    ('F2',2021,'PC','REGGI','REGGI',null,1),
    ('F2',2022,'Season 1','NICKMONTI','NICKMONTI','dsp_nickmonti',1),
    ('F2',2022,'Season 2','EMIDDIO','EMIDDIO',null,1),
    ('F2',2023,'Season 1','KALENANTOVICH','KALENANTOVICH','DSP GIULIANO',1),
    ('F2',2023,'Season 1','NASRO1232','NASRO1232',null,1),
    ('F2',2023,'Season 1','ALEXANDER DELNIK','ALEXANDER DELNIK',null,1),
    ('F2',2023,'Season 2','Divinox','DIVINOXX',null,1),
    ('F2',2024,null,'Fiaccola','FIACCOLA','DSP FiaccoLa',1),
    ('F2',2024,null,'CHICCIOLO_','CHICCIOLO_','chicciolo',1),
    ('F2',2024,null,'MARCHETTI96','MARCHETTI96',null,1),
    ('F2',2024,null,'DDDANNY','DDDANNY',null,1),
    ('F2',2025,null,'STRIA_OPACO','STRIA_OPACO',null,1),
    ('F2',2025,null,'TIEM89','TIEM89',null,1),
    ('F3',2024,null,'MARCO GAGLIO','MARCO GAGLIO',null,9),
    ('F3',2020,null,'Miku','M1KU',null,8),
    ('F3',2024,null,'MC108414','MC108414',null,8),
    ('F3',2022,'Season 1','Howking','HOWKING',null,5),
    ('F3',2025,null,'Howking','HOWKING',null,2),
    ('F3',2018,null,'Natsu','NATSU',null,6),
    ('F3',2019,null,'NonVincoAlFanta','NONVINCOALFANTA',null,6),
    ('F3',2023,'Season 1','Divinox','DIVINOX',null,6),
    ('F3',2025,null,'Smasher','SMASHER',null,6),
    ('F3',2019,null,'SpecialOne','SPECIALONE',null,5),
    ('F3',2020,null,'DEFTEST','DEFTEST',null,5),
    ('F3',2021,null,'Dkologno','DKOLOGNO',null,5),
    ('F3',2021,null,'BLAZER','BLAZER',null,5),
    ('F3',2025,null,'SeniorChecco','SENIORCHECCO',null,5),
    ('F3',2018,null,'MASSIMETTO90','MASSIMETTO90',null,4),
    ('F3',2019,null,'MrGian88','MRGIAN88','DSP MrGian88',3),
    ('F3',2021,null,'MrGian88','MRGIAN88','DSP MrGian88',1),
    ('F3',2021,null,'BRUNO TKG','BRUNO TKG',null,4),
    ('F3',2021,null,'THERICKON5FPS','THERICKON5FPS',null,3),
    ('F3',2023,'Season 1','THERICKON5FPS','THERICKON5FPS',null,1),
    ('F3',2018,null,'Ivy37','IVY37',null,3),
    ('F3',2018,null,'Bilot25','BILOT25',null,3),
    ('F3',2020,null,'SUICIDALMIG','SUICIDALMIG',null,3),
    ('F3',2020,null,'KRAMPY','KRAMPY',null,3),
    ('F3',2022,'Season 2','JACOPO211006','JACOPO211006',null,3),
    ('F3',2023,'Season 2','HW_L3ONARDI','HW_L3ONARDI','HW_l3onardi',3),
    ('F3',2018,null,'MarianoDili','MARIANODILI',null,2),
    ('F3',2018,null,'MARINELLI70','MARINELLI70',null,1),
    ('F3',2019,null,'MARINELLI70','MARINELLI70',null,1),
    ('F3',2019,null,'JOKER58','JOKER58',null,2),
    ('F3',2019,null,'KIKY','KIKY',null,2),
    ('F3',2022,'Season 2','CHICCOD','CHICCOD',null,2),
    ('F3',2022,'Season 2','Andrix997','ANDRIX997',null,2),
    ('F3',2022,'Season 1','MAX TK 24','MAX TK 24',null,1),
    ('F3',2023,'Season 1','MAX TK 24','MAX TK 24',null,1),
    ('F3',2023,'Season 2','DDDANNY','DDDANNY',null,2),
    ('F3',2023,'Season 2','NEUMATICHEN','NEUMATICHEN',null,2),
    ('F3',2023,'Season 2','MITIKOKING','MITIKOKING','MITIKOKING',2),
    ('F3',2025,null,'CARLOORIGLIA','CARLOORIGLIA','CARLOORIGLIA',2),
    ('F3',2018,null,'SGREFEL','SGREFEL',null,1),
    ('F3',2018,null,'G3M1N1','G3M1N1',null,1),
    ('F3',2019,null,'AR7AXX','AR7AXX',null,1),
    ('F3',2019,null,'SENSATION','SENSATION',null,1),
    ('F3',2020,null,'WALKING046','WALKING046',null,1),
    ('F3',2021,null,'LUCA26','LUCA26',null,1),
    ('F3',2021,null,'Bonni','BONNI',null,1),
    ('F3',2021,null,'PINGU','PINGU',null,1),
    ('F3',2021,null,'Iacol','IACOL',null,1),
    ('F3',2022,'Season 1','ZOMP7','ZOMP7',null,1),
    ('F3',2022,'Season 1','DIRKO IN PIGIAMA','DIRKO IN PIGIAMA',null,1),
    ('F3',2022,'Season 1','SIMONE MJ92','SIMONE MJ92',null,1),
    ('F3',2022,'Season 2','DECIDINGBOX02','DECIDINGBOX02',null,1),
    ('F3',2022,'Season 2','Fiaccola','FIACCOLA','DSP FiaccoLa',1),
    ('F3',2022,'Season 2','NASRO1232','NASRO1232',null,1),
    ('F3',2022,'Season 2','DXRKDXVI10','DXRKDXVI10',null,1),
    ('F3',2023,'Season 1','King_Uthr3d','KING_UTHR3D',null,1),
    ('F3',2023,'Season 1','MARX_207','MARX_207',null,1),
    ('F3',2023,'Season 2','Franci95','FRANCI',null,1),
    ('F3',2023,'Season 2','GABROS','GABROS',null,1),
    ('F3',2024,null,'SALV0C','SALV0C',null,1),
    ('F3',2024,null,'MORILLO','MORILLO',null,1),
    ('F3',2024,null,'OVERCUT','OVERCUT',null,1),
    ('F3',2025,null,'WALLONCISS','WALLONCISS','Wallonciss',1),
    ('F3',2025,null,'Giovanni Spena','GSPENA',null,1),
    ('F3',2025,null,'JeanLukk','JEANLUKK','JEANLUKK1111',1),
    ('F4',2018,null,'MATTY','MATTY',null,7),
    ('F4',2021,null,'Iacol','IACOL',null,5),
    ('F4',2023,'Season 1','MC108414','MC108414',null,1),
    ('F4',2023,'Season 2','MC108414','MC108414',null,4),
    ('F4',2018,null,'ANGELOIDA','ANGELOIDA',null,4),
    ('F4',2018,null,'COSMI00','COSMI00',null,3),
    ('F4',2021,null,'THERICKON5FPS','THERICKON5FPS',null,2),
    ('F4',2022,'Season 1','THERICKON5FPS','THERICKON5FPS',null,1),
    ('F4',2022,'Season 2','Lucky_Vary','LUCKY_VARY',null,3),
    ('F4',2022,'Season 2','NEUMATICHEN','NEUMATICHEN',null,3),
    ('F4',2022,'Season 2','Desso','DESSO',null,3),
    ('F4',2023,'Season 1','Deco95','DECO95',null,3),
    ('F4',2018,null,'SUPERFEDE','SUPERFEDE',null,2),
    ('F4',2021,null,'MORETHECOTE98','MORETHECOTE98',null,1),
    ('F4',2022,'Season 1','MORETHECOTE98','MORETHECOTE98',null,1),
    ('F4',2022,'Season 1','Bonni','BONNI',null,2),
    ('F4',2022,'Season 1','GCDEVIL76','GCDEVIL76',null,2),
    ('F4',2023,'Season 1','Procione696','PROCIONE696','Procione696',1),
    ('F4',2023,'Season 2','Procione696','PROCIONE696','Procione696',1),
    ('F4',2023,'Season 2','Procione1','PROCIONE1',null,2),
    ('F4',2023,'Season 2','ALEXB','ALEXB','AlexB',2),
    ('F4',2018,null,'HIOLLOW','HIOLLOW',null,1),
    ('F4',2021,null,'SYLVA92','SYLVA92',null,1),
    ('F4',2021,null,'SIZE','SIZE',null,1),
    ('F4',2021,null,'BreezyRegent','BREEZYREGENT00',null,1),
    ('F4',2021,null,'MarianoDili','MARIANODILI',null,1),
    ('F4',2022,'Season 1','SeniorChecco','SENIORCHECCO',null,1),
    ('F4',2022,'Season 1','Giugiz','GIUGIZ',null,1),
    ('F4',2022,'Season 1','Mastgiot94','MASTGIOT',null,1),
    ('F4',2022,'Season 1','GIANLUCADONSI','GIANLUCADONSI',null,1),
    ('F4',2022,'Season 2','GERII','GERII',null,1),
    ('F4',2022,'Season 2','Parro Escobar','PARRO ESCOBAR','PARRO ESCOBAR',1),
    ('F4',2023,'Season 1','DSP Hawk','HAWK',null,1),
    ('F4',2023,'Season 1','Emme Velo','EMME VELO',null,1),
    ('F4',2023,'Season 1','SIUUMMDIBLUR','SIUUMMDIBLUR',null,1),
    ('F4',2023,'Season 1','CRISTOPHER-KBG','CRISTOPHER-KBG',null,1),
    ('F4',2023,'Season 1','F3DU2207','F3DU2207',null,1),
    ('F4',2023,'Season 2','MAGOGAGO','MAGOGAGO','Magogago',1),
    ('F4',2023,'Season 2','Niko','NIKO',null,1),
    ('F5',2022,'Season 2','Seaworld01','SEAWORLD',null,7),
    ('F5',2022,'Season 1','Procione1','PROCIONE1',null,3),
    ('F5',2022,'Season 1','DDDANNY','DDDANNY',null,3),
    ('F5',2022,'Season 1','IL_PUMA','IL_PUMA',null,2),
    ('F5',2022,'Season 2','TANKTANICA','TANKTANICA',null,2),
    ('F5',2022,'Season 1','JARVISSIMO','JARVISSIMO',null,1),
    ('F5',2022,'Season 1','EDOARDOPISANI','EDOARDOPISANI',null,1),
    ('F5',2022,'Season 2','Procione696','PROCIONE696','Procione696',1),
    ('F5',2022,'Season 2','FRANC3SC054','FRANC3SC054',null,1),
    ('F6',2022,'Season 1','BreezyRegent','BREEZYREGENT00',null,3),
    ('F6',2022,'Season 1','AIRCORSE','AIRCORSE',null,3),
    ('F6',2022,'Season 1','Emme Velo','EMME VELO',null,1),
    ('F6',2022,'Season 1','JHONNY83','JHONNY83',null,1),
    ('F6',2022,'Season 1','AME36','AME36',null,1)
  ) as v(cat, yr, lab, nm, src, nick, w);

  insert into dsp.seed_log (name) values ('0009_hall_of_fame');
end $seed$;

-- Riepilogo da controllare
select (select count(*) from dsp.hof_titles where kind = 'driver') as titoli_piloti,
       (select count(*) from dsp.hof_titles where kind = 'constructor') as titoli_costruttori,
       (select count(*) from dsp.hof_titles where status = 'to_verify') as da_verificare,
       (select sum(wins) from dsp.hof_wins) as vittorie_storiche,
       (select count(distinct coalesce(driver_id::text, lower(driver_name))) from dsp.hof_wins) as piloti_con_vittorie,
       (select count(*) from dsp.hof_wins where driver_id is not null) as righe_collegate_a_piloti_attuali;
