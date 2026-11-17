-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0022 - REGOLAMENTI + SUGGERIMENTO IA RACE CONTROL
--
-- Richiesta DSP: un aiuto per i giudici a decidere le penalità ("manca la parte
-- di intelligenza artificiale per aiutare i giudici a decidere penalità").
-- Decisioni prese con DSP (17/11/2026):
-- * L'IA propone (testo + valori), non decide mai da sola: il giudice accetta,
--   modifica o ignora, poi registra la decisione come sempre (DecisionForm).
-- * Legge: testo segnalazione e difesa, decisioni passate simili, il regolamento
--   DSP, lo storico patente del pilota coinvolto, e le immagini allegate (non i
--   video: di quelli può solo leggere il link, il giudice guarda il video da solo).
-- * Servizio scelto: Claude (Anthropic). La chiave sta solo nei secrets delle
--   Edge Functions (ANTHROPIC_API_KEY), mai nell'app o nel database.
--
-- Il testo del regolamento sta in una tabella (non nel codice della funzione)
-- così un amministratore può correggerlo dalla pagina Regolamenti senza dover
-- aspettare un nuovo rilascio dell'app.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. REGOLAMENTI (testo integrale, modificabile da chi ha il permesso)
-- ---------------------------------------------------------------------
create table if not exists dsp.regulations (
  key         text primary key,
  title       text not null,
  content     text not null default '',
  updated_by  uuid,
  updated_at  timestamptz not null default now(),
  version     integer not null default 1
);

alter table dsp.regulations enable row level security;

create trigger regulations_touch before update on dsp.regulations
  for each row execute function dsp.touch_row();
create trigger regulations_audit after insert or update on dsp.regulations
  for each row execute function dsp.audit_row('regulations');

create or replace function dsp.regulations_fill_updated_by() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  new.updated_by := auth.uid();
  return new;
end $$;
create trigger regulations_updated_by before update on dsp.regulations
  for each row execute function dsp.regulations_fill_updated_by();

create policy regulations_select on dsp.regulations for select to authenticated
  using (dsp.has_permission('regulations', 'view'));
create policy regulations_update on dsp.regulations for update to authenticated
  using (dsp.has_permission('regulations', 'update')) with check (dsp.has_permission('regulations', 'update'));

revoke all on dsp.regulations from public, anon;
grant select, update on dsp.regulations to authenticated;
grant all on dsp.regulations to service_role;

-- ---------------------------------------------------------------------
-- 2. SUGGERIMENTI IA (uno per segnalazione + pilota coinvolto, storico)
-- ---------------------------------------------------------------------
create table if not exists dsp.race_control_ai_suggestions (
  id          uuid primary key default gen_random_uuid(),
  report_id   uuid not null references dsp.incident_reports(id) on delete cascade,
  driver_id   uuid not null references dsp.drivers(id) on delete cascade,
  model       text not null,
  proposal    jsonb not null,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists race_control_ai_suggestions_report_idx on dsp.race_control_ai_suggestions (report_id, driver_id, created_at desc);

alter table dsp.race_control_ai_suggestions enable row level security;

create policy race_control_ai_suggestions_select on dsp.race_control_ai_suggestions for select to authenticated
  using (dsp.has_permission('penalties', 'create'));

revoke all on dsp.race_control_ai_suggestions from public, anon;
grant select on dsp.race_control_ai_suggestions to authenticated;
grant all on dsp.race_control_ai_suggestions to service_role;

-- ---------------------------------------------------------------------
-- 3. TESTO DEI DUE REGOLAMENTI FORNITI DA DSP (17/11/2026, Rev. 0)
--    "on conflict do nothing": se un admin lo ha già corretto a mano, resta il suo testo.
-- ---------------------------------------------------------------------
insert into dsp.regulations (key, title, content) values
('generale', 'Regolamento Generale F1 2026/27', $reg$Rev. 0, 24 agosto 2026.

1) REGOLE D'ACCESSO ALLA COMMUNITY
1.1 Contatti d'accesso: per partecipare alle amichevoli/campionati bisogna contattare lo staff dedicato in privato (DSP Howking, DSP GSpena, DSP NickMonti, Parro Escobar).
1.2 Termine d'iscrizione: entro il 13/09/2026, richiedendo il modulo di iscrizione.
1.3 Criteri di ammissione: prima diventare piloti ufficiali partecipando a gare amichevoli di valutazione (sorpassi, difese, comportamento in pista, connessione); superata la valutazione si passa da New Drivers a piloti ufficiali.
1.4 Iscrizione tardiva: dopo il 13/09 niente test di smistamento precampionato, ma inserimento possibile a discrezione dello Staff.
1.5 Campionati ufficiali: una sola tipologia, restrizioni uguali per tutte le categorie.
1.6 Canali e social: tutto sul server Discord (obbligatorio); anche Whatsapp F1 (facoltativo), Instagram, Twitch (dirette), YouTube, TikTok.
1.7 Username Discord: obbligatorio lo stesso username usato in game.

2) NORME COMPORTAMENTALI FUORI PISTA
2.1 Rispetto e disciplina: vietato insultare, offendere, minacciare o accusare altri membri o lo staff; lo staff può espellere.
2.2 Divieto di farsi giustizia privata: dopo una scorrettezza (presunta o reale) è vietato contattare un altro pilota per offenderlo, insultarlo o minacciarlo.

3) NORME E DIVIETI IN PISTA
3.1 Sorpassi e bagarre: sorpassi ragionati, che non danneggino (vettura o tempo) l'avversario; valutare bene le condizioni di sicurezza prima di tentarli.
3.2 Comportamento in pista: chi è davanti deve considerare che l'avversario possa tentare il sorpasso (la "traiettoria ideale" non vale in bagarre). Due vetture sono in BAGARRE quando il pilota che attacca supera con le ruote anteriori le ruote posteriori dell'avversario prima di una staccata (da valutare comunque se il sorpasso è fattibile).
3.2.1 Comportamento con vetture in bagarre: chi è all'esterno tiene la traiettoria esterna per tutta la curva, chi è all'interno la più interna possibile, senza invadere lo spazio altrui; nelle chicane i diritti di traiettoria si invertono a metà curva.
3.2.2 Contatti con vetture in bagarre: i giudici valutano il punto del contatto. Contatto all'interno → colpa del pilota esterno che ha invaso la traiettoria. Contatto all'esterno → colpa del pilota interno. Contatto al centro → concorso di colpa, da valutare chi ha più colpa.
3.2.3 Comportamento post sorpasso: dopo un sorpasso bisogna conquistarsi un margine prima di tornare sulla traiettoria ideale, perché l'avversario può riprendersi la posizione.
3.2.4 Comportamento con vetture non in bagarre: il pilota dietro non ha diritto al sorpasso; il pilota davanti deve comunque evitare danni non dovuti lasciando spazio a un sorpasso più azzardato del consentito.
3.3 Cambi di traiettoria: una volta scelta la traiettoria in posizione di vantaggio, non si possono fare ulteriori cambi, specie quando l'avversario sta sorpassando e vicino alla frenata.
3.4 Vettura danneggiata: vietato fare bagarre/sorpassi con gomma bucata; con ala danneggiata si può tentare di tenere la posizione assumendosi il rischio. Non è obbligatorio lasciar passare un avversario solo perché ha gomme più fresche.
3.5 Tempo da rispettare in griglia: vietato premere il tasto A prima del via libera di un responsabile (poi 1 minuto + 30 secondi del gioco).
3.6 Formation Lap: vietato sorpassare; vietato anche creare troppo distacco dal pilota davanti.
3.7 Tamponamenti: chi è davanti può rallentare/frenare prima del solito, specie alla prima staccata; chi è dietro deve stare attento, senza eccedere nelle frenate quando non serve.
3.7.1 Lift and coast: consentito solo se effettuato in sicurezza.
3.8 Regime di Safety Car e bandiere: seguire la SC senza allontanarsi (luci accese) o affiancarsi; a luci spente il leader detta l'andatura senza manovre scorrette (frenate/sterzate improvvise). Attenzione: il gioco può assegnare penalità automatiche anche per un minimo contatto in regime di SC.
3.8.1 Divieto di sorpasso con bandiera gialla: vietato sorpassare (anche i doppiati) in regime di SC, VSC o bandiera gialla, anche sfruttando eventuali bug.
3.8.1 Delta SC e VSC: si può rallentare un minimo, ma senza esagerare, mantenendo un delta consono a una gara di F1.
3.9 Bandiere blu e doppiati: lasciar passare rapidamente chi sopraggiunge con bandiera blu; per doppiare serve un passo nettamente superiore in ogni punto della pista (non solo in scia/DRS). I doppiati diventano trasparenti ma devono comunque agevolare il doppiaggio.
3.10 Comportamento in qualifica: vietato ostacolare un altro pilota; fuori dal giro lanciato bisogna spostarsi per tempo.
3.11 Divieto di tagliare la pista in qualifica: vietato tagliare sezioni di pista per risparmiare tempo, in ogni fase della sessione.
3.12 Ingresso in pitlane: superato il paletto divisorio non si può più tornare indietro (in pista o in corsia box); chi rientra ai box seguito da vicino deve tenersi stretto al bordo per segnalare l'intenzione.
3.13 Rientro in pista: dopo un'uscita di pista, rientro prudente con attenzione a chi arriva da dietro; chi è fuori pista non deve intralciare chi è regolarmente in pista.
3.14 Reimposta in pista: vietato l'uso della funzione "reimposta in pista" durante tutte le sessioni del GP.
3.15 Abbandono della lobby: nessuna penalità prevista, ma si preferisce non vedere tutti i ritirati abbandonare la lobby.
3.16 Ritiro volontario in pista: concesso solo entrando prima ai box (pit lane).
3.17 Divieto di mettere in pausa: vietato in qualifica e in gara (specie formation lap e SC), salvo brevi istanti per registrare una clip.
3.18 Manovre disgustose: punite severamente manovre inutili e pericolose (donuts, escursioni fuori pista, senso contrario, ecc.), specie se causano una Safety Car.

