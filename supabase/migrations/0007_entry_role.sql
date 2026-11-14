-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0007 - TITOLO DEL PILOTA NELLA CATEGORIA
-- Regolamento 5.4: la Wild Card è un pilota ufficiale a tutti gli effetti
-- che però non ha un posto tra i piloti con scuderia assegnata.
--   official  = Pilota ufficiale (con sedile in una scuderia)
--   wild_card = Wild card (ufficiale senza sedile)
-- Il titolo vale per la singola iscrizione (stagione + categoria) e si
-- cambia a mano dall'app in ogni momento (es. Wild card che ottiene il sedile).
-- I sostituti momentanei NON sono un titolo: si indicano gara per gara
-- nei risultati (Fase 3). Si può rieseguire.
-- =====================================================================
alter table dsp.entries
  add column if not exists role text not null default 'official'
  check (role in ('official', 'wild_card'));

-- Riepilogo: tutte le iscrizioni esistenti partono come "Pilota ufficiale"
select c.code as categoria, e.role as titolo, count(*) as piloti
from dsp.entries e join dsp.categories c on c.id = e.category_id
where e.driver_id is not null
group by 1, 2 order by 1, 2;
