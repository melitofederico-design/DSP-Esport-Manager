# DSP eSport Manager – istruzioni per Claude Code

Gestionale dei campionati DSP eSport Community: Tauri 2 + React + TypeScript (Windows e Android),
database e funzioni su Supabase (progetto "DSP Esport", id `ifavpgrthpnfximuykaf`).
L'app, i commenti e i messaggi di commit sono in **italiano**; scrivi all'utente in italiano semplice.

## Autorizzazioni del proprietario (30/11/2026)

Il proprietario del progetto ha autorizzato Claude Code a lavorare **in autonomia**, senza chiedere
conferma ogni volta, per:

1. **Unire in `main`** le pull request, quando tutti i controlli di GitHub sono verdi (commit di merge, non squash).
2. **Pubblicare l'app** (Windows + Android): versione, note in `CHANGELOG.md`, rilascio. **Dal 09/12/2026 solo quando
   il proprietario lo chiede**, raggruppando più modifiche in una versione. Dal 14/12/2026 il repository è **pubblico**
   (scelta del proprietario): i minuti di GitHub Actions sono gratuiti e senza limite. Le modifiche pronte si
   uniscono in `main` e aspettano il rilascio; le Edge Functions si possono ripubblicare subito.
3. **Ripubblicare le Edge Functions** su Supabase quando vengono modificate.
4. **Eseguire le migrazioni** sul database vero.

Restano **sempre da chiedere prima**:
- migrazioni che cancellano o modificano dati esistenti (`delete`, `update` di righe, `drop`, `truncate`,
  cambi di tipo che perdono informazioni);
- tutto ciò che riguarda segreti, chiavi, utenti/permessi reali e i dati personali dei piloti;
- cambiare il servizio IA o i suoi costi; disattivare controlli o test.

Mai pubblicare con un test rosso, mai saltare o disattivare un test per far passare una build.

## Comandi

