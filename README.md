# DSP eSport Manager

Gestionale dei campionati **DSP eSport Community**: applicazione desktop per Windows (Tauri 2 + React + TypeScript) con database centralizzato su Supabase.

**Versione attuale: 0.6.0** (15/11/2026)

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
| Esportazioni | Excel, CSV e PDF (stampa A4 con grafica DSP) di classifiche, risultati, statistiche e decisioni |
| Grafica | Tema scuro e chiaro, piloti mostrati sul colore della vettura |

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

Stato sul database DSP: **tutte eseguite, tutti i test superati**.

I dati personali (email, telefoni) non stanno nel repository: sono stati caricati una volta con un file a parte.

## Sicurezza

- Nell'app c'è solo la chiave **pubblica** di Supabase. La chiave segreta (service_role) non va mai nell'app né su GitHub.
- Ogni tabella è protetta da RLS: un collaboratore vede e modifica solo i moduli per cui ha il permesso, anche con chiamate dirette al database.
- I file esportati si salvano solo dove l'utente sceglie con "Salva con nome".
- Il riconoscimento del testo dei PNG gira sul computer: nessuna immagine viene inviata fuori.

---

## Versioni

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
- Pagine pubbliche (classifiche, calendario, risultati, decisioni, Hall of Fame per i piloti)
- Discord e Twitch (DSP Live TV)
- Lingua inglese
- Le Mans Ultimate: calendario special events, presenze, equipaggi
