# DSP eSport Manager

Gestionale dei campionati **DSP eSport Community**: applicazione desktop per Windows (Tauri 2 + React + TypeScript) con database centralizzato su Supabase.

**Versione attuale: 0.32.0** (29/11/2026)

---

## Cosa fa

| Area | Funzioni |
|---|---|
| Comunicati | Comunicati ufficiali della direzione gara con numero progressivo, tipo (informativo, regolamento, penalità, urgente), gara e categoria collegate, testo con elenchi e grassetto, firma personalizzabile; si pubblicano su Discord da Esportazioni come immagine DSP |
| Accesso e utenti | Login con "ricorda accesso", massimo 5 amministratori, collaboratori con permessi per modulo (vedi / crea / modifica / elimina / approva), **Registro operazioni** non modificabile (chi ha fatto cosa e quando, con filtri e dettaglio prima/dopo) |
| Anagrafica iscritti | Sezione **Generale**: tutti gli iscritti DSP (una scheda per persona), con i giochi a cui partecipano (F1, Le Mans Ultimate o entrambi) e i contatti riservati agli amministratori. In ogni gioco, la voce **Piloti** mostra solo chi gioca a quel gioco |
| Gestionale sportivo | Giochi (F1, Le Mans Ultimate), campionati, stagioni, categorie con logo, team con colori, anagrafica piloti, iscrizioni (Pilota ufficiale / Wild card), calendario con circuiti |
| Contatti piloti | Email e telefono visibili **solo agli amministratori** |
| Risultati di gara | Solo staff (amministratori e collaboratori con il permesso). Lettura automatica del PNG dei risultati (Gara e Sprint) dentro l'app, controllo e conferma; risultati provvisori / ufficiali |
| Classifiche | Piloti e costruttori calcolate dal database (regolamento 1.6 e 6.2), wild card e sostituti secondo il 5.4.2. La classifica piloti mostra anche i **punti gara per gara** (una colonna per ogni appuntamento, con piazzamento, ritiri e squalifiche) |
| Race Control | Segnalazioni create dai piloti (dalla propria area) o **importate in automatico ogni 10 minuti dal modulo Google** già in uso (oltre all'importazione CSV manuale, sempre disponibile, e a un pulsante "Controlla modulo adesso" per non aspettare); lo staff non crea più segnalazioni a mano da qui. Difese (con link a immagini e **video**), scadenze del regolamento 7.3, decisioni dei giudici, **chat tra giudici** per discutere ogni segnalazione (l'IA risponde solo se interpellata). **Suggerimento IA**: per ogni pilota coinvolto, un pulsante chiede a Google Gemini (piano gratuito, fino a 5 tentativi, con **riserva Groq** automatica se Gemini resta sovraccarico) un'analisi e una proposta di decisione (legge segnalazione, difese, immagini e video allegati, precedenti simili, patente del pilota e il regolamento); il giudice la usa per precompilare il modulo, la verifica, la modifica se serve e registra sempre lui la decisione finale. **Giudici per categoria**: un account guest può essere limitato a una o più categorie (nessuna selezione = vede tutto, come sempre) |
| Penalità | Registro di tutte le decisioni della stagione con **totale per pilota** e filtri per gara e pilota; secondi, posizioni, squalifica, punti patente, warning, reprimende, ultima posizione, punti in classifica; annullabili. In Race Control e qui la penalità si può applicare a **qualsiasi gara del calendario**, anche prima che il risultato sia caricato |
| Reclami e ricorsi | Solo il pilota coinvolto in una decisione dei giudici può reclamarla, dalla propria area, entro **48 ore** dalla decisione. Lo staff accoglie o respinge con una risposta scritta; un reclamo accolto registra solo l'esito, la decisione va comunque corretta o annullata a mano in Penalità o Race Control |
| Regolamenti | Testo integrale dei due regolamenti DSP (generale e campionati), modificabile da chi ha il permesso; è lo stesso testo che legge il Suggerimento IA di Race Control. Riquadro con quante proposte del Suggerimento IA sono state usate senza modifiche, usate ma modificate o mai usate |
| Patenti a punti | Saldo automatico (massimo 8, a 0 squalifica e ripartenza da 2), 2 warning = -1 punto, storico movimenti |
| Assenze | Indisponibilità, conteggio assenze, sanzioni **proposte** allo staff (conferma o scarta) |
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

Con la stessa spunta, la build crea/aggiorna anche una **Release su GitHub** (tab "Releases" del repository): titolo con il numero di versione, il changelog preso dalla sezione "### VERSIONE" di questo README come note della release, e l'installer `.exe` allegato per chi vuole scaricarlo direttamente da lì. Succede in automatico, nessuna azione manuale richiesta oltre alla spunta già citata.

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

- **Test** (a ogni push): controllo dei tipi e test della logica dell'app (`npm test`, file `src/**/*.test.ts`).
- **Test database** (a ogni modifica di migrazioni o test SQL): su un Postgres **vuoto creato per l'occasione** esegue tutte le migrazioni, con dati inventati al posto della 0004, e tutti i file di `tests/`. Ogni test gira subito dopo la sua migrazione e poi di nuovo sul database completo, per scoprire se una migrazione nuova ha rotto qualcosa di vecchio. Non tocca mai il database vero e non usa segreti. Le parti di Supabase che servono (utenti, `auth.uid()`, bucket, pg_cron, pg_net) sono simulate in `supabase/ci/`. In locale: `bash scripts/test-db.sh` con le variabili `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` di un Postgres di prova.
- Il test `tests/0039_function_grants_tests.sql` controlla anche, a ogni modifica, che **nessuna funzione con privilegi elevati resti eseguibile da tutti** e che le funzioni "da amministratore" (quelle con `p_actor`) siano chiamabili solo dal server. Ogni funzione nuova va quindi aperta esplicitamente con `revoke all … from public, anon;` e `grant execute … to authenticated;` (oppure `to service_role` se la chiama solo una funzione server).

| N. | File | Contenuto | Test |
|---|---|---|---|
| 0039 | `migrations/0039_function_grants.sql` | Chiude `admin_set_judge_categories` all'app: la può usare solo la funzione server admin-users (prima un collaboratore poteva togliersi il limite di categoria da giudice) | `tests/0039_function_grants_tests.sql` (8) |

I dati personali (email, telefoni) non stanno nel repository: sono stati caricati una volta con un file a parte.

## Funzioni server (Supabase → Edge Functions)

