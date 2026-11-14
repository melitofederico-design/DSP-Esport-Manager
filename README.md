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