4) CONNESSIONI E LAG
4.1 Requisiti minimi: download > 25 Mb, upload > 10 Mb, ping < 80 ms, perdita pacchetti 0% se non in Wi-Fi, potenza segnale > 100%, NAT aperto (validi solo con cavo ethernet o Wi-Fi diretti al modem principale, non a un ripetitore). Consigliato bloccare il caricamento automatico delle clip. Chi lagga ripetutamente può essere allontanato dal campionato (decisione dei soli Admin).

NOTA GENERALE DEL REGOLAMENTO: per situazioni non previste o esagerate, lo staff può prendere decisioni non previste dal regolamento. La non conoscenza di una regola non scusa un richiamo o una penalità, anzi aggrava la posizione.$reg$),
('campionati', 'Regolamento Campionati F1 2026/27', $reg$Rev. 0, 24 agosto 2026.

1) STRUTTURA DEI CAMPIONATI
1.1 Due stagioni ("Season"): Season 1 da 10 Round, Season 2 da 12 Round.
1.2 Categorie: Formula 1, Formula 2, Formula 3, ecc.
1.3 Composizione e assenze: 22 piloti per categoria, impegno minimo 70% del campionato (su 10 gare, 3 assenze consentite); assenze ripetute e immotivate nel finale di stagione non sono ben viste.
1.4 Programma: gare ufficiali lunedì, mercoledì e giovedì.
1.5 Orario: inizio gara e start lobby alle 22:15, senza eccezioni.
1.6 Punteggi Gran Premio: 1°=25, 2°=18, 3°=15, 4°=12, 5°=10, 6°=8, 7°=6, 8°=4, 9°=2, 10°=1, 11°-20°=0; Pole Position +1; Fastest Lap +1 (solo se il pilota è in TOP 10 a fine gara). Punti solo a chi taglia il traguardo.
Punteggi Sprint Race: 1°=8, 2°=7, 3°=6, 4°=5, 5°=4, 6°=3, 7°=2, 8°=1, 9°-20°=0, Fastest Lap +0.
1.7 Sprint Race: griglia Sprint da qualifica Sprint, griglia Gara da qualifica Gara (QSpr-Spr-Q-R); distanza di gara ridotta al 35% quando c'è la Sprint.