| Nome | A cosa serve |
|---|---|
| `admin-users` | Creazione e gestione utenti (solo amministratori) |
| `discord-post` | Invio dei messaggi a Discord: legge l'indirizzo del canale sul server, così non passa mai dall'app |
| `aggiornamenti` | Versioni dell'app: GitHub carica l'installer in uno spazio privato (con il codice `RELEASE_TOKEN`), l'app chiede l'ultima versione e riceve un link temporaneo per scaricarla |
| `calendario` | Calendario iCal per Google Calendar (indirizzo pubblico con codice; un amministratore può cambiarlo o disattivarlo) |
| `lmu-sync` | Legge ogni giorno la pagina ufficiale degli special events di Le Mans Ultimate (e cerca da sola quella del trimestre successivo) e aggiorna gli eventi |
| `twitch` | Controllo della diretta (chiamata dal database ogni 2 minuti), avviso su Discord, video nel calendario, titolo della diretta. Richiede i secrets `TWITCH_CLIENT_ID` e `TWITCH_CLIENT_SECRET` |
| `registrazione` | Registrazione di un pilota: crea l'account (senza accesso) e la richiesta che lo staff approva in Anagrafica iscritti |
| `race-control-ai` | Suggerimento IA in Race Control: raccoglie segnalazione, difese, immagini, precedenti e patente, chiama Google Gemini (piano gratuito) e restituisce una proposta di decisione. Richiede il secret `GEMINI_API_KEY` |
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

## Collegare il Suggerimento IA (Race Control)

