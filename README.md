# DSP eSport Manager

Gestionale dei campionati **DSP eSport Community**: applicazione desktop per Windows (Tauri 2 + React + TypeScript) con database centralizzato su Supabase.

**Versione attuale: 0.9.0** (15/11/2026)

---

## Cosa fa

| Area | Funzioni |
|---|---|
| Accesso e utenti | Login con "ricorda accesso", massimo 5 amministratori, collaboratori con permessi per modulo (vedi / crea / modifica / elimina / approva), registro operazioni non modificabile |
| Gestionale sportivo | Giochi (F1, Le Mans Ultimate), campionati, stagioni, categorie con logo, team con colori, anagrafica piloti, iscrizioni (Pilota ufficiale / Wild card), calendario con circuiti |
| Contatti piloti | Email e telefono visibili **solo agli amministratori** |
| Risultati | Lettura automatica del PNG dei risultati (Gara e Sprint) dentro l'app, controllo e conferma; risultati provvisori / ufficiali |
| Classifiche | Piloti e costruttori calcolate dal database (regolamento 1.6 e 6.2), wild card e sostituti secondo il 5.4.2 |
| Race Control | Segnalazioni (a mano o importate dal CSV del modulo), difese, scadenze del regolamento 7.3, decisioni dei giudici |
| Penalità | Secondi, posizioni, squalifica, punti patente, warning, reprimende, ultima posizione, punti in classifica; annullabili |
| Patenti a punti | Saldo automatico (massimo 8, a 0 squalifica e ripartenza da 2), 2 warning = -1 punto, storico movimenti |
| Assenze | Indisponibilità, conteggio assenze, sanzioni **proposte** allo staff (conferma o scarta) |
| Statistiche e Hall of Fame | Statistiche per pilota e confronto, albo d'oro dal 2017, vittorie di sempre, record |
| Esportazioni | Immagine PNG e PDF **a colori** nello stile DSP, Excel e CSV (solo dati) di classifiche, risultati, calendario, statistiche e decisioni |
| Discord | Pubblicazione nei canali del server DSP (immagine in stile DSP + testo) di classifiche, risultati, calendario, statistiche e decisioni (**senza motivazione**). Quando un risultato diventa ufficiale, risultato e classifiche partono in automatico nei canali scelti |
| Twitch (DSP Live TV) | Stato della diretta in Dashboard, avviso automatico su Discord quando parte la diretta, video registrato collegato da solo alla gara nel calendario, titolo della diretta impostato da solo prima della gara. Controllo ogni 2 minuti anche ad app chiusa |
| Le Mans Ultimate | Special events ufficiali (inseriti dallo staff, con link alla pagina ufficiale), presenze dei piloti (ci sono / forse / no, classe, fasce orarie), equipaggi da 2-3 piloti con avvisi, avviso in Dashboard, pubblicazione su Discord di presenze ed equipaggi |
| Grafica | Tema scuro e chiaro, piloti mostrati sul colore della vettura. Regola: tutto ciò che l'app produce è a colori, mai in bianco e nero |

Regola generale: **gli amministratori possono modificare a mano qualsiasi dato**. I controlli sportivi sono avvisi, mai blocchi, e ogni modifica finisce nel registro operazioni.

---

## Come si aggiorna l'app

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

Stato sul database DSP: **tutte eseguite, tutti i test superati**.

I dati personali (email, telefoni) non stanno nel repository: sono stati caricati una volta con un file a parte.

## Funzioni server (Supabase → Edge Functions)

| Nome | A cosa serve |
|---|---|
| `admin-users` | Creazione e gestione utenti (solo amministratori) |
| `discord-post` | Invio dei messaggi a Discord: legge l'indirizzo del canale sul server, così non passa mai dall'app |
| `twitch` | Controllo della diretta (chiamata dal database ogni 2 minuti), avviso su Discord, video nel calendario, titolo della diretta. Richiede i secrets `TWITCH_CLIENT_ID` e `TWITCH_CLIENT_SECRET` |

## Collegare un canale Discord

1. Su Discord: impostazioni del canale → **Integrazioni** → **Webhook** → **Nuovo webhook** → **Copia URL webhook**.
2. Nell'app (da amministratore): **Esportazioni** → in fondo **Canali Discord** → nome del canale, incolla l'indirizzo, spunta cosa pubblicarci → **Aggiungi canale** → **Prova**.
3. Può pubblicare chi ha il permesso **Esportazioni → Crea**.

## Collegare Twitch (DSP Live TV)

1. Su https://dev.twitch.tv/console → **Registra la tua applicazione**: nome a piacere, URL di reindirizzamento `http://localhost`, categoria "Application Integration", tipo client **Riservato**. Copiare **ID client** e generare un **Segreto client**.
2. Su Supabase → **Edge Functions → Secrets**: aggiungere `TWITCH_CLIENT_ID` e `TWITCH_CLIENT_SECRET` (mai nell'app, mai su GitHub, mai in chat).
3. Nell'app (da amministratore) → **Twitch**: scrivere il canale e salvare. Per il titolo automatico: **Collega account Twitch** con l'account del canale.
4. Per l'avviso di diretta: in **Esportazioni → Canali Discord** spuntare "Dirette Twitch" sul canale scelto.

## Sicurezza

- Nell'app c'è solo la chiave **pubblica** di Supabase. La chiave segreta (service_role) non va mai nell'app né su GitHub.
- Ogni tabella è protetta da RLS: un collaboratore vede e modifica solo i moduli per cui ha il permesso, anche con chiamate dirette al database.
- I file esportati si salvano solo dove l'utente sceglie con "Salva con nome".
- Le chiavi di Twitch stanno solo nei secrets di Supabase; l'autorizzazione dell'account Twitch è salvata in una tabella che l'app non può leggere.
- Gli indirizzi dei canali Discord li vedono solo gli amministratori, non finiscono nel registro operazioni e l'invio passa dal server. I messaggi non possono menzionare @everyone, @here o ruoli.
- Il riconoscimento del testo dei PNG gira sul computer: nessuna immagine viene inviata fuori.

---

## Versioni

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
- Google Calendar
- Lingua inglese