2) TEST PRECAMPIONATO
2.1 Due test obbligatori: Time Trial (3 giri validi, foto del direttore di gara) e Lobby multigiocatore (qualifica + gara 25%, niente scia in qualifica; dopo il 1° giro tutti gomma HARD, passo gara simulato, gap iniziale ~10s).
2.2 Test lobby dal lunedì al venerdì, due turni serali (21:30 e 22:30).
2.3 Lobby test: qualifiche brevi (18 min), gara breve (25%); niente collisioni/danni/Safety Car/bandiera rossa, solo taglio curva; vetture F1 World pari prestazioni.
2.4 Telemetria F1 26 obbligatoria nei test e in tutto il campionato: chi non la attiva vede la sessione invalidata.
2.5 Punteggi test per posizione, sommati; i migliori entrano nelle categorie più alte (es. primi 16 + 6 di diritto in F1). Parità: miglior piazzamento, poi somma tempi più bassa.
2.6 Scelta scuderie: coppie di piloti per punteggio test sommato, vettura scelta per merito di squadra (salvo diritto di precedenza dal campionato precedente).
2.7 Numero pilota: priorità anzianità nella categoria, poi punteggio ai test.

3) LOBBY GRAN PREMIO
3.1 Sessione Grand Prix Multiplayer.
3.2 Regole di lobby pubblicate sul Drive DSP.
3.2.1 Restrizioni aiuti: sterzata NO, frenata assistita NO, ABS SI, controllo trazione COMPLETO, traiettoria dinamica COMPLETO, cambio AUTOMATICO, aiuto ai box NO, aiuto rilascio ai box NO, aiuto ERS NO, Modalità S NO.
3.3 La lobby inizia al 1° caricamento; qualifica termina a 18 minuti; gara inizia al caricamento per la griglia prima del Formation Lap.
3.4 Problemi alla lobby: riavvio/rinvio deciso da Admin+moderatori+responsabili lobby, comunicato su Discord; in caso di rifacimento, abbandonare in fretta la lobby problematica senza polemiche.
3.5 Lobby da rifare se: gravi problemi alla diretta prima della gara, instabilità/crash di più piloti, errore nelle impostazioni (es. taglio curva non rigoroso).
3.5.1 Può ripartire da zero o dai risultati di qualifica (solo gara, griglia da editor); meteo reimpostato su Dinamico (può cambiare rispetto alla prima lobby).
3.6 GP rinviabile per problemi comprovati a server o lobby/Host.
3.7 Pilota con problemi di caricamento/connessione: invitato ad abbandonare la lobby rapidamente.
3.8 GP valido senza rinvio in caso di gravi problemi: dal 10° giro ed entro 50% gara → punti al 25%; 50-75% → punti al 50%; oltre 75% → punti al 100%.