1. Su https://aistudio.google.com/app/apikey (o https://console.cloud.google.com) → creare una **chiave API Gemini** (gratuita).
2. Su Supabase → **Edge Functions → Secrets**: aggiungere `GEMINI_API_KEY` con quella chiave (mai nell'app, mai su GitHub, mai in chat).
3. Fatto questo, in **Race Control**, aprendo una segnalazione, compare un pulsante "Suggerimento IA" per ogni pilota coinvolto: propone un'analisi e dei valori, ma non decide mai da sola — il giudice verifica, modifica se serve e registra sempre lui la decisione in **Registra decisione**.
4. Il testo del regolamento che l'IA usa è quello della pagina **Regolamenti**: tenerlo aggiornato all'ultima revisione ufficiale.
5. Si usa il piano **gratuito** di Google Gemini (nessun costo). Attenzione: con il piano gratuito, Google può usare i testi e le immagini inviate per migliorare i suoi prodotti (scelta presa con DSP il 17/11/2026, al posto di un servizio a pagamento come Claude che non userebbe i dati per l'addestramento). Il piano gratuito ha anche un limite di richieste al minuto/giorno: in caso di uso molto intenso potrebbe essere necessario attendere o passare a un servizio a pagamento.

## Riserva Groq (quando Gemini è sovraccarico) — opzionale

Dal 23/11/2026, se Gemini risponde "sovraccarico" 5 volte di fila, la richiesta viene rigirata automaticamente a **Groq** (un secondo servizio IA gratuito), solo in quel caso. Senza questa chiave l'app funziona esattamente come prima (resta solo l'errore di Gemini quando è sovraccarico); con la chiave, nei momenti di sovraccarico il giudice riceve comunque una risposta, chiaramente etichettata come "riserva".

1. Su https://console.groq.com → creare un account e generare una **API key** (gratuita).
2. Su Supabase → **Edge Functions → Secrets**: aggiungere `GROQ_API_KEY` con quella chiave (mai nell'app, mai su GitHub, mai in chat).
3. Nessun altro passaggio: la riserva si attiva da sola appena la chiave è presente.
4. Differenza importante rispetto a Gemini gratuito: secondo il contratto di Groq, i contenuti inviati via API **non** vengono usati per allenare i modelli (salvo autorizzazione esplicita), quindi su questo aspetto Groq è più prudente del piano gratuito di Gemini.
5. Limite noto: la riserva **non vede i video** allegati (solo testo e immagini), perché il caricamento video passa esclusivamente dai File di Gemini. Lo si vede chiaramente nella risposta ("riserva" nel nome del modello, nota sul video non analizzato).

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

## Sicurezza

- Nell'app c'è solo la chiave **pubblica** di Supabase. La chiave segreta (service_role) non va mai nell'app né su GitHub.
- Ogni tabella è protetta da RLS: un collaboratore vede e modifica solo i moduli per cui ha il permesso, anche con chiamate dirette al database.
- I file esportati si salvano solo dove l'utente sceglie con "Salva con nome".
- Le chiavi di Twitch stanno solo nei secrets di Supabase; l'autorizzazione dell'account Twitch è salvata in una tabella che l'app non può leggere.
- Gli indirizzi dei canali Discord li vedono solo gli amministratori, non finiscono nel registro operazioni e l'invio passa dal server. I messaggi non possono menzionare @everyone, @here o ruoli.
- Il riconoscimento del testo dei PNG gira sul computer: nessuna immagine viene inviata fuori.

---

## Versioni

### 0.32.0 – 29/11/2026
Nuova grafica e uso più uniforme (richieste DSP, provate su un'anteprima web).
- **Barra in alto** con il titolo della pagina e l'**avatar** a destra: un clic apre il menu del profilo (Profilo e impostazioni, Esci). Su telefono la barra resta fissa con il pulsante del menu.
- **Impostazioni** a schede: **Profilo** (avatar: foto caricata, una delle 8 icone su 8 colori, oppure iniziali; nome e cognome; cambio password; esci), **Aspetto** (tema scuro/chiaro, lingua), **Aggiornamenti** (versione installata, cerca aggiornamenti). Migrazione 0038 (colonne `first_name`, `last_name`, `avatar` e funzione `set_my_profile`). Vale anche per l'area piloti.
- **Menu laterale a gruppi** espandibili con icone (Campionato, Iscrizioni e squadre, Race Control, Comunicazione, Amministrazione; con Le Mans Ultimate: Le Mans Ultimate, Comunicazione, Amministrazione; per i piloti: Campionato, Patente e segnalazioni, Le Mans Ultimate): apertura animata, un gruppo aperto alla volta, compaiono solo le voci permesse; logo e scelta del gioco restano fermi, scorrono solo le voci.
- **Tutte le creazioni e modifiche in finestre** con lo stesso aspetto (titolo, chiudi, pulsanti sempre visibili in basso; Esc o clic fuori per chiudere; su telefono dal basso a tutta larghezza): calendario e tutte le pagine "+ Nuovo", comunicati, reclami, regolamenti, patenti, Twitch, canali Discord, richieste di accesso, albo d'oro LMU, indisponibilità, decisioni dei giudici, difese, importazione CSV, pole/giro veloce, utenti e permessi, pubblicazione su Discord, piani stint, special events (eventi, presenze, equipaggi, impostazioni) e nell'area piloti segnalazioni, difese, reclami, indisponibilità e presenze LMU. Le conferme del browser sono sostituite da finestre di conferma.
- **Tabelle** sempre a scorrimento orizzontale (non più trasformate in schede su telefono), prima colonna fissa su tablet e telefono (nelle classifiche anche il pilota), ombra sul bordo quando c'è altro da vedere, trascinabili col mouse; corretto il blocco dello scorrimento delle tabelle dentro gli elenchi.
- **Responsive rifatto** per tablet e telefono: card della home al massimo due per riga, riquadro "Prossima gara" in colonna, filtri e schede su una riga che scorre, Stagione e categorie metà e metà, finestre a tutta larghezza.
- **Pagine uniformate**: intestazione con il comando principale a destra, sezioni con titolo e conteggio, stessi spazi (Risultati di gara, Classifiche, Hall of Fame con pannelli, e tutte le altre). "Aggiungi a Google Calendar" ridisegnato con apertura animata.
- **Anteprima web** (solo per prove): il workflow "Anteprima web" crea tutta l'app in un unico file HTML (ramo `anteprima`), da aprire con doppio clic; usa il database reale.

### 0.31.0 – 29/11/2026
- **Classifiche con tutte le gare e i colori della legenda** (richiesta DSP, partendo dall'immagine ufficiale del Round 6). Nel modulo **Classifiche** i piloti e i costruttori ora hanno una colonna per ogni gara e sprint (con la bandiera) e le celle colorate come nella legenda DSP: 1°, 2° e 3° posto, vincitore della Sprint, pole (sottolineata), giro veloce (rosa), warning (a pallini), DNF, DNP, DSQ; la legenda è mostrata sopra la tabella. Restano distacco, vittorie e gare, e la colonna "Giudici" quando i giudici hanno cambiato i punti. **Esportazioni**: Excel e CSV della classifica piloti e costruttori contengono ora tutte le gare e le sprint (colonne come nell'immagine, con DNF/DNP/DSQ), non solo il totale. L'immagine (PNG e Discord) era già nel disegno esteso con tutte le gare, piloti e costruttori insieme.
- Nessuna modifica al database.

### 0.30.0 – 29/11/2026
- **Dashboard più ricca** (richiesta DSP: "procedi con tutto"). Sezione **Stagione** con i pulsanti per scegliere la categoria (F1, F2…): classifica piloti e **classifica scuderie** (primi 5, colori delle vetture), **duello per il titolo** (distacco tra primo e secondo, round rimasti, punti massimi ancora in palio e avviso se il titolo è già assegnato), **ultima gara** (podio, vincitore della sprint, pole e giro veloce) e **record della stagione** (più vittorie, pole e giri veloci). Riquadro **Da fare** per lo staff (segnalazioni senza decisione, ricorsi in attesa, richieste di accesso dei piloti, avvisi dei controlli di coerenza; ogni voce apre la pagina giusta) e **Indisponibili** per la prossima gara (chi ha segnalato di non esserci, quante vetture vanno sostituite). Con Le Mans Ultimate scelto compaiono anche le **prossime gare online**. Ogni riquadro si vede solo con il permesso del modulo corrispondente.
- **Area piloti – La mia area**: nuovi riquadri **posizione in classifica** (punti, vittorie, distacco dal primo, per ogni categoria della stagione attiva) e **ultima decisione dei giudici** che riguarda il pilota.
- Nessuna modifica al database.

### 0.29.0 – 29/11/2026
- **Accesso con Discord e Google (solo piloti)**: richiesta DSP. Nel login compaiono "Continua con Discord" e "Continua con Google": il login avviene nel browser (su Windows, Android e browser allo stesso modo) e l'app riceve l'esito tramite la funzione server `auth-bridge`. Un account nuovo non ha nessun accesso: invia la richiesta come pilota (nickname, piattaforma, messaggio) e lo staff la approva in Anagrafica iscritti, come per la registrazione con email. Lo staff (amministratori e collaboratori) continua a entrare solo con email e password: un accesso staff con Discord/Google viene rifiutato. Migrazione 0036 (tabella `oauth_bridge`, funzione `request_driver_access`). **Per attivarlo** vanno configurati i due servizi in Supabase (vedi sotto). Steam: non ancora (non è previsto da Supabase, richiede una funzione server dedicata).

#### Configurazione dell'accesso con Discord/Google (una volta, da fare su Supabase e sui servizi)
1. Supabase → Authentication → Sign In / Providers: attivare **Discord** e **Google** incollando Client ID e Client Secret (da Discord Developer Portal e da Google Cloud Console). In entrambi i servizi, come indirizzo di ritorno (redirect/callback) va messo `https://<progetto>.supabase.co/auth/v1/callback`.
2. Supabase → Authentication → URL Configuration → Redirect URLs: aggiungere `https://<progetto>.supabase.co/functions/v1/auth-bridge/**`.
3. Controllare che la registrazione di nuovi utenti sia consentita (Authentication → Sign In / Providers → "Allow new users to sign up").

### 0.28.1 – 29/11/2026
- **Telefono, tutte le tabelle**: richiesta DSP ("ottimizza la UI"). Sul telefono ogni tabella troppo larga per lo schermo diventa da sola un elenco di schede (ogni riga una scheda, con le etichette delle colonne sopra i valori), in tutte le pagine dello staff e dell'area piloti. Le tabelle che ci stanno restano tabelle (per esempio le classifiche corte). Su computer non cambia nulla.

### 0.28.0 – 28/11/2026
- **Modulo Stint a parte (Le Mans Ultimate)**: richiesta DSP. Nuova voce "Stint" nel menu Le Mans Ultimate, slegata dagli eventi (la scheda "Piano stint" dentro l'evento è stata tolta). È un calcolatore: da durata gara, tempo sul giro, consumo a giro (litri o % di energia virtuale per le Hypercar), serbatoio, riserva, tempi di sosta e cambio gomme calcola numero di soste, giri per stint, carburante e orari; assegna i piloti a rotazione (correggibile stint per stint) e avvisa se qualcuno supera il massimo di guida. I piani si salvano con un nome, con un evento collegato solo se vuoi (migrazione 0035, tabella `lmu_stint_plans`), e si pubblicano su Discord. I valori si inseriscono a mano (per esempio copiandoli dal widget carburante di TinyPedal); importazione da TinyPedal e lettura dal gioco non ancora fatte. La vecchia tabella `lmu_stints` resta nel database, non più usata.

### 0.27.1 – 28/11/2026
- **Telefono, Le Mans Ultimate**: richiesta DSP. Le presenze non si leggevano oltre la colonna "Presenza": su telefono ogni pilota è ora una scheda con tutte le voci (presenza, classe, fasce orarie, note) una sotto l'altra; le schede Presenze / Equipaggi / Piano stint occupano tutta la larghezza; l'aggiunta di un pilota va in colonna.

### 0.27.0 – 28/11/2026
- **Le Mans Ultimate – Piano stint** (richiesta DSP): nuova scheda "Piano stint" negli special events. Per ogni equipaggio si decide chi guida e per quanto tempo, con orario dall'inizio della gara, note (carburante, gomme), controllo del totale rispetto alla durata dell'evento e pulsante "Genera turni" a rotazione. Pubblicabile su Discord come immagine a colori (migrazione 0034, tabella `lmu_stints`).
- **Gare online ufficiali**: ogni orario è un pulsante che aggiunge quella gara a Google Calendar; la lista mostrata (con il filtro scelto) si pubblica su Discord.
- **Albo d'oro Le Mans Ultimate**: nuova sezione con i migliori piazzamenti DSP negli special events (anno, evento, classe, posizione di classe e assoluta, equipaggio, piloti), inseriti dallo staff e pubblicabili su Discord (tabella `lmu_honours`).

### 0.26.0 – 28/11/2026
- **Dashboard**: nuovi riquadri "Classifica piloti" (primi 5 della prima categoria, con il colore della vettura; per chi ha il permesso Classifiche) e "Attività recente" (ultime 6 operazioni del registro; per chi ha il permesso Registro operazioni), come nella simulazione del layout.

### 0.25.0 – 27/11/2026
- **Controlli di coerenza dati**: nuova scheda "Controlli di coerenza" accanto al Registro operazioni (Generale). Ricalcola da sola e segnala: punti diversi da quelli stampati nel PNG, punti patente non allineati ai movimenti, titoli dell'albo d'oro "da verificare" o collegati a un pilota non più presente. È solo un avviso, non modifica nulla (usa la funzione del database della migrazione 0025). Provata sui dati reali: oggi segnala 1 titolo da verificare (F4 2018, Matty).

### 0.24.1 – 27/11/2026
- **Le Mans Ultimate – gare online**: richiesta DSP. La stessa gara compare ora in una sola scheda con tutti i suoi orari (invece di una scheda per ogni ora), così ci sono meno elementi da scorrere.

### 0.24.0 – 27/11/2026
- **Le Mans Ultimate – gare online ufficiali**: nella pagina Le Mans Ultimate c'è una nuova sezione con le gare giornaliere ufficiali delle **prossime 24 ore**, con filtro per livello (Beginner / Intermediate / Advanced), orari in ora italiana e link a RaceControl.gg. I dati si aggiornano da soli ogni 3 ore (migrazione 0033, tabella `lmu_online_races`). Gare settimanali e campionati ufficiali non sono inclusi: non esiste un elenco pubblico leggibile. L'importazione degli special events è invariata.

### 0.23.1 – 27/11/2026
- **Menu**: richiesta DSP. Nel menu laterale "Cerca aggiornamenti" (con la versione) passa sotto la scelta della lingua. Sul telefono sparisce la barra in alto con "☰ Menu": si apre il menu dal pulsante "Altro" della barra in basso.

### 0.23.0 – 27/11/2026
- **Restyling, secondo passo**: richiesta DSP. Sul telefono compare una barra di navigazione in basso (Home, Calendario, Classifiche, Altro: quest'ultima apre il menu completo). Riquadri, tabelle (intestazioni in maiuscoletto, riga evidenziata al passaggio), pulsanti, campi, etichette e finestre hanno ora gli stessi angoli morbidi del nuovo layout.
- **Dashboard**: nuovo riquadro "Ultimi comunicati" (visibile a chi ha il permesso Comunicati).

### 0.22.1 – 26/11/2026
- **Android**: richiesta DSP. L'app installata mostrava l'icona generica: ora ha la mascotte DSP (icona adattiva su fondo nero, più versione tonda). Le icone stanno in `src-tauri/android-icons` e vengono copiate nel progetto Android a ogni build.

### 0.22.0 – 26/11/2026
- **Nuovo layout, primo passo**: richiesta DSP (dopo la simulazione grafica approvata). Menu laterale come pannello a sé, con icone per ogni voce e voce attiva evidenziata sul bordo; selettore del gioco con due pulsanti (Formula 1 / Le Mans Ultimate) al posto del menu a tendina; colori di sfondo più scuri e angoli più morbidi su tutta l'app. Tema chiaro invariato.
- **Dashboard**: grande riquadro "Prossima gara" con logo della categoria, circuito, data, ora e conto alla rovescia; sotto i numeri veri della stagione (piloti iscritti, segnalazioni aperte, comunicati pubblicati su Discord), mostrati solo se l'utente ha il permesso di vederli.
- Restano per i prossimi passi: barra di navigazione in basso sul telefono e restyling delle singole pagine.

### 0.21.2 – 26/11/2026
- **Le Mans Ultimate**: richiesta DSP. In "Special events" nuovo pulsante "Apri la pagina ufficiale degli special events": apre nel browser la pagina dalla quale l'app legge gli eventi (l'ultima delle pagine controllate).

### 0.21.1 – 26/11/2026
- **Menu**: richiesta DSP. **Comunicati** e **Twitch** passano sotto "Generale" perché non dipendono dal gioco scelto: restano visibili sia con F1 sia con Le Mans Ultimate.

### 0.21.0 – 26/11/2026
- **Modulo Comunicati**: richiesta DSP. Gli amministratori (e chi ha il permesso "Comunicati") scrivono comunicati ufficiali con numero progressivo automatico per campionato, tipo (Informativo, Regolamento, Penalità, Urgente), categoria e gara facoltative, data, firma personalizzabile (predefinita "La Direzione Gara · DSP eSport Community") e testo con elenchi puntati (`- `), **grassetto** (`**parola**`) e paragrafi. Anteprima immagine nella pagina.
- **Pubblicazione**: in Esportazioni, voce "Comunicato": anteprima, download dell'immagine e pubblicazione sui canali Discord con l'argomento nuovo "Comunicati" (impostabile in Canali Discord). Dopo l'invio il comunicato risulta "pubblicato su Discord".
- **Un solo template per tutte le esportazioni**: richiesta DSP. Immagini di risultati, calendario, decisioni, statistiche e comunicati ora usano lo stesso stile chiaro delle classifiche (cornice nera, titolo arancione e nero con fascia a strisce, tabella con posizioni su quadrato nero, mascotte e sponsor in basso). Anche il PDF segue lo stesso aspetto. Sempre a colori.
- Database: migrazione 0032 (tabella `announcements`, modulo permessi `announcements`, argomento Discord `announcements`, registro operazioni attivo).

### 0.20.0 – 25/11/2026
- **Versione Android**: richiesta DSP. L'app (gestione e area piloti) ora si costruisce anche come APK per Android, dalla stessa base di codice. Sul telefono: barra in alto con pulsante "Menu" (il menu laterale si apre a scomparsa), contenuto a tutta larghezza, tabelle che scorrono di lato, campi leggibili senza zoom automatico. Le esportazioni (immagini, Excel, CSV) si inviano con il menu "Condividi" del telefono. La sessione resta nello spazio privato dell'app; la password **non** viene mai salvata (l'opzione "Ricorda la password" esiste solo su Windows).
- **Aggiornamenti Android**: l'APK viene caricato nello stesso spazio privato degli installer Windows; "Cerca aggiornamenti" apre il link temporaneo e il telefono propone l'installazione. L'APK è firmato con una chiave DSP che deve restare sempre la stessa, altrimenti Android rifiuta gli aggiornamenti.
- Come si costruisce: il workflow **Rilascio (Windows + Android)** costruisce e pubblica insieme installer e APK della stessa versione (i due workflow singoli restano disponibili). La chiave di firma viene creata alla prima build e conservata nello spazio privato di Supabase (cartella `_android-key` del bucket `aggiornamenti`, accessibile solo con il codice di pubblicazione): le build successive la riusano. Link di download per la prima installazione: `<indirizzo Supabase>/functions/v1/aggiornamenti?apk=1` (porta sempre all'ultimo APK). Senza RELEASE_TOKEN l'APK esce con una chiave temporanea, solo per prove, e non viene pubblicato.
- Parte nativa: i componenti solo-computer (aggiornamento automatico, "Salva con nome", Credential Manager) sono esclusi dalla build Android; permessi separati per computer e telefono.
- Database: migrazione 0031 (colonne `android_path` e `android_size_bytes` in `app_releases`); funzione server `aggiornamenti` con le azioni `upload_android` e `publish_android`.

### 0.19.2 – 24/11/2026
- **Immagine della classifica tutta in italiano**: richiesta DSP. Titoli "CLASSIFICA PILOTI" e "CLASSIFICA COSTRUTTORI", intestazioni (PILOTA, DIST.), titolo laterale ("STAGIONE 1 ROUND 6 - GP …") e legenda (punti patente, reprimende, vincitore Sprint, giro veloce, non ha finito, squalificato, non ha partecipato).
- **Sponsor**: loghi Track Titan e DirectDrive Italia (forniti da DSP) in basso a destra nell'immagine della classifica.

### 0.19.1 – 24/11/2026
- **Immagine della classifica esportata come quella pubblicata da DSP**: richiesta DSP (con l'esempio del GP del Brasile). Piloti e costruttori stanno nella stessa immagine, tema chiaro, con una colonna per ogni gara (bandiera del paese e nome; le Sprint hanno la loro colonna "SPRINT 1", "SPRINT 2"), totale, distacco, punti patente (PP) e reprimende (R). Celle colorate: 1° giallo-verde, 2° grigio, 3° marrone, vincitore Sprint rosa, pole sottolineata, giro veloce in viola, warning giallo a puntini, DNF / DNP / DSQ come nella legenda; le gare non ancora disputate mostrano "-". Titolo laterale con bandiera, stagione, round e GP dell'ultimo appuntamento. Vale per l'esportazione PNG e per la pubblicazione su Discord (anche in "Gara + classifiche": la classifica compare una volta sola).
- Bandiere dal progetto open source flag-icons (licenza MIT, inclusa in `src/assets/flags`). I loghi degli sponsor dell'esempio non sono inclusi (servono i file originali).
- Database: migrazione 0030 (funzione `standings_grid`).

### 0.19.0 – 24/11/2026
- **Classifica piloti gara per gara**: richiesta DSP, nella pagina Classifiche ogni pilota ha una colonna per ogni appuntamento con i punti (Gara + Sprint), il piazzamento in piccolo, RIT per ritirato e SQ per squalificato; passando il mouse si vede il dettaglio. Una colonna "Giudici" compare solo se ci sono punti aggiunti o tolti dalle decisioni non legati a una gara, così il totale torna sempre. Vale anche per wild card e piloti senza sedile.
- **Race Control: penalità su qualsiasi gara**: prima si potevano scegliere solo le gare con un risultato già caricato (es. solo R5 Olanda). Ora il menu mostra tutte le gare del calendario (e le Sprint dove previste); se il risultato non c'è ancora, la penalità si applica da sola appena viene caricato. La gara della segnalazione resta preselezionata.
- **Registro operazioni attivo**: il modulo non era mai stato costruito e mostrava "non ancora sviluppato". Ora elenca tutte le operazioni con utente, modulo, tipo e motivo, filtri (modulo, operazione, date, ricerca) e, cliccando una riga, i campi cambiati prima/dopo. Sola lettura.
- **Penalità non è più una copia di Race Control**: ora è il registro della stagione con totale per pilota (decisioni, secondi, posizioni, squalifiche, punti patente, warning, reprimende, punti classifica), filtri per gara e pilota, annulla/riattiva e "Decisione senza segnalazione" (es. punti tolti per assenze). Le decisioni sulle segnalazioni restano in Race Control.
- Nota: scegliere una gara senza risultato crea una sessione vuota provvisoria; nella pagina Risultati si compila con il PNG o con "+ Aggiungi riga".
- Database: migrazione 0029 (funzioni `driver_round_points` ed `ensure_session`).

### 0.18.12 – 23/11/2026
- **Segnalazioni automatiche dal modulo (Race Control)**: richiesta DSP, le segnalazioni restano fatte dai piloti nel modulo Google già in uso (nulla cambia per loro), ma ogni risposta nuova (segnalazione o risposta a una segnalazione) diventa automaticamente una segnalazione/difesa vera in Race Control, pronta per i giudici con il Suggerimento IA esattamente come oggi — invece di dover importare il CSV a mano. Controllo automatico ogni 10 minuti, più un pulsante "Controlla modulo adesso" in Race Control. Oggi collegate le categorie F1 e F2. Vedi "Segnalazioni automatiche dal modulo" sopra. Verificato sui dati reali dei due moduli (100 risposte lette: segnalazioni e difese create correttamente, round/pilota/media abbinati); restano segnalate (non create, per non inventare dati) le righe di prova col testo letterale "ROUND" al posto del numero e 2 risposte con un ID digitato in modo errato.
- Nuove colonne `dsp.categories.report_sheet_id`/`report_sheet_gid` (foglio collegato per categoria) e `dsp.incident_reports.external_id` (ID del modulo, per collegare le risposte); nuova tabella `dsp.segnalazioni_settings` (stato/attiva-disattiva, come per Le Mans Ultimate).

### 0.18.11 – 23/11/2026
- **Giudici per categoria (Race Control)**: richiesta DSP, ora un account guest può essere limitato a una o più categorie (es. account "giudice F1", "giudice F2", "giudice F3", ognuno vede solo la propria categoria). Si assegna dalla pagina Utenti → Permessi → "Categorie Race Control"; nessuna selezione = nessuna restrizione (comportamento di sempre, nessun impatto su chi usa già l'app senza questa limitazione). Vale anche per il Suggerimento IA e la chat IA, non solo per le pagine della app (controllo lato database con RLS + controllo equivalente nella funzione server, dato che quella funzione usa la chiave di servizio e non passa dalle policy). Vedi "Giudici per categoria" sopra. Nota: al momento del rilascio esistono solo le categorie F1 e F2 nel campionato attivo — per un account "giudice F3" va prima creata la categoria F3 dalla pagina Categorie.

### 0.18.10 – 23/11/2026
- **Riserva Groq per il Suggerimento IA e la chat di Race Control**: quando Google Gemini esaurisce i 5 tentativi (sovraccarico persistente), e SOLO in quel caso, la richiesta viene rigirata automaticamente a Groq (servizio IA gratuito alternativo, modello Qwen con visione), invece di restituire subito un errore al giudice. Richiesta DSP, dopo i sovraccarichi Gemini del 23/11/2026 (vedi anche v0.18.9). Opzionale: senza il secret `GROQ_API_KEY` su Supabase la riserva resta disattivata e il comportamento è identico a prima. Quando la riserva risponde, lo si vede chiaramente (in chat nel nome dell'IA, nel Suggerimento con un avviso "era attiva la riserva, verifica con un'attenzione in più"); i video allegati non sono visibili alla riserva (solo testo e immagini), e questo viene segnalato al giudice. Vedi "Collegare la riserva Groq" sopra per i dettagli, incluso il confronto sull'uso dei dati rispetto al piano gratuito di Gemini.

### 0.18.9 – 23/11/2026
- **Corretta la chat tra giudici in Race Control, che non funzionava mai**: dalla v0.18.7 mancava un permesso di base sulla tabella della chat (`grant` per i ruoli "authenticated" e "service_role" — non le policy di sicurezza, proprio l'accesso alla tabella), quindi ogni messaggio falliva subito con "permission denied for table race_control_chat". Trovato e corretto il 23/11/2026 dopo una segnalazione DSP. Database: migrazione 0026 (il file 0023, risultato mancante dal repository, è stato anche ricostruito fedelmente da quanto già applicato sul database).
- **Suggerimento IA: più tentativi quando Google Gemini è sovraccarico**: da 3 a 5 tentativi automatici (con attese leggermente più lunghe) sui 503 "modello sovraccarico" del piano gratuito, dopo un caso reale in cui 3 tentativi non sono bastati. Resta comunque un limite del servizio gratuito di Google, non eliminabile del tutto: se capita ancora, riprovare dopo un minuto.

### 0.18.8 – 19/11/2026
- **Tracciamento del Suggerimento IA (Race Control)**: ora si registra, decisione per decisione, se nasce da un Suggerimento IA e se il giudice l'ha seguito esattamente o l'ha modificato prima di registrarla; un suggerimento generato e mai usato in nessuna decisione conta come "ignorato". Nessuna nuova scelta dell'IA: solo un contatore per capire nel tempo quanto viene davvero usato. Nuovo riquadro in **Regolamenti** con i totali (proposte totali, usate senza modifiche, usate ma modificate, mai usate), visibile a chi ha il permesso Penalità → Visualizza.
- Database: migrazione 0024 (colonne `ai_suggestion_id` e `ai_suggestion_followed_exactly` su `decisions`, funzione `ai_suggestion_stats()`).

### 0.18.7 – 17/11/2026
- **Race Control → Video e chat tra giudici**: su richiesta DSP. Il pilota allega il video dell'episodio come link (campo "Link clip video/immagini", già esistente, solo rietichettato) nella segnalazione o nella difesa; il Suggerimento IA ora guarda anche quel video (al massimo uno, se non è troppo grande), non solo le immagini, e lo segnala chiaramente quando non riesce (video troppo grande, link non raggiungibile, più di un video allegato). Nuova **chat tra giudici** su ogni segnalazione: i giudici si scrivono messaggi semplici, oppure girano una domanda all'IA ("Invia e chiedi all'IA"), che risponde nella stessa conversazione vedendo tutta la cronologia, non solo l'ultima domanda — ma non scrive mai di sua iniziativa. Richiede il permesso Race Control → Crea per scrivere; il permesso Penalità → Crea in più per interpellare l'IA.
- Database: migrazione 0023 (tabella `race_control_chat`).

### 0.18.6 – 17/11/2026
- **Dashboard e Special events**: nei riquadri delle gare ora compare il tracciato stilizzato del circuito. Le sagome sono tracciate dai dati geografici reali del circuito (progetto open-source "f1-circuits" di Tomislav Bacinger, licenza MIT, derivato da OpenStreetMap: https://github.com/bacinger/f1-circuits), non disegni inventati — coprono tutti i 10 circuiti F1/F2 DSP più Bahrain, Silverstone, Portimão, Nürburgring e Spa per Le Mans Ultimate. Per i pochi circuiti LMU senza dati reali disponibili (Le Mans, Sebring, Daytona, Fuji) si vede un'icona generica invece di una forma inventata, finché non si trova una fonte affidabile anche per quelli.
- **Risolto**: le build compilate dopo la 0.18.0 non comparivano nel pulsante "Cerca aggiornamenti" perché il passaggio "Pubblica l'aggiornamento" della build automatica non era stato attivato (non era un problema del codice dell'app). La 0.18.5 è stata ripubblicata e l'app torna a trovare gli aggiornamenti.

### 0.18.5 – 17/11/2026
- **Race Control → Segnalazioni**: tolto il pulsante "+ Nuova segnalazione" dalla pagina dello staff (richiesta DSP: "race control serve allo staff per vederle e decidere"). Le segnalazioni arrivano solo dal pilota (dalla sua area, sezione "Segnalazioni", dalla v0.16.0) o dall'importazione del modulo esterno (CSV), che resta invariata. Race Control resta per leggere, gestire le difese, chiedere il Suggerimento IA e registrare la decisione.

### 0.18.4 – 17/11/2026
- **Le Mans Ultimate**: nuovo pulsante "Aggiungi questo evento a Google Calendar" sull'evento aperto, per aggiungere solo gli special event che interessano (uno alla volta), invece di doversi per forza abbonare a tutto il calendario LMU. Il calendario completo (abbonamento che si aggiorna da solo) resta disponibile per chi lo preferisce. Per F1/F2, dove si vuole tutta la stagione, non cambia nulla: resta l'abbonamento all'intero calendario.

### 0.18.3 – 17/11/2026
- **Nuovi loghi di categoria F1-F6**: disegnati da Claude su richiesta di DSP in stile "gomma da corsa" (fascia colorata come le mescole Pirelli F1 2018, battistrada a tacche, numero in corsivo). Sostituiti i loghi di F1 e F2, aggiunti anche quelli per F3, F4, F5, F6 (assegnabili a nuove categorie dalla pagina Categorie, appena create).

### 0.18.2 – 17/11/2026
- **Suggerimento IA**: corretto un bug nello schema inviato a Google Gemini (i campi opzionali non venivano accettati) e sostituito il modello `gemini-2.5-flash`, non più disponibile per le chiavi nuove, con `gemini-3.8-flash`. Aggiunto anche un ritentativo automatico (fino a 3 volte) quando Gemini risponde "modello sovraccarico", frequente nelle ore di punta sul piano gratuito.
- **Race Control → Segnalazioni**: nuovo pulsante "Cancella segnalazioni…" per selezionare ed eliminare una o più segnalazioni (anche singolarmente, dal dettaglio), con richiesta di conferma. Cancellando una segnalazione si cancellano anche le sue difese e i suggerimenti IA collegati; le decisioni dei giudici già registrate restano valide (patente e classifica non cambiano) ma perdono il collegamento con la segnalazione cancellata. Richiede il permesso Race Control → Elimina.

### 0.18.1 – 17/11/2026
- **Suggerimento IA in Race Control: cambiato il servizio IA da Claude (Anthropic, a pagamento) a Google Gemini (piano gratuito)**, su richiesta di DSP. Nessun'altra funzione cambia: stessa analisi, stessa proposta precompilata, lo stesso avviso che il giudice decide sempre lui. Il secret da impostare su Supabase è ora `GEMINI_API_KEY` (non più `ANTHROPIC_API_KEY`), vedi "Collegare il Suggerimento IA". Attenzione: col piano gratuito Google può usare i contenuti inviati per migliorare i suoi prodotti (scelta consapevole di DSP, vedi README e nota progetto).
- Valutata e **scartata su richiesta di DSP** l'idea di far leggere a Race Control le indisponibilità/sostituzioni direttamente da un canale Discord (avrebbe richiesto un bot con permesso di leggere i messaggi): nessuna modifica è stata pubblicata per questo.

### 0.18.0 – 17/11/2026
- **Suggerimento IA in Race Control**: per ogni pilota coinvolto in una segnalazione aperta, un pulsante chiede a Claude (Anthropic) un'analisi e una proposta di decisione, leggendo segnalazione, difese, immagini allegate (non i video, solo il link), decisioni simili nella stessa categoria, la patente del pilota e il regolamento DSP. L'IA non decide mai da sola: il giudice usa "Usa questo suggerimento" per precompilare il modulo, verifica, modifica se serve e registra sempre lui la decisione.
- Nuova pagina **Regolamenti**: testo integrale dei due regolamenti DSP (generale e campionati), modificabile da chi ha il permesso — è lo stesso testo che legge il Suggerimento IA, così si aggiorna senza bisogno di un nuovo rilascio dell'app.
- Nuova funzione server `race-control-ai` (richiede il secret `ANTHROPIC_API_KEY`, vedi sotto "Collegare il Suggerimento IA").
- Database: migrazione 0022 (tabelle `regulations` e `race_control_ai_suggestions`).

### 0.17.0 – 17/11/2026
- **Reclami e ricorsi**: nuova pagina per lo staff e nuova sezione nella Patente del pilota. Solo il pilota coinvolto in una decisione dei giudici può reclamarla, dalla propria area, entro 48 ore dalla decisione (regolamento interno DSP).
- Lo staff vede i reclami da decidere in **Reclami e ricorsi**, scrive una risposta per il pilota e **Accoglie** o **Respinge**. Accogliere registra solo l'esito e la risposta: la decisione va comunque corretta o annullata a mano in Penalità o Race Control, come già oggi.
- Il pilota vede nella propria Patente, su ogni decisione attiva, il tempo rimasto per reclamare (o il reclamo già inviato con l'esito e la risposta dello staff).
- Database: migrazione 0021.

### 0.16.0 – 16/11/2026
- **Area piloti**: i piloti si registrano da soli nell'app (email, password, nickname) con il link "Sei un pilota DSP? Registrati" nella schermata di accesso.
- Lo staff approva la richiesta in **Anagrafica iscritti → Richieste di accesso piloti**, collegandola a una scheda nuova o già presente; finché non approva, l'account non vede nulla (schermata "in attesa di approvazione").
- Il pilota approvato entra in un'area separata dalla gestione: La mia area, Calendario, Risultati di gara (solo ufficiali), Classifiche, Le mie statistiche, Patente e decisioni (con motivazione, solo le sue), Indisponibilità (la segnala da solo entro le 20:00 del giorno di gara), Le Mans Ultimate (presenze: ci sono / forse / no, classe, fasce orarie), Segnalazioni (le invia e si difende), Hall of Fame.
- Il menu dello staff è diviso in **"Visibile anche ai piloti"** e **"Gestione (solo staff)"**, per distinguere a colpo d'occhio cosa vedono anche i piloti.
- Database: migrazione 0020 (ruolo "driver", tabella richieste, funzioni `pilota_*`). Funzione server `registrazione`.

### 0.15.0 – 16/11/2026
- **Lingua inglese**: selettore 🌐 Italiano / English in basso a sinistra (e nella schermata di accesso). La scelta resta salvata nel profilo e vale su ogni computer.
- Tradotti menu, pagine, pulsanti, messaggi, finestre di conferma e anche immagini, PDF ed Excel esportati. I dati inseriti dallo staff (nomi, note, decisioni, regolamenti) non vengono tradotti.
- Le traduzioni stanno in `src/lib/i18n-en.ts`: per correggerne una basta cambiare la frase inglese.
- Database: migrazione 0019.

### 0.14.0 – 16/11/2026
- **Cerca aggiornamenti**: in basso a sinistra la versione installata e il pulsante per cercare una versione nuova; l'app controlla anche da sola all'avvio e mostra un avviso in alto.
- **Aggiorna ora** scarica il nuovo installer dallo spazio privato DSP, lo apre e chiude l'app.
- Pubblicazione delle versioni da GitHub con la spunta "Pubblica come aggiornamento".
- Database: migrazione 0018. Funzione server `aggiornamenti`.

### 0.13.1 – 16/11/2026
- Dashboard di Le Mans Ultimate: anche qui il riquadro della diretta Twitch (DSP Live TV), come in F1.

### 0.13.0 – 16/11/2026
- **Esportazioni coordinate**: classifiche e risultati di gara con la stessa grafica (podio oro / argento / bronzo, pilota sul colore della vettura, segno colorato del team), uguale in app, immagine, PDF e Discord.
- Nuovo **Gara + classifiche**: risultato del round + classifica piloti + classifica costruttori in un colpo solo (un'immagine unica, un PDF con una pagina per tabella, un Excel con un foglio per tabella, un messaggio Discord con le tre immagini).
- Funzione server `discord-post`: più immagini nello stesso messaggio.

### 0.12.1 – 16/11/2026
- La voce "Risultati" ora si chiama **Risultati di gara** (anche nei permessi). La vedono gli amministratori e i collaboratori con il permesso.

### 0.12.0 – 16/11/2026
- **Google Calendar**: in Calendario ed eventi (F1) e in Special events (Le Mans Ultimate) c'è "Aggiungi a Google Calendar" con un indirizzo per categoria (F1, F2, Le Mans Ultimate) e uno con tutto. Si aggiunge una volta (anche su iPhone e Outlook) e si aggiorna da solo.
- Gare con orario in ora italiana (durata indicativa 2 ore), circuito, Sprint, link alla diretta DSP Live TV e, a gara finita, al video; test, pause e show; special events da venerdì a domenica finché non c'è il giorno della gara.
- Gli amministratori possono cambiare il codice degli indirizzi (i vecchi smettono di funzionare) o disattivarli.
- Database: migrazione 0017. Funzione server `calendario`.

### 0.11.0 – 16/11/2026
- **Special events che si aggiornano da soli**: ogni giorno il server legge la pagina ufficiale di Le Mans Ultimate, aggiunge gli eventi nuovi e aggiorna quelli cambiati (es. "TBA" che diventa un circuito). Cerca da solo anche la pagina del trimestre successivo. Non tocca mai gli eventi modificati dallo staff e non reinserisce quelli eliminati.
- Finita la settimana (dopo la domenica, o dopo il giorno della gara se segnato) l'evento diventa **Disputato** da solo; se lo staff lo rimette In programma, resta così.
- Le schede mostrano **● In corso** e **Prossimo**; la pagina si apre sull'evento in corso o sul prossimo e si aggiorna da sola ogni 5 minuti e quando si torna sull'app. Pulsante "Controlla adesso".
- F1: quando il risultato della Gara diventa ufficiale, la gara nel calendario passa da sola a **Disputato** (e "Prossima gara" passa alla successiva).
- Database: migrazione 0016. Funzione server `lmu-sync`.

### 0.10.0 – 16/11/2026
- **Anagrafica iscritti** (sezione Generale): tutti gli iscritti DSP di ogni gioco, una scheda per persona, con la scelta dei giochi (F1, Le Mans Ultimate o entrambi). Qui stanno anche i contatti riservati agli amministratori.
- **Piloti per gioco**: in F1 la voce Piloti mostra solo i piloti F1 (con le iscrizioni alla stagione); in Le Mans Ultimate solo i piloti LMU.
- Il gioco si aggiunge anche da solo: iscrizione a una stagione F1 → F1; presenza o equipaggio LMU → Le Mans Ultimate. Non viene mai tolto da solo.
- Special events: nelle tendine prima i piloti LMU, poi gli altri iscritti DSP.
- I 54 piloti già presenti partono con F1.
- Database: migrazione 0015.

### 0.9.1 – 16/11/2026
- **Menu in base al gioco**: con F1 si vedono solo le voci della F1 (campionati, risultati, classifiche, Race Control, Twitch...); con Le Mans Ultimate solo "Special events". Sempre visibili: Dashboard e, sotto "Generale", Registro operazioni e Utenti e permessi.
- Cambiando gioco, se la pagina aperta è dell'altro gioco si torna alla Dashboard.
- Dashboard: con F1 diretta Twitch e prossima gara; con Le Mans Ultimate i prossimi special events.
- Special events: si può creare un pilota nuovo direttamente dalle presenze (serve il permesso Piloti → Crea).

### 0.9.0 – 15/11/2026
- **Le Mans Ultimate**: pagina degli special events (8 Hours Bahrain, 6 Hours Monza, 6 Hours Silverstone, 6 Hours TBA già inseriti dalla pagina ufficiale), con link alla pagina ufficiale.
- **Presenze**: ci sono / forse / no, classe preferita e fasce orarie (quando vengono pubblicate).
- **Equipaggi** da 2-3 piloti, con numero, classe, vettura e fascia; avvisi (mai blocchi) se un pilota ha detto no, è in forse, è in due equipaggi o preferisce un'altra classe.
- Avviso in Dashboard con presenze ed equipaggi dei prossimi eventi.
- Pubblicazione su Discord (immagine a colori) di presenze ed equipaggi; nuovo contenuto "Le Mans Ultimate" per i canali.
- Nuovo permesso **Le Mans Ultimate** per i collaboratori.
- Database: migrazione 0014.

### 0.8.0 – 15/11/2026
- **Twitch – DSP Live TV**: nuova pagina Twitch e riquadro in Dashboard con lo stato della diretta (titolo, spettatori, da quanto è in onda).
- Avviso automatico su Discord quando parte la diretta (canali con "Dirette Twitch"), una sola volta per diretta.
- Calendario: pulsanti "● Diretta" e "▶ Video"; il video registrato si collega da solo alla gara a fine diretta (si può sempre correggere a mano).
- Titolo della diretta impostato da solo prima della gara, con modello modificabile; pulsante "Imposta il titolo adesso".
- I link si aprono nel browser del computer.
- Database: migrazione 0013. Funzione server `twitch`.

### 0.7.1 – 15/11/2026
- PDF sempre **a colori** nello stile DSP scuro (prima era pensato per la stampa su carta).
- Esportazioni: nuovo pulsante **Scarica immagine** (la stessa immagine che va su Discord).

### 0.7.0 – 15/11/2026
- **Discord**: canali collegati con webhook (gestiti solo dagli amministratori), pubblicazione da Esportazioni con anteprima dell'immagine, scelta dei canali e testo modificabile.
- **Pubblicazione automatica**: con "Rendi ufficiale" in Risultati partono risultato, classifica piloti e costruttori nei canali impostati (si può togliere la spunta; c'è anche "Ripubblica su Discord").
- Decisioni dei giudici su Discord **senza motivazione** (e senza le "nessuna azione"), anche per un solo round.
- Esportazioni: nuovo **Calendario**.
- Database: migrazione 0012. Funzione server `discord-post`.

### 0.6.0 – 15/11/2026
- **Assenze** (Race Control → Indisponibilità e assenze): registrazione delle indisponibilità (regolamento 5.1, entro le 20:00), conteggio automatico delle assenze (Sprint + Gara = 1 assenza), assenze consentite = 30% dei GP (regolamento 1.3), sanzioni suggerite dalla tabella penalità e **proposte allo staff**, che conferma o scarta.
- **Esportazioni**: classifica piloti e costruttori, risultato di una gara, statistiche, decisioni dei giudici in Excel, CSV e PDF.
- Database: migrazione 0011.

### 0.5.0 – 15/11/2026
- **Race Control**: segnalazioni con codice automatico, difese, scadenze 7.3, importazione dal CSV del modulo, decisioni registrate da un giudice.
- **Penalità**: elenco decisioni, annulla / riattiva, decisioni senza segnalazione.
- **Patenti a punti**: saldo automatico, warning e reprimende, azzeramenti, rettifiche, "+1 a tutti".
- Classifica: posizioni di penalità applicate dopo i secondi; punti tolti in classifica piloti.
- Database: migrazione 0010.

### 0.4.0 – 15/11/2026
- **Statistiche** per pilota con confronto tra due piloti.
- **Hall of Fame**: albo d'oro piloti e costruttori dal 2017, vittorie di sempre, record.
- Risultati: le Sprint compaiono nella tendina "Gara".
- Database: migrazione 0009.

### Fase 3 – Risultati e classifiche
- Lettura automatica dei PNG dei risultati dentro l'app, nomi alternativi dei piloti.
- Classifiche piloti e costruttori, decisioni dei giudici sui risultati.
- Nuova grafica "App moderna" con tema chiaro e scuro.
- Database: migrazione 0008.

### Fase 2 – Gestionale sportivo
- Campionati, stagioni, categorie, team, piloti, iscrizioni, calendario F1/F2.
- Contatti riservati, Pilota ufficiale / Wild card.
- Database: migrazioni 0002–0007.

### 0.1.1 – Fase 1
- Accesso con "ricorda email e password" (Windows Credential Manager).

### 0.1.0 – Fase 1
- Fondamenta: accesso, utenti e permessi, registro operazioni, installer Windows.

---

## In programma
- Lettura automatica dello screenshot dei risultati fatto dal gioco (serve un esempio reale)
- Area piloti su Android e iOS (per ora solo Windows)
