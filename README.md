# DSP eSport Manager

Gestionale dei campionati **DSP eSport Community**: applicazione desktop per Windows (Tauri 2 + React + TypeScript) con database centralizzato su Supabase.

**Versione attuale: 0.66.0** (28/12/2026)

---

## Cosa fa

| Area | Funzioni |
|---|---|
| Comunicati | Comunicati ufficiali della direzione gara con numero progressivo, tipo (informativo, regolamento, penalità, urgente), gara e categoria collegate, testo con elenchi e grassetto, firma personalizzabile; si pubblicano su Discord da Esportazioni come immagine DSP |
| Accesso e utenti | Login con email **o nome utente** (account senza email, per esempio dei giudici), "ricorda accesso", massimo 5 amministratori, collaboratori con permessi per modulo (vedi / crea / modifica / elimina / approva), **Registro operazioni** non modificabile (chi ha fatto cosa e quando, con filtri e dettaglio prima/dopo) |
| Anagrafica iscritti | Sezione **Generale**: tutti gli iscritti DSP (una scheda per persona), con i giochi a cui partecipano (F1, Le Mans Ultimate o entrambi) e i contatti riservati agli amministratori. In ogni gioco, la voce **Piloti** mostra solo chi gioca a quel gioco |
| Gestionale sportivo | Giochi (F1, Le Mans Ultimate), campionati, stagioni, categorie con logo, team con colori, anagrafica piloti, iscrizioni (Pilota ufficiale / Wild card), calendario con circuiti |
| Contatti piloti | Email e telefono visibili **solo agli amministratori** |
| Risultati di gara | Solo staff (amministratori e collaboratori con il permesso). Lettura automatica, dentro l'app, della **schermata dei risultati del gioco** ("Risultati (totali)", Gara e Sprint): posizioni, piloti, team, griglia, soste, distacchi, penalità, pole e giro veloce (il tempo in viola; si segna solo se chi l'ha fatto è classificato entro i primi 10, altrimenti né tempo né punto). I punti non si leggono dal PNG: li calcola il regolamento. La scuderia degli iscritti è sempre quella dell'iscrizione. Si scelgono **tutti i PNG insieme** (fine qualifiche, premi di fine gara, prima e seconda schermata della gara), letti **in parallelo**, anche se catturati dal telefono o dalla diretta: le righe ripetute si contano una volta sola, le posizioni mancanti vengono segnalate, il **tempo della pole** si prende dalla fine qualifiche e il **pilota del giorno** dai premi. Una schermata non riconosciuta viene scartata con un messaggio. **Controlli incrociati**: distacchi in ordine con le posizioni (la casella sospetta viene riletta), griglia da 1 al numero di piloti. **Controllo con l'IA** (si può spegnere): solo quando la lettura sul dispositivo ha dubbi, la tabella viene letta anche da Groq e le due letture si confrontano, con un avviso dove sono diverse. Accanto a "Salva risultato" l'avviso **Modifiche non salvate** ricorda che le righe lette non sono ancora nel database. Resta letto anche il vecchio PNG DSP. Controllo e conferma; risultati provvisori / ufficiali |
| Classifiche | Piloti e costruttori calcolate dal database (regolamento 1.6 e 6.2), wild card e sostituti secondo il 5.4.2. La classifica piloti mostra anche i **punti gara per gara** (una colonna per ogni appuntamento, con piazzamento, ritiri e squalifiche) |
| Race Control | Segnalazioni create dai piloti (dalla propria area) o **importate in automatico ogni 10 minuti dal modulo Google** già in uso (oltre all'importazione CSV manuale, sempre disponibile, e a un pulsante "Controlla modulo adesso" per non aspettare); lo staff non crea più segnalazioni a mano da qui. Difese (con link a immagini e **video**), scadenze del regolamento 7.3, decisioni dei giudici, **chat tra giudici** per discutere ogni segnalazione (l'IA risponde solo se interpellata). **Suggerimento IA**: per ogni pilota coinvolto, un pulsante chiede all'IA (**Groq**, gratuito) un'analisi e una proposta di decisione (legge segnalazione, difese, immagini allegate, precedenti simili, patente del pilota e il regolamento; i video restano link per il giudice); il giudice la usa per precompilare il modulo, la verifica, la modifica se serve e registra sempre lui la decisione finale. **Giudici per categoria**: un account guest può essere limitato a una o più categorie (nessuna selezione = vede tutto, come sempre) |
| Penalità | Registro di tutte le decisioni della stagione con **totale per pilota** e filtri per gara e pilota; secondi, posizioni, squalifica, punti patente, warning, reprimende, ultima posizione, punti in classifica; annullabili. In Race Control e qui la penalità si può applicare a **qualsiasi gara del calendario**, anche prima che il risultato sia caricato |
| Reclami e ricorsi | Solo il pilota coinvolto in una decisione dei giudici può reclamarla, dalla propria area, entro **48 ore** dalla decisione. Lo staff accoglie o respinge con una risposta scritta; un reclamo accolto registra solo l'esito, la decisione va comunque corretta o annullata a mano in Penalità o Race Control |
| Regolamenti | Testo integrale dei due regolamenti DSP (generale e campionati), modificabile da chi ha il permesso; è lo stesso testo che legge il Suggerimento IA di Race Control. Riquadro con quante proposte del Suggerimento IA sono state usate senza modifiche, usate ma modificate o mai usate |
| Patenti a punti | Saldo automatico (massimo 8, a 0 si salta un GP e si riparte da 3), 2 warning = -1 punto, storico movimenti |
| Assenze | Indisponibilità, conteggio assenze, sanzioni **proposte** allo staff (conferma o scarta). Da Suzuka (14/12/2026) l'assenza non segnalata entro le 20:00 si sanziona **da sola** quando si salva il risultato della Gara (migrazione 0065); si annulla da Penalità |
| Statistiche e Hall of Fame | Statistiche per pilota e confronto, albo d'oro dal 2017, vittorie di sempre, record |
| Esportazioni | **Immagine della classifica nello stile DSP** (piloti e costruttori insieme, una colonna per gara con la bandiera, celle colorate per 1°/2°/3°, vincitore Sprint, pole, giro veloce, warning, DNF/DSQ/DNP, legenda). Classifiche e risultati di gara con la **stessa grafica** (podio oro/argento/bronzo, pilota sul colore della vettura, segno colorato del team). "Gara + classifiche" esporta insieme risultato, classifica piloti e costruttori. Immagine PNG e PDF a colori, Excel e CSV (solo dati); anche calendario, statistiche e decisioni |
| Discord | Pubblicazione nei canali del server DSP (immagine in stile DSP + testo) di classifiche, risultati, calendario, statistiche e decisioni (**senza motivazione**). Quando un risultato diventa ufficiale, risultato e classifiche partono in automatico nei canali scelti |
| Google Calendar | Indirizzi di calendario (iCal) da aggiungere una volta a Google Calendar, iPhone o Outlook: F1, F2, Le Mans Ultimate o tutto. Si aggiornano da soli (gare in ora italiana, circuito, link alla diretta e al video) |
| Twitch (DSP Live TV) | Stato della diretta in Dashboard, avviso automatico su Discord quando parte la diretta, video registrato collegato da solo alla gara nel calendario, titolo della diretta impostato da solo prima della gara. Controllo ogni 2 minuti anche ad app chiusa |
| Le Mans Ultimate | Modulo Stint (calcolatore e piani salvati), albo d'oro LMU, gare online ufficiali delle prossime 24 ore (filtro per livello), special events ufficiali letti ogni giorno dalla pagina ufficiale (nuovi eventi e "TBA" aggiornati da soli, mai sopra le modifiche dello staff), chiusi da soli a fine settimana, evento "In corso" e "Prossimo" evidenziati, presenze dei piloti (ci sono / forse / no, classe, fasce orarie), equipaggi da 2-3 piloti con avvisi, avviso in Dashboard, pubblicazione su Discord di presenze ed equipaggi |
| **Versione Android** | Stessa app (staff e area piloti) sul telefono: menu a scomparsa con barra in alto, tabelle scorrevoli, esportazioni tramite "Condividi". Si installa da un file **APK** (non Play Store); gli aggiornamenti si scaricano da "Cerca aggiornamenti". Costruita dal workflow "Build APK Android" |
| Lingua | Italiano o inglese, scelta da ogni utente (in basso a sinistra o nella schermata di accesso) e salvata nel profilo. Si traduce l'interfaccia, comprese immagini, PDF ed Excel esportati; i dati (nomi, note, decisioni, regolamenti) restano come sono |
| Grafica | Tema scuro e chiaro, piloti mostrati sul colore della vettura. Regola: tutto ciò che l'app produce è a colori, mai in bianco e nero |
| **Area piloti** | I piloti si registrano da soli (email, password, nickname); lo staff approva la richiesta in **Anagrafica iscritti → Richieste di accesso piloti** e la collega alla scheda giusta (nuova o già presente). Da lì il pilota vede solo la propria area: calendario, risultati ufficiali, classifiche, Hall of Fame, le proprie statistiche, patente e decisioni **con motivazione (solo le sue)**; può segnalare da solo l'indisponibilità (entro le 20:00 del giorno di gara), le presenze a Le Mans Ultimate (ci sono / forse / no, classe, fasce orarie) e inviare segnalazioni e difese. Non vede l'anagrafica degli altri, i contatti, il registro operazioni né le decisioni altrui |
| Menu dello staff | Diviso in **"Visibile anche ai piloti"** (calendario, classifiche, statistiche, Hall of Fame, special events) e **"Gestione (solo staff)"** (campionati, categorie, piloti, team, risultati di gara, Race Control, penalità, patenti, esportazioni, Twitch) |