4) ABBANDONO DURANTE IL GRAN PREMIO
4.1 Divieto di rientro: dopo un crash, una sola possibilità di rientro SOLO in qualifica (non in gara) per gara, valida fino allo scadere del tempo di qualifica (escluso il tempo per completare la sessione); i responsabili invitano i piloti solo durante la creazione lobby (22:00-22:15).
4.2 Abbandono della lobby: non penalizzabile, ma solo se strettamente necessario (niente rientro dopo).

5) SOSTITUZIONI E WILD CARD
5.1 Indisponibilità: da segnalare entro le 20:00 del giorno di gara; cancellabile comunicandolo ai responsabili entro le 21:00. Un pilota squalificato non è indisponibile e non è sostituibile.
5.2 Sostituti dalla 1ª gara: in F1 sostituiscono i piloti F2, in F2 i piloti F3, ecc. Ordine: il primo assente sostituito dal primo disponibile; priorità alle vetture assenti poi a quelle abbandonate nel campionato. Candidatura nel canale "indisponibilità" con Gamertag. Risultato valido per la classifica costruttori. Vetture squalificate non sostituibili.
5.3 Penalità ai sostituti: chi causa incidenti da sostituto riceve penalità su patente e in secondi (scontata nella stessa gara); gli admin valutano se potrà continuare a sostituire.
5.4 Wild Card: piloti ufficiali senza scuderia assegnata tra i 22.
5.4.1 Svolgono gli stessi test precampionato per l'assegnazione alla categoria.
5.4.2 Iniziano come sostituti; diventano titolari se il pilota iniziale abbandona o viene allontanato, entrando in classifica con i punti già fatti nelle sostituzioni.
5.5 Casi estremi: il giudice di categoria non può sostituire nella propria categoria; vetture squalificate non prendibili da sostituti.