- `npm ci` – installa le librerie nelle versioni bloccate in `package-lock.json` (se cambi una dipendenza, aggiorna e salva anche quel file)
- `npm run typecheck` – controllo dei tipi
- `npm test` – test della logica (Vitest, file `src/**/*.test.ts`)
- `bash scripts/test-db.sh` – migrazioni + test SQL su un Postgres **vuoto di prova** (vedi README, "Test automatici")
- `npx vite build` – build web (la build vera dell'app la fa GitHub)
- `node scripts/ui-check/check-pages.cjs <cartella>` – controllo di tutte le pagine con un Supabase finto (vedi README, "Test automatici")

## Come si lavora

1. Ramo di lavoro (mai direttamente su `main`), commit piccoli e descritti, in fondo a ogni commit
   la riga `Co-Authored-By: Claude …` (il merge 940bbce segna l'inizio dello sviluppo con Claude Code).
2. Test: `npm run typecheck && npm test`; se tocchi `supabase/migrations` o `supabase/tests`, anche `scripts/test-db.sh`.
   Ogni funzione nuova del database: `revoke all … from public, anon;` + `grant execute … to authenticated`
   (o `to service_role`); il test 0039 controlla che nessuna resti aperta.
3. Pull request verso `main` con descrizione in italiano; attesa dei controlli "Test", "Test database" e "Controllo pagine".
4. Merge in `main` quando è tutto verde.

## Pubblicare una nuova versione

1. Aumenta la versione **negli stessi 5 punti**: `package.json`, `package-lock.json` (2 righe in alto), `src-tauri/tauri.conf.json`,
   `src-tauri/Cargo.toml`, riga "Versione attuale" del `README.md`.
   Correzioni: 0.33.0 → 0.33.1; novità: 0.33.x → 0.34.0.
2. In `CHANGELOG.md` aggiungi in cima la sezione `### X.Y.Z – gg/mm/aaaa`: è il testo che staff e piloti
   leggono in "Cerca aggiornamenti" e nella Release su GitHub. Scrivilo per loro (cosa cambia nell'uso),
   non per programmatori.
3. Versione + note passano da pull request e merge come ogni altra modifica.
4. Da `main` lancia il workflow **"Rilascio (Windows + Android)"** (`release.yml`, input `pubblica=true`):
   `gh api -X POST repos/melitofederico-design/DSP-Esport-Manager/actions/workflows/release.yml/dispatches -f ref=main -F 'inputs[pubblica]=true'`
5. Segui l'esecuzione (`gh api …/actions/runs`) fino alla fine e controlla che Windows e Android siano verdi.
   Se fallisce: leggi i log, correggi, nuova versione di correzione. Non lasciare una versione a metà.

## Edge Functions (Supabase)

- Si pubblicano con lo strumento Supabase `deploy_edge_function` (file completo).
- `verify_jwt`: **true** per `race-control-ai`, `png-reader`, `discord-post`, `admin-users`; **false** per tutte le altre
  (`twitch`, `discord-bot`, `lmu-sync`, `lmu-bop`, `segnalazioni-sync`, `calendario`, `registrazione`, `aggiornamenti`, `auth-bridge`, `push`, `iscrizioni-sync`, `discord-onboarding`:
  si autenticano da sole). Non cambiarlo.
- Prima: `deno check` (in questo ambiente `esm.sh` può essere bloccato: usa una import map che lo
  rimanda a `npm:@supabase/supabase-js@2`). Dopo: controlla nei log di Supabase le prime chiamate.
- Segreti su Supabase: `GROQ_API_KEY` (l'unica IA: Gemini è stato tolto dal proprietario il 09/12/2026, non riproporlo), `RELEASE_TOKEN` e gli
  altri del README. OpenRouter è stato scartato dal proprietario (chiede un limite di spesa): non riproporlo.
  Non leggerli, non copiarli mai nel codice.

## Migrazioni

- File numerati in `supabase/migrations` (la 0004 con i nomi reali non è nel repository: nei test è
  sostituita da `supabase/ci/seed_0004_fake.sql`). Ogni migrazione deve poter essere rieseguita.
- Prima `scripts/test-db.sh` verde, poi eseguila sul database vero (strumento Supabase), poi il suo file
  di test se c'è (termina con un "errore voluto" che annulla i dati di prova).

## Regole sportive già decise con DSP (non cambiarle senza chiedere)

- **Distacchi dai PNG**: nel distacco va sempre il **tempo**, mai la penalità. Il distacco mostrato dal gioco
  comprende già la penalità (la classifica "Risultati (totali)" è quella finale): non si sommano secondi.
  La colonna delle penalità del PNG **non si legge** (scelta DSP del 14/12/2026): "Pen. gioco" resta vuota, si scrive a mano
  solo se serve. Se il distacco non si vede in nessun PNG: avviso, mai inventarlo.
- **Ruolo nei risultati**: iscritto alla categoria → Pilota ufficiale o Wild card (dalla sua iscrizione);
  iscritto a un'altra categoria della stagione → Sostituto; non iscritto → Sostituto, segnalato.
- **Giro veloce**: è di chi ha fatto davvero il giro più veloce (il tempo in viola). Il punto bonus vale solo se
  quel pilota è classificato ed è arrivato entro i primi 10 (impostazione della stagione `fastest_lap_top_n`);
  se il giro in viola è dall'11° in poi, o di un ritirato, **non si segna niente** (né il tempo né il punto, e non passa
  al più veloce tra i primi 10: scelta DSP del 10/12/2026). Il punto lo calcola il database (`dsp.calc_session`).
- **Lettura dei PNG** (scelta DSP del 10/12/2026): servono posizione, pilota, scuderia, griglia, soste, giro migliore
  (per il viola) e tempo/distacco (il 1° il tempo totale, gli altri il distacco dal 1°). Le colonne dei **punti** e delle
  **penalità non si leggono**: i punti li calcola il regolamento (25-18-15-12-10-8-6-4-2-1). La **scuderia** degli iscritti è sempre quella
  dell'iscrizione; quella del PNG serve solo per chi non è iscritto alla categoria.
- **Assenze** (scelta DSP del 09/12/2026): dopo la lettura dei PNG gli iscritti ufficiali che non compaiono vanno in
  fondo come DNP, con il controllo delle indisponibilità. Indisponibilità mancante o segnata dopo le 20:00 del giorno
  di gara → la sanzione (sempre 1 punto patente, Tabella Penalità 2.3: niente ultima posizione dalla 2ª, scelta DSP del 29/12/2026, migrazione 0086) si
  registra **da sola** al salvataggio della Gara, solo per i GP da Suzuka (14/12/2026) in poi (`dsp.absence_auto_sanctions`).
  Superamento delle assenze consentite e oltre 5 assenze sono solo avvisi per lo staff: niente -10 punti in classifica (scelta DSP del 29/12/2026, migrazione 0087).
- **Patente** (Tabella Penalità F1 25, punto 1.3, scelta DSP del 13/12/2026: vale sul regolamento 9): un nuovo pilota
  senza apertura parte da 5; massimo 8; a 0 **salta un GP** (sospensione) e poi riparte da **3**.
  **Ricarica** (correzione DSP del 13/12/2026): all'inizio di **ogni Season** (quando una stagione diventa "attiva")
  riceve **+1** da solo, una volta sola, **solo chi era pilota ufficiale nella Season precedente** (non wild card né
  sostituti; `dsp.season_started_recharge`, migrazione 0073). La tabella è in `dsp.regulations` (chiave `penalita`)
  e la legge l'IA di Race Control; i punti 9.2 e 9.3 del Regolamento Campionati sono allineati.
- **Iscrizioni dal modulo Google** (scelta DSP del 19/12/2026, migrazione 0079): la funzione `iscrizioni-sync` legge ogni
  15 minuti il foglio delle risposte (id in `dsp.signup_settings`, **mai nel codice**: il repository è pubblico e il foglio
  contiene email e telefoni) e `dsp.signups_import` confronta ogni risposta con l'anagrafica (email, telefono, Discord, ID EA,
  nome e cognome): un solo pilota → aggiornato; nessuno → pilota nuovo aggiunto da solo; più piloti → "da verificare", nessuna
  modifica. Chi si iscrive come staff o indica un ruolo va in `dsp.staff_members` (Amministrazione → Staff e iscrizioni).
- **Ingresso nel server Discord** (procedura approvata da DSP il 22/12/2026, `supabase/functions/discord-bot/ingresso.ts`):
  l'Onboarding di Discord chiede il simulatore; iRacing e LMU danno subito il loro ruolo, "Formula 1" un ruolo provvisorio che vede
  solo il canale con il pulsante. Il pilota scrive l'ID EA: diventa il soprannome e riceve **"Pilota Academy F1"** (non "Aspirante
  pilota", scartato). Il nome non si salva nel database. **Ingresso guidato** (`guida.ts`, migrazione 0080): ogni minuto il bot chiama i
  nuovi in una conversazione privata, fa confermare l'ID EA, un solo promemoria dopo 24 ore; si governa da
  `dsp.discord_ingresso_settings.mode` (`spento`, `prova` = solo `test_username`, `attivo`). **Benvenuto** in #benvenuto (migrazione 0081): un messaggio
  per ogni nuovo arrivato, una volta sola; acceso se `welcome_since` è compilato. A chi è già "Pilota F1" il bot toglie da solo il ruolo provvisorio (scelta DSP del 26/12/2026). Azione interna `ingresso`, passi `stato`, `rimuovi`, `prepara`, `domanda`:
  **ogni passo che modifica il server si fa solo dopo l'ok del proprietario**.
- **Le Mans Ultimate su Discord** (richiesta DSP del 23/12/2026, `supabase/functions/discord-bot/lmu.ts`, migrazione 0082): nel canale
  `presenze-endurance` il bot pubblica ogni martedì dalle 12:00 le gare della settimana (fonte LMU Helper; se è in ritardo riprova ogni ora,
  mai una settimana vecchia) e, per gli special events, i pulsanti Ci sono / Forse / No con più classi e più orari. Un solo tag al ruolo LMU per
  pubblicazione, nessun tag quando i piloti rispondono. Si governa da `dsp.lmu_discord_settings.mode` (`spento`, `attivo`); azione interna `lmu`,
  passi `stato`, `prepara`, `prova` (senza tag), `pulisci`, `apri` e `anticipa` (**solo dopo l'ok del proprietario**), `giro`. Immagini in `docs/discord/lmu`.
- **Balance of Performance LMU** (richiesta DSP del 28/12/2026, migrazione 0084): la funzione `lmu-bop` controlla ogni ora la guida ufficiale
  (categoria "Balance of Performance" indicata dal proprietario) e legge il PDF senza IA (`bop.ts`). Se manca anche una sola auto non salva niente e resta
  la versione precedente (esito in `dsp.lmu_settings.bop_result`). I documenti prima della 1.4 hanno altre colonne e non si leggono.
  **Auto consigliate** (migrazione 0085, `gare.ts`): dal solo BoP non si capisce qual è l'auto migliore (verificato), quindi si usano giri e vittorie reali di
  LMU BoP Tourism, solo dall'accesso JSON `/data`, 3 circuiti l'ora, con la fonte indicata (il proprietario ha comunicato di avere il permesso il 28/12/2026).
- **Messaggi Discord in inglese** (scelta DSP del 23/12/2026, `supabase/functions/discord-bot/en.ts`): indisponibilità F1/F2 e presenze LMU
  restano in italiano nel canale; il pulsante "English" ne manda una copia in inglese solo a chi lo preme. Testi fissi, senza IA: se cambi una frase
  italiana del bot, aggiorna anche `en.ts`. Risposte private in inglese a chi usa Discord in un'altra lingua. Testo inglese modificabile dallo staff:
  `msg_intro_en` (migrazione 0083). Dal 30/12/2026 il pulsante c'è anche nell'ingresso dei nuovi piloti (benvenuto, chiamata, promemoria, canale dell'ID EA).
- **Salvataggio dei risultati** (30/12/2026, migrazione 0088): l'app usa solo `dsp.save_result`, una sola operazione (tutto o niente). Se una lettura non riesce si mostra
  l'errore con "Riprova", mai una tabella vuota: salvandola si cancellerebbe il risultato. La ricarica patente si fa solo con `dsp.licence_recharge`, mai con un "+1 a tutti".
- I controlli sportivi sono avvisi, mai blocchi; gli amministratori possono correggere tutto a mano.
- L'IA di Race Control propone soltanto: la decisione la registra sempre un giudice.