Regola generale: **gli amministratori possono modificare a mano qualsiasi dato**. I controlli sportivi sono avvisi, mai blocchi, e ogni modifica finisce nel registro operazioni.

---

## Come si aggiorna l'app

**Dalla versione 0.14.0 gli aggiornamenti arrivano dall'app**: in basso a sinistra **Cerca aggiornamenti** (l'app controlla anche da sola all'avvio). Con **Aggiorna ora** scarica il nuovo installer, lo apre e si chiude: basta completare l'installazione.

Per pubblicare una versione: **Actions → Build installer Windows → Run workflow** con la spunta **Pubblica come aggiornamento**. Serve una sola volta il codice `RELEASE_TOKEN` (stesso valore) in GitHub → Settings → Secrets and variables → Actions → Secrets e in Supabase → Edge Functions → Secrets.

Con la stessa spunta, la build crea/aggiorna anche una **Release su GitHub** (tab "Releases" del repository): titolo con il numero di versione, il changelog preso dalla sezione "### VERSIONE" di [CHANGELOG.md](CHANGELOG.md) come note della release, e l'installer `.exe` allegato per chi vuole scaricarlo direttamente da lì. Succede in automatico, nessuna azione manuale richiesta oltre alla spunta già citata.

Installazione manuale (prima volta o in alternativa):