6) RISULTATI E RICONOSCIMENTI
6.1 Campione pilota: più punti a fine stagione. Campione costruttori: team con più punti.
6.2 Pari merito: decide prima il maggior numero di vittorie, poi di 2° posti e piazzamenti successivi; si valutano prima i risultati di Gara, poi di Sprint.
6.3 Promozioni: i primi 3 F1 restano in F1 senza test; i primi 3 F2 promossi in F1 senza test; i primi 3 delle categorie inferiori svolgono comunque i test (per poter salire anche oltre la promozione diretta).
6.4 Riconoscimenti: i campioni costruttori F1 scelgono la vettura la stagione dopo se restano compagni di squadra nella stessa categoria, altrimenti il diritto passa al campione piloti F1. Altri premi comunicati in seguito.

7) GIUDICI E SEGNALAZIONI
7.1 Niente giustizia privata: registrare la clip e usare il FORM DI SEGNALAZIONE su Discord.
7.2 Commissioni dei giudici: 2-3 membri di altri campionati, candidabili da chiunque (richiesta massima serietà), istruiti dagli admin/moderatori per un metodo uniforme; eventuale staff di supervisione se i numeri lo permettono.
7.3 Tempistiche per categoria (giorno della settimana, h 23:59:59): DSP Formula 1 — segnalazione martedì, difesa mercoledì, responso giovedì. DSP Formula 2 — segnalazione giovedì, difesa venerdì, responso sabato. DSP Formula 3 — segnalazione venerdì, difesa sabato, responso domenica.
7.4 Invio delle clip: segnalazione entro 24h dalla gara (round, piloti coinvolti, giro, descrizione, eventuale clip/immagine); altre 24h di tempo per la difesa del segnalato (codice ID + versione dei fatti + eventuale materiale).
7.5 Modus operandi dei giudici: si valuta prima il danno provocato, poi la pericolosità della manovra. Penalità possibili: Warning (situazioni senza danno; 2 Warning = -1 punto patente); decurtazione punti patente; secondi di penalità per il danno; reprimenda per ostruzionismo in qualifica (+ eventuali secondi per danni; 2 reprimende = partenza dall'ultima posizione al prossimo GP utile); posizioni di penalità per scorrettezze negli ultimi giri; squalifica dal GP o partenza dall'ultima posizione al prossimo GP utile per situazioni gravi. In classifica si applicano prima i secondi, poi le posizioni. Penalità in Sprint scontate nella stessa Sprint (o alla prima gara utile se il pilota si è ritirato in Sprint).
7.6 Recidività: per piloti recidivi i giudici possono aumentare la pena prevista.
7.7 Penalità del gioco: non rimovibili dai giudici; le segnalazioni che chiedono la revisione di una penalità del gioco sono scartate a priori (per casi davvero gravi, revisione possibile solo dagli Admin).

8) ALTRE NORME E DIVIETI
8.1 Buchi regolamentari: non sfruttabili, anche se non esplicitamente previsti; verranno presi provvedimenti.
8.2 Glitch/bug: severamente vietato sfruttarli durante i GP.
8.3 Sospensione/espulsione: possibile per vari motivi a discrezione degli admin (es. lag eccessivo, comportamenti non consoni).
8.4 Modalità immersiva obbligatoria per i Pit Stop.

9) PATENTE A PUNTI
9.1 Punteggio iniziale: 5 punti per ogni nuovo pilota; i punti patente si sottraggono indipendentemente dalle altre penalità (es. manovra grave senza danno: -2/3 punti patente senza secondi).
9.2 Azzeramento: squalifica al GP successivo, si riparte dagli attuali punti +2; valutazione a fine campionato (possibile espulsione o percorso con il team di Valutazione).
9.3 Patente senza scadenza (dalla Season 1 2022): Season unica → punti del campionato precedente +1 a inizio campionato +1 nella pausa invernale; Doppia Season → punti del campionato precedente +1 a inizio campionato. Massimo 8 punti patente.

NOTA GENERALE DEL REGOLAMENTO: per situazioni non previste o esagerate, lo staff può prendere decisioni non previste dal regolamento. La non conoscenza di una regola non scusa un richiamo o una penalità, anzi aggrava la posizione.$reg$)
on conflict (key) do nothing;
