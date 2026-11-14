# DSP eSport Manager – Fase 1 (Fondamenta)

Applicazione desktop Windows (Tauri 2 + React + TypeScript) con database centralizzato Supabase.

## Stato onesto di questa consegna
Scritto ma NON ancora eseguito (nell'ambiente di sviluppo non erano disponibili PostgreSQL, Rust né internet):
- Database (supabase/migrations/0001_foundation.sql) -> da eseguire e verificare con supabase/tests/0001_foundation_tests.sql
- Funzione server (supabase/functions/admin-users) -> da pubblicare e provare
- App desktop (src, src-tauri) -> da compilare tramite GitHub Actions (.github/workflows/build-windows.yml)
Nessuna funzione va considerata "completata" finché i test sul tuo Supabase non risultano superati.

## Cosa contiene la Fase 1
- Schema separato `dsp` nel database (le tabelle della versione 0.2 in `public` non vengono toccate)
- Utenti: massimo 5 amministratori (imposto dal database), guest illimitati con permessi individuali
  (vedi / crea / modifica / elimina / approva, per modulo)
- Sicurezza reale con RLS: i guest non possono scrivere su utenti/permessi nemmeno con chiamate dirette
- Registro operazioni di sola aggiunta (non modificabile né cancellabile)
- App: login, recupero password con codice via email, primo accesso con cambio password,
  gestione utenti e permessi, sessione salvata in Windows Credential Manager, controllo aggiornamenti
- Grafica: solo gli originali DSP forniti (src/assets), icona ricavata dalla mascotte originale

## Ordine delle operazioni (una alla volta, vedi istruzioni in chat)
1. Supabase: eseguire 0001_foundation.sql
2. Supabase: eseguire i test
3. Supabase: esporre lo schema `dsp` (Settings > API > Exposed schemas) e disattivare le registrazioni libere
4. Supabase: creare il primo utente e renderlo amministratore: select dsp.bootstrap_first_admin('email');
5. Supabase: pubblicare la funzione admin-users
6. GitHub: caricare il progetto, impostare URL e chiave pubblica Supabase, avviare la build
7. Scaricare e provare l'installer

## Sicurezza
- Nell'app c'è solo la chiave PUBBLICA di Supabase. La chiave segreta (service_role) non va mai messa nell'app né su GitHub.
- Gli aggiornamenti automatici richiedono una chiave di firma (Fase successiva): finché non è configurata, l'app non si aggiorna da sola.

## Fase 2 – Gestionale sportivo

File nuovi in `supabase/` (da eseguire nell'SQL Editor di Supabase, in quest'ordine):

1. `migrations/0002_sports_schema.sql` – tabelle giochi, campionati, stagioni, categorie, team, piloti, iscrizioni, circuiti, eventi.
2. `migrations/0003_seed_f1_26.sql` – dati iniziali DSP F1 26 Season 1 (nessun dato personale).
3. `migrations/0004_seed_drivers_season1.sql` – piloti e iscrizioni (contiene nomi reali: repository privato).
4. `tests/0002_sports_tests.sql` – 21 test; il risultato appare come "errore" voluto.

Regole: gli amministratori possono modificare a mano qualsiasi dato; i controlli sportivi sono solo avvisi;
ogni modifica è annotata nel registro operazioni. I dati iniziali si caricano una sola volta e non
sovrascrivono mai le modifiche manuali.

### Contatti piloti (riservati) e calendario F1/F2

5. `migrations/0005_calendar_f1_f2.sql` – gare F1 il lunedì, gare F2 il mercoledì.
6. `migrations/0006_driver_contacts.sql` – tabella email/telefono visibile solo agli amministratori (nessun dato personale nel file).
7. `tests/0006_contacts_tests.sql` – 11 test sui contatti.

I dati di email e telefoni NON stanno nel repository: si caricano una volta con un file a parte, da non pubblicare.
8. `migrations/0007_entry_role.sql` – titolo dell'iscrizione: Pilota ufficiale / Wild card.