1. Caricare su GitHub **il contenuto** dello zip (cartelle `src`, `src-tauri`, `public`, `scripts`, `supabase` e i file) nella **pagina principale** del repository, non dentro una cartella in più.
2. **Actions → Build installer Windows → Run workflow** (avvio nuovo, non "Re-run").
3. A pallino verde: scaricare l'installer dagli Artifacts e installarlo.

Non cancellare il repository: contiene le variabili `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`.

## Database (Supabase → SQL Editor)

Le migrazioni si eseguono **una volta, in ordine**. Ognuna ha (quasi sempre) un file di test che risponde con un "errore voluto" contenente l'elenco dei test: i dati di prova vengono annullati.

| N. | File | Contenuto | Test |
|---|---|---|---|
| 0001 | `migrations/0001_foundation.sql` | Utenti, permessi, registro operazioni | `tests/0001_foundation_tests.sql` (23) |
| 0002 | `migrations/0002_sports_schema.sql` | Giochi, campionati, stagioni, categorie, team, piloti, iscrizioni, calendario | `tests/0002_sports_tests.sql` (21) |
| 0003 | `migrations/0003_seed_f1_26.sql` | Dati iniziali DSP F1 26 Season 1 | – |
| 0004 | `migrations/0004_seed_drivers_season1.sql` | Piloti e iscrizioni (nomi reali: **non incluso nel repository**) | – |
| 0005 | `migrations/0005_calendar_f1_f2.sql` | F1 il lunedì, F2 il mercoledì | – |
| 0006 | `migrations/0006_driver_contacts.sql` | Contatti riservati agli amministratori | `tests/0006_contacts_tests.sql` (11) |
| 0007 | `migrations/0007_entry_role.sql` | Pilota ufficiale / Wild card | – |
| 0008 | `migrations/0008_results.sql` | Risultati, punteggi, classifiche | `tests/0008_results_tests.sql` (25) |
| 0009 | `migrations/0009_hall_of_fame.sql` | Hall of Fame e statistiche | – |
| 0010 | `migrations/0010_race_control.sql` | Race Control, decisioni, patente a punti | `tests/0010_race_control_tests.sql` (21) |
| 0011 | `migrations/0011_absences.sql` | Indisponibilità e assenze | `tests/0011_absences_tests.sql` (10) |
| 0012 | `migrations/0012_discord.sql` | Canali Discord e storico pubblicazioni | `tests/0012_discord_tests.sql` (10) |
| 0013 | `migrations/0013_twitch.sql` | Twitch: impostazioni, stato diretta, link nel calendario, controllo ogni 2 minuti | `tests/0013_twitch_tests.sql` (16) |
| 0014 | `migrations/0014_lmu.sql` | Le Mans Ultimate: special events Q4 2026, presenze, equipaggi, permesso "Le Mans Ultimate" | `tests/0014_lmu_tests.sql` (16) |
| 0015 | `migrations/0015_driver_games.sql` | Giochi dei piloti (F1 / Le Mans Ultimate / entrambi) | `tests/0015_driver_games_tests.sql` (8) |
| 0016 | `migrations/0016_auto_events.sql` | Eventi che si aggiornano da soli: special events dalla pagina ufficiale e chiusi a fine settimana, gare F1 "Disputato" col risultato ufficiale | `tests/0016_auto_events_tests.sql` (11) |
| 0017 | `migrations/0017_calendar_feed.sql` | Calendario per Google Calendar (iCal) | `tests/0017_calendar_feed_tests.sql` (11) |
| 0018 | `migrations/0018_app_releases.sql` | Versioni pubblicate dell'app e spazio privato "aggiornamenti" | – |
| 0019 | `migrations/0019_profile_language.sql` | Lingua scelta da ogni utente | – |
| 0020 | `migrations/0020_driver_area.sql` | Area piloti: ruolo "driver", richieste di registrazione e approvazione, funzioni `pilota_*` (consultazione, indisponibilità, presenze LMU, segnalazioni e difese) | `tests/0020_driver_area_tests.sql` (33) |
| 0021 | `migrations/0021_appeals.sql` | Reclami e ricorsi: tabella `appeals`, funzione `pilota_submit_appeal` (entro 48 ore, solo la propria decisione), `pilota_licence` aggiornata con `can_appeal`/`appeal` | `tests/0021_appeals_tests.sql` (10) |
| 0022 | `migrations/0022_race_control_ai.sql` | Tabella `regulations` (testo dei due regolamenti DSP, modificabile) e tabella `race_control_ai_suggestions` (storico dei suggerimenti IA) | `tests/0022_race_control_ai_tests.sql` (7) |

Stato sul database DSP: **tutte eseguite, tutti i test superati**.

### Test automatici

- Per risparmiare i minuti gratuiti di GitHub Actions (2.000 al mese, repository privato) i controlli non partono più a ogni invio sui rami di lavoro, ma solo sulle pull request e su `main`; un nuovo invio sulla stessa pull request annulla il controllo vecchio. I rilasci si fanno raggruppando più modifiche (circa 31 minuti l'uno).
- **Test** (sulle pull request e su `main`): controllo dei tipi e test della logica dell'app (`npm test`, file `src/**/*.test.ts`).
- **Test database** (a ogni modifica di migrazioni o test SQL): su un Postgres **vuoto creato per l'occasione** esegue tutte le migrazioni, con dati inventati al posto della 0004, e tutti i file di `tests/`. Ogni test gira subito dopo la sua migrazione e poi di nuovo sul database completo, per scoprire se una migrazione nuova ha rotto qualcosa di vecchio. Non tocca mai il database vero e non usa segreti. Le parti di Supabase che servono (utenti, `auth.uid()`, bucket, pg_cron, pg_net) sono simulate in `supabase/ci/`. In locale: `bash scripts/test-db.sh` con le variabili `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` di un Postgres di prova.
- **Controllo pagine** (sulle pull request e su `main`): costruisce l'app e la apre con un Supabase **finto** e dati inventati (`scripts/ui-check/mock-data.cjs`), senza database vero né segreti. Visita tutte le pagine dello staff e dell'area piloti, a misura di telefono (Pixel 7) e di computer, e diventa rosso se una pagina va in errore o resta vuota, oppure se qualcosa esce dallo schermo. Bersagli piccoli e testi minuscoli sono solo avvisi. Il riepilogo è nella pagina dell'esecuzione; gli screenshot di tutte le pagine sono negli "Artifacts". In locale: `npm run build` con `VITE_SUPABASE_URL=https://example.supabase.co`, poi `npx vite preview --port 1420` e `node scripts/ui-check/check-pages.cjs uscita`. Pagina o voce di menu nuova: se legge tabelle o funzioni del database nuove, aggiungi i loro dati finti in `mock-data.cjs`.
- Il test `tests/0039_function_grants_tests.sql` controlla anche, a ogni modifica, che **nessuna funzione con privilegi elevati resti eseguibile da tutti** e che le funzioni "da amministratore" (quelle con `p_actor`) siano chiamabili solo dal server. Ogni funzione nuova va quindi aperta esplicitamente con `revoke all … from public, anon;` e `grant execute … to authenticated;` (oppure `to service_role` se la chiama solo una funzione server).

| N. | File | Contenuto | Test |
|---|---|---|---|
| 0039 | `migrations/0039_function_grants.sql` | Chiude `admin_set_judge_categories` all'app: la può usare solo la funzione server admin-users (prima un collaboratore poteva togliersi il limite di categoria da giudice) | `tests/0039_function_grants_tests.sql` (8) |
| 0040 | `migrations/0040_category_policies.sql` | Limite di categoria dei giudici corretto: prima un giudice limitato senza il permesso "Calendario" vedeva tutte le categorie, e in chat chiunque limitato vedeva le chat delle altre categorie | `tests/0040_judge_categories_tests.sql` (14) |
| – | – | Test delle migrazioni 0024–0038 senza test proprio: comunicati, stint e albo d'oro LMU, piani stint, classifiche di partenza, funzioni di statistica | `tests/0038_staff_features_tests.sql` (18) |
| – | – | Test account: accesso con Discord/Google, richiesta di accesso dei piloti, profilo e avatar | `tests/0038_accounts_tests.sql` (17) |
| 0041 | `migrations/0041_profile_initials_color.sql` | Avatar con le iniziali su un colore a scelta | `tests/0041_profile_initials_tests.sql` (4) |
| 0042 | `migrations/0042_announcements_publish_only.sql` | Comunicati: chi ha solo "Esportazioni" li segna come pubblicati su Discord ma non li modifica | `tests/0042_announcements_publish_tests.sql` (7) |
| 0043 | `migrations/0043_pulizia_database.sql` | Pulizia: funzioni dei trigger chiuse, indici sui collegamenti, regole di accesso più veloci, via le vecchie tabelle vuote dello schema public | `tests/0043_pulizia_database_tests.sql` (9) |
| 0044 | `migrations/0044_audit_penalita_e_controlli.sql` | Audit: penalità sui risultati limitate alla categoria del giudice; nuovi controlli (distacchi impossibili, tempo del vincitore, gare passate in programma, disputate senza risultato); niente falsi avvisi sui punti PNG letti male | `tests/0044_audit_penalita_e_controlli_tests.sql` (18) |
| 0045 | `migrations/0045_salute_del_sistema.sql` | Salute del sistema (fase A): funzione `system_health()` in sola lettura, solo per amministratori (attività programmate, chiamate, sincronizzazioni, IA, Discord, aggiornamenti, spazio, qualità dati) | `tests/0045_salute_del_sistema_tests.sql` (9) |
| 0046 | `migrations/0046_registro_eventi.sql` | Registro eventi di sistema (fase B): tabella `system_events` scritta solo dalle funzioni server (race-control-ai, aggiornamenti, discord-post), letta solo dagli amministratori; `system_health()` con errori dell'IA e ultimi eventi | `tests/0046_registro_eventi_tests.sql` (8) |
| 0047 | `migrations/0047_avvisi_di_sistema.sql` | Salute del sistema (fase C): argomento "system" per i canali Discord, attività `dsp-allarmi` ogni 10 minuti (avviso nel canale degli amministratori quando una voce è rossa, al massimo ogni 6 ore, e "tornato a posto"), eventi cancellati dopo 30 giorni | `tests/0047_avvisi_di_sistema_tests.sql` (14, solo database di prova) |
| 0048 | `migrations/0048_statistiche_carriera.sql` | Statistiche di carriera (fase A), sola lettura: `driver_career`, `team_career`, `career_totals`, `career_drivers`, `career_teams` (solo risultati ufficiali; penalità solo a staff con Penalità → Vedi e al pilota stesso) | `tests/0048_statistiche_carriera_tests.sql` (18) |

I dati personali (email, telefoni) non stanno nel repository: sono stati caricati una volta con un file a parte.

## Funzioni server (Supabase → Edge Functions)

| Nome | A cosa serve |
|---|---|
| `admin-users` | Creazione e gestione utenti (solo amministratori) |
| `discord-post` | Invio dei messaggi a Discord: legge l'indirizzo del canale sul server, così non passa mai dall'app |
| `aggiornamenti` | Versioni dell'app: GitHub carica l'installer in uno spazio privato (con il codice `RELEASE_TOKEN`), l'app chiede l'ultima versione e riceve un link temporaneo per scaricarla |
| `calendario` | Calendario iCal per Google Calendar (indirizzo pubblico con codice; un amministratore può cambiarlo o disattivarlo) |
| `lmu-sync` | Legge ogni giorno la pagina ufficiale degli special events di Le Mans Ultimate (e cerca da sola quella del trimestre successivo) e aggiorna gli eventi |
| `lmu-bop` | Controlla ogni ora la guida ufficiale di Le Mans Ultimate e salva ogni nuovo Balance of Performance (circuito per circuito) |
| `twitch` | Controllo della diretta (chiamata dal database ogni 2 minuti), avviso su Discord, video nel calendario, titolo della diretta. Richiede i secrets `TWITCH_CLIENT_ID` e `TWITCH_CLIENT_SECRET` |
| `registrazione` | Registrazione di un pilota: crea l'account (senza accesso) e la richiesta che lo staff approva in Anagrafica iscritti |
| `race-control-ai` | Suggerimento IA in Race Control: raccoglie segnalazione, difese, immagini, precedenti e patente, chiama Groq (gratuito; Gemini tolto il 09/12/2026) e restituisce una proposta di decisione. Richiede il secret `GROQ_API_KEY` |
| `png-reader` | Secondo lettore dei PNG di "Risultati di gara": riceve il ritaglio della classifica o la schermata dei premi e restituisce i dati letti da Groq (gratuito; senza riserva: Gemini tolto l'08/12/2026). Serve il permesso Risultati → Crea; le immagini non vengono salvate |
| `discord-bot` | Assenze e sostituti su Discord: pubblica un messaggio per settimana di gare (F1 e F2 insieme, alle 00:01 del giorno dopo l'ultima gara della settimana prima) con i pulsanti "Non ci sono", "Posso sostituire", "Annulla la mia scelta" e lo tiene aggiornato (chiamata dal database ogni 10 minuti e da Discord a ogni clic). Pubblica anche le gare LMU della settimana (martedì dalle 12:00) e le presenze per gli special events (`lmu.ts`, migrazione 0082). Richiede i secrets `DISCORD_BOT_TOKEN` e `DISCORD_PUBLIC_KEY` |
| `push` | Notifiche push agli amministratori (Android) quando arriva una richiesta da accettare: nuovo pilota su Discord da confermare e nuova richiesta di registrazione. La chiama solo il database (migrazione 0066), le manda con Firebase Cloud Messaging. Ogni amministratore sceglie quali ricevere in Impostazioni → Notifiche (migrazione 0067), dove vede e toglie anche i suoi telefoni. Toccando la notifica si apre la pagina del controllo. Richiede il secret `FCM_SERVICE_ACCOUNT` (JSON dell'account di servizio Firebase); l'app Android si compila con Firebase solo se su GitHub c'è il secret `GOOGLE_SERVICES_JSON` |
| `iscrizioni-sync` | Iscrizioni della stagione dal modulo Google: ogni 15 minuti (e con "Importa adesso" in Amministrazione → Staff e iscrizioni) legge le risposte del foglio come CSV e le passa a `dsp.signups_import` (migrazione 0079), che aggiorna l'anagrafica (email, telefono, Discord, ID EA, nome e cognome), aggiunge i piloti nuovi e l'elenco dello staff con i ruoli. L'id del foglio sta in `dsp.signup_settings` (mai nel codice); il foglio va condiviso "chiunque abbia il link può visualizzare". `verify_jwt` false: si autentica con il codice interno o con un amministratore collegato |
| `segnalazioni-sync` | Legge ogni 10 minuti le risposte del modulo Google delle segnalazioni e le trasforma in segnalazioni/difese vere in Race Control. Richiede il secret `GOOGLE_SHEETS_SERVICE_ACCOUNT` |

## Collegare un canale Discord

1. Su Discord: impostazioni del canale → **Integrazioni** → **Webhook** → **Nuovo webhook** → **Copia URL webhook**.
2. Nell'app (da amministratore): **Esportazioni** → in fondo **Canali Discord** → nome del canale, incolla l'indirizzo, spunta cosa pubblicarci → **Aggiungi canale** → **Prova**.
3. Può pubblicare chi ha il permesso **Esportazioni → Crea**.

## Collegare Twitch (DSP Live TV)

1. Su https://dev.twitch.tv/console → **Registra la tua applicazione**: nome a piacere, URL di reindirizzamento `http://localhost`, categoria "Application Integration", tipo client **Riservato**. Copiare **ID client** e generare un **Segreto client**.
2. Su Supabase → **Edge Functions → Secrets**: aggiungere `TWITCH_CLIENT_ID` e `TWITCH_CLIENT_SECRET` (mai nell'app, mai su GitHub, mai in chat).
3. Nell'app (da amministratore) → **Twitch**: scrivere il canale e salvare. Per il titolo automatico: **Collega account Twitch** con l'account del canale.
4. Per l'avviso di diretta: in **Esportazioni → Canali Discord** spuntare "Dirette Twitch" sul canale scelto.

## Collegare l'IA (Race Control e lettura dei PNG: Groq)

L'IA usa un solo servizio **gratuito**: **Groq**, modello Qwen 3.8 27B (legge anche le immagini), chiave `GROQ_API_KEY` (Supabase → Edge Functions → Secrets).

(Google Gemini, la vecchia riserva, è stato tolto il 09/12/2026 per scelta DSP: non rispondeva quasi mai in tempo. Il secret `GEMINI_API_KEY` non serve più. OpenRouter è stato provato e scartato: per creare la chiave chiede un limite di spesa.)

1. La chiave è già impostata su Supabase.
2. In **Race Control**, aprendo una segnalazione, c'è "Suggerimento IA" per ogni pilota coinvolto e la **chat tra giudici** con "Invia e chiedi all'IA": l'IA propone soltanto, il giudice verifica e registra sempre lui la decisione.
3. Il testo del regolamento che l'IA usa è quello della pagina **Regolamenti**: tenerlo aggiornato.
4. **Tempi**: la funzione risponde sempre entro circa 110 secondi (Supabase la interromperebbe a 150). Se Groq chiede di aspettare per il limite al minuto (fino a 35 secondi) la funzione aspetta e riprova; se non risponde, l'IA dà errore e il giudice può riprovare.
5. **Dati**: secondo il contratto di Groq i contenuti inviati via API non vengono usati per allenare i modelli.
6. I **video** allegati non vengono analizzati dall'IA: restano link che il giudice apre da sé.
7. Per cambiare modello basta modificare `GROQ_MODEL` in `supabase/functions/race-control-ai/index.ts` e ripubblicare la funzione.
8. **Lettura dei PNG** (dalla 0.57.0, scelta DSP dell'08/12/2026): la funzione `png-reader` usa la stessa chiave e lo stesso modello di Groq (da cambiare anche in `supabase/functions/png-reader/index.ts`). **Gemini qui non c'è più** (scelta DSP dell'08/12/2026: non rispondeva quasi mai in tempo). Se Groq chiede di aspettare per il limite al minuto (con le immagini intere scatta alla terza, ~2.600 token per immagine su 7.000 al minuto) la funzione aspetta fino a circa 30 secondi e riprova; se non basta, l'app legge sul dispositivo. Sul computer l'IA è solo un secondo lettore e viene chiamata **solo quando la lettura sul dispositivo ha dubbi** (caselle vuote, distacchi fuori ordine, righe perse): il piano gratuito di Groq permette poco testo al minuto. L'app confronta le due letture e segnala le differenze. Se Groq chiede di aspettare pochi secondi la funzione aspetta e riprova; se non risponde entro circa 45 secondi resta la sola lettura sul dispositivo. **Computer e telefono usano lo stesso metodo** (dalla 0.61.2, scelta DSP del 15/12/2026: sul telefono la lettura "prima l'IA" della 0.58.0 era meno precisa); sul telefono i PNG si leggono uno alla volta, quindi ci vuole più tempo. In "Risultati di gara" la casella **"Controllo con l'IA"** la spegne (scelta ricordata su quel dispositivo).

## Giudici per categoria (Race Control)

Dal 23/11/2026 un account "guest" può essere limitato a una o più categorie (es. un account "giudice F1" che vede e gestisce solo le segnalazioni, difese, decisioni e chat della categoria F1). Per impostazione predefinita nessun account è limitato: continua a vedere tutte le categorie esattamente come prima di questa funzione.

1. Pagina **Utenti** → pulsante "Permessi" sull'account guest interessato (nuovo o esistente) → sezione "Categorie Race Control".
2. **Nessuna categoria selezionata = l'account vede tutto**, come oggi. Selezionare una o più categorie per limitarlo a quelle.
3. Per avere giudici separati per F1/F2/F3 ecc., creare un account per categoria e assegnare a ciascuno solo la propria.
4. La restrizione vale anche per il Suggerimento IA e la chat IA di Race Control, non solo per le pagine della app.
5. Gli amministratori non sono mai limitati, qualunque cosa sia impostata (possono sempre vedere e modificare tutto).

## Segnalazioni automatiche dal modulo (Race Control)

Dal 23/11/2026 il modulo Google già in uso per le segnalazioni (uno per categoria, oggi F1 e F2) non cambia per i piloti: continuano a compilarlo esattamente come prima. Ogni risposta nuova — sia una nuova segnalazione sia una risposta a una segnalazione — viene letta automaticamente ogni 10 minuti e diventa una segnalazione/difesa vera in Race Control, pronta per i giudici con il Suggerimento IA esattamente come oggi.

1. **Collegamento (una volta per categoria)**: un account di servizio Google (non una persona) viene aggiunto come "Visualizzatore" sul foglio delle risposte del modulo, e il suo ID viene salvato su `dsp.categories.report_sheet_id`/`report_sheet_gid`. Questo è già fatto per F1 e F2; per una nuova categoria con modulo va ripetuto (chiedere a Claude/allo sviluppatore).
2. Il JSON della chiave dell'account di servizio sta **solo** nel secret di Supabase `GOOGLE_SHEETS_SERVICE_ACCOUNT`, mai nell'app, mai su GitHub, mai in chat.
3. In **Race Control**, per una categoria collegata, compare il pulsante "Controlla modulo adesso" (permesso Race Control → Crea) per non aspettare il prossimo controllo automatico, con l'esito dell'ultimo controllo subito sotto.
4. L'importazione via CSV resta disponibile come riserva manuale (es. se il collegamento automatico si ferma per qualche motivo).
5. Una risposta già letta non viene mai duplicata, anche rileggendo lo stesso modulo più volte (stessa impronta usata dall'importazione CSV: le due si accordano sulle stesse righe).
6. Una "Risposta a Segnalazione" si collega alla segnalazione originale tramite l'ID che il modulo genera per ogni riga (colonna "ID GENERATO"/"ID SEGNALAZIONE"); se il pilota lo digita in modo errato o non lo compila, la risposta non viene collegata e resta visibile nell'esito del controllo, per essere gestita a mano.
7. Round non ancora presenti nel calendario, o scritti in modo non riconoscibile, vengono saltati e segnalati nell'esito del controllo (non creano segnalazioni sbagliate).

## Backup del database

Il piano gratuito di Supabase non fa backup. Ogni domenica notte il workflow **"Backup database (settimanale)"**
(`.github/workflows/backup-db.yml`) fa una copia completa del database. La copia contiene tre file, come consiglia Supabase:
ruoli (`roles.sql`), struttura (`schema.sql`) e dati (`data.sql`).
- La copia **è cifrata** (AES-256) perché contiene i dati personali dei piloti: si apre solo con la frase segreta.
- La copia resta negli *Artifacts* dell'esecuzione per **90 giorni**, cioè circa 13 copie.
- Se una copia fallisce, GitHub manda un'email al proprietario del repository.
- Si può lanciare anche a mano: Actions → "Backup database (settimanale)" → **Run workflow**.

**Da fare una volta sola** (GitHub → Settings → Secrets and variables → Actions → *New repository secret*):
1. `SUPABASE_DB_URL`: su Supabase premi **Connect** e scegli **Session pooler**. Copia la stringa
   `postgresql://postgres.ifavpgrthpnfximuykaf:[YOUR-PASSWORD]@…pooler.supabase.com:5432/postgres` e metti al posto di
   `[YOUR-PASSWORD]` la password del database. Se l'hai dimenticata, la reimposti da Project Settings → Database.
   Se la password contiene simboli come `@ : / ? #`, conviene sceglierne una con solo lettere e numeri.
2. `BACKUP_PASSPHRASE`: una frase lunga a scelta, almeno 16 caratteri. **Conservala anche fuori da GitHub**, per esempio
   nel gestore di password: senza questa frase la copia non si può aprire.

**Ripristino** (solo in caso di disastro, meglio con l'aiuto di Claude Code):
1. Scarica l'artifact dall'esecuzione che vuoi e apri il file `.gpg`:
   `gpg -d dsp-backup-AAAA-MM-GG.tar.gz.gpg | tar xz` (chiede la frase segreta).
2. Su un progetto Supabase **nuovo o vuoto**, carica in ordine `roles.sql`, `schema.sql` e `data.sql`,
   seguendo la guida di Supabase "Restore a backup" (`psql … --single-transaction --variable ON_ERROR_STOP=1`).
3. Ripubblica le Edge Functions e reinserisci i segreti di Supabase: non sono nel database.

I file caricati (Storage, per esempio le immagini) non sono nella copia: sono già salvati altrove, come le Release su GitHub.

## Sicurezza

- Nell'app c'è solo la chiave **pubblica** di Supabase. La chiave segreta (service_role) non va mai nell'app né su GitHub.
- Ogni tabella è protetta da RLS: un collaboratore vede e modifica solo i moduli per cui ha il permesso, anche con chiamate dirette al database.
- I file esportati si salvano solo dove l'utente sceglie con "Salva con nome".
- Le chiavi di Twitch stanno solo nei secrets di Supabase; l'autorizzazione dell'account Twitch è salvata in una tabella che l'app non può leggere.
- Gli indirizzi dei canali Discord li vedono solo gli amministratori, non finiscono nel registro operazioni e l'invio passa dal server. I messaggi non possono menzionare @everyone, @here o ruoli.
- Il riconoscimento del testo dei PNG gira sul computer: nessuna immagine viene inviata fuori.

---

## Versioni

Le novità di ogni versione sono in [CHANGELOG.md](CHANGELOG.md).

---

## In programma
- Area piloti su iOS (Windows e Android ci sono già)
- Account senza email: verificare con il primo account giudice creato che Supabase accetti il dominio interno riservato (`.invalid`)
