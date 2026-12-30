# DSP eSport Manager – Versioni

Novità di ogni versione, dalla più recente. Il testo della sezione "### VERSIONE" diventa in automatico le note dell'aggiornamento nell'app e della Release su GitHub (workflow "Build installer Windows").

## Versioni

### 0.66.0 – 30/12/2026

- **Risultati di gara più sicuri**: il risultato si salva tutto insieme o per niente. Se la connessione cade mentre la pagina si apre, compare "Riprova" invece di una tabella vuota.
- **Due piloti scambiati** nel risultato si correggono senza errori, e le penalità restano al loro pilota.
- **Patenti a punti**: al posto di "+1 a tutti" c'è il controllo della ricarica di inizio Season. Il punto va solo ai piloti ufficiali della Season precedente e mai due volte.
- **Classifiche su Discord**: se i dati non si caricano, non viene più pubblicata una tabella vuota.
- **Date e scadenze** sempre con l'ora di Roma, anche per chi è all'estero.
- **Più ordine sul telefono**: il nome della stagione si legge per intero e i pulsanti dei risultati sono allineati. Le schede delle pagine hanno tutte lo stesso stile.

### 0.65.0 – 28/12/2026

- **Le Mans Ultimate, Balance of Performance** (staff e piloti): una sezione nuova con i valori ufficiali di peso, potenza ed energia di ogni auto, circuito per circuito, con i colori del documento ufficiale. Le modifiche sono in verde se aiutano l'auto e in rosso se la penalizzano, e un elenco riassume cosa è cambiato. Si aggiorna da sola quando esce un nuovo documento.
- **Auto consigliate**: per ogni circuito, le tre auto migliori tra Hypercar, LMGT3 e LMP3, in base al giro più veloce e alle vittorie nelle gare online (dati di LMU BoP Tourism). Dove ci sono ancora poche gare conta solo il giro. È un'indicazione: l'auto con cui ti trovi meglio può valere di più.
- **Circuiti più grandi**: nelle schede degli special events il disegno della pista ora si vede bene, ed è più grande anche nella Dashboard. Corrette le sagome a cui mancava un pezzo di rettilineo, come Indianapolis, Lusail, Suzuka e Bahrain.

### 0.64.0 – 23/12/2026

- **Indisponibilità di F1 e F2 su Discord, nuova grafica**: il messaggio della settimana ha banner, bandiera e disegno del circuito, con assenti e sostituti più facili da leggere. Le regole non cambiano: assenza entro le 20:00 del giorno di gara, e chi la segna prima viene sostituito per primo.
- **Pulsante English su Discord**: nelle indisponibilità e nelle presenze Le Mans Ultimate mostra tutto in inglese, solo a chi lo preme, con i pulsanti già funzionanti. Chi usa Discord in un'altra lingua riceve in inglese anche le risposte del bot.
- **Testo in inglese modificabile** (staff, in Comunicazione → Indisponibilità): un campo nuovo per il messaggio in inglese. Se resta vuoto, vale il testo standard. L'anteprima mostra la nuova grafica.
- **Orari sempre in ora italiana**: date e orari dell'app non seguono più il fuso del telefono o del PC. Per chi è in Italia non cambia niente.

### 0.63.0 – 23/12/2026

- **Presenze Le Mans Ultimate con più classi**: per ogni special event puoi indicare tutte le classi con cui correresti, non più una sola, e tutti gli orari che ti vanno bene. Vale nell'app e su Discord.
- **Orari e classi più scelti** (staff, in Le Mans Ultimate → Presenze): due grafici mostrano in quali orari ci sono più piloti e quanti sono per classe, utili per formare gli equipaggi.
- **Presenze da Discord**: nel canale "presenze-endurance" il bot pubblica ogni martedì le gare LMU della settimana e, per gli special events, i pulsanti Ci sono, Forse e No. Le risposte arrivano da sole nell'app. Chi non è ancora collegato al suo profilo viene contato lo stesso su Discord, e la presenza entra nell'app appena lo staff conferma il collegamento.

### 0.62.1 – 20/12/2026

- **Special events Le Mans Ultimate**: gli orari di partenza si vedono direttamente sulla scheda dell'evento (per esempio "Ven, Sab, Dom · 04:00 10:00 14:00 18:00 23:00"), in ora italiana. Per gli eventi non ancora annunciati c'è scritto "Orari non ancora pubblicati".
- **Disegno dei circuiti aggiornato**: al posto dell'ovale ora ci sono le sagome vere di tutti i circuiti di Le Mans Ultimate, anche quelli dei DLC (Watkins Glen, Indianapolis, Daytona, Laguna Seca, Road Atlanta, Long Beach, Sebring, Fuji, Le Mans), e di Imola, Barcellona, Le Castellet, Austin, Montreal, Marina Bay, Spielberg, Budapest, Las Vegas, Città del Messico, Mugello, Shanghai e Monaco (utili anche per la Season 2). I disegni arrivano dai dati di OpenStreetMap (© OpenStreetMap contributors) e dal progetto open-source "f1-circuits" (licenza MIT).
- **Correzione**: il Gran Premio di Spagna non prende più il disegno di Spa.

### 0.62.0 – 19/12/2026

- **Season 2 in calendario**: 11 round dal Bahrain (8 febbraio) al Canada (17 maggio), F1 il lunedì e F2 il mercoledì alle 22:15, gare Sprint in Austria e Belgio, i due Pre Season Test, le pause e il Pre Season Show del 1° febbraio. La stagione è in bozza: diventa quella attiva quando lo staff lo decide.
- **Amministrazione → Staff e iscrizioni** (solo amministratori):
  - **Staff**: l'elenco di chi aiuta DSP, con i ruoli. Si può aggiungere e modificare a mano; chi si iscrive come staff nel modulo della stagione viene aggiunto da solo.
  - **Iscrizioni dal modulo**: le risposte del modulo Google d'iscrizione, controllate da sole ogni 15 minuti. Per ognuna l'app cerca il pilota per email, telefono, Discord, ID EA e nome e cognome: se lo trova aggiorna la sua scheda, se non trova nessuno lo aggiunge all'anagrafica, se ci sono più piloti possibili la segna "da verificare". Con "Importa adesso" il controllo parte subito.
- **Discord**: i ruoli dei piloti sono stati uniti in "Pilota F1" e "Pilota Academy F1".

### 0.61.3 – 15/12/2026

- **Lettura dei PNG più sicura con immagini poco nitide** (per esempio screenshot del video di Twitch): se due piloti risultano partiti dalla stessa casella in griglia, o il tempo del vincitore è sotto i 10 minuti (una cifra persa), l'app chiede all'IA e usa il suo valore quando risolve l'errore, con un avviso da controllare. Per una lettura migliore usa le immagini esportate dal gioco o gli screenshot della console o del PC.

### 0.61.2 – 15/12/2026

- **Lettura dei PNG uguale sul telefono e sul computer**: sul telefono i PNG non vanno più per primi all'IA. Si leggono come sul computer, casella per casella, con l'IA che controlla solo i dubbi e il giro veloce preso dal tempo in viola: stessa precisione del computer. Sul telefono la lettura è più lenta (un PNG alla volta, qualche minuto per una gara): se hai fretta, usa il computer.

### 0.61.1 – 14/12/2026

- **Lettura dei PNG senza penalità**: la colonna delle penalità del gioco non si legge più, "Pen. gioco" resta vuota e si scrive a mano solo se serve (il distacco del gioco comprende già la penalità). Nella schermata DSP non si leggono più nemmeno i punti: li calcola il regolamento. Lettura un po' più veloce.
- **Gioco dei piloti**: ai piloti storici della Hall of Fame e a quelli entrati dai risultati è stato aggiunto F1; d'ora in poi il gioco si aggiunge da solo anche quando un pilota entra nei risultati di una gara o nella Hall of Fame.

### 0.61.0 – 14/12/2026

- **Nuovi piloti da Discord più veloci da confermare** (Race Control → Indisponibilità e assenze, "Nuovi piloti su Discord"):
  - se il pilota non è in anagrafica, la colonna Pilota propone già "+ Nuovo pilota in anagrafica". Premendo **Conferma** si apre l'Anagrafica con la scheda già compilata: nickname, Discord, F1, patente 5 e, se il pilota li ha indicati, nome e cognome, scuderia e piattaforma. Dopo **Salva** il pilota viene collegato e la sua assenza o disponibilità resta registrata con l'ora del primo clic;
  - l'esito di Conferma (o l'avviso se manca qualcosa) compare sulla riga, accanto ai pulsanti;
  - si vedono la scuderia e la piattaforma che il pilota ha scelto su Discord.
- **Scuderia e piattaforma dal pilota**: se il sistema non le conosce, quando segna l'assenza su Discord il bot le chiede al pilota con un elenco. Quelle già scritte dallo staff non cambiano mai.
- **Patente** (Tabella Penalità F1 25): un nuovo pilota parte da 5 punti; a 0 punti salta un GP e poi riparte da 3; all'inizio di ogni Season riceve +1 da solo, una volta sola e fino a 8, chi era pilota ufficiale nella Season precedente. Le note delle pagine Patenti e dell'area pilota sono aggiornate.
- **Indisponibilità su Discord**: il messaggio della settimana menziona i ruoli @categoria F1 e @categoria f2 delle gare aperte.
- **Race Control, suggerimento IA**: all'IA vanno solo le parti utili dei regolamenti e la Tabella penalità, così non va più in errore per testo troppo lungo.

### 0.60.0 – 10/12/2026

- **Notifiche sul telefono per gli amministratori** (app Android): quando arriva una richiesta da accettare arriva una notifica, anche ad app chiusa. Toccandola si apre subito la pagina giusta:
  - nuovo pilota su Discord da confermare → Race Control → Indisponibilità e assenze;
  - nuova richiesta di registrazione → Anagrafica iscritti → Richieste di accesso piloti.
  Dopo l'aggiornamento entra nell'app Android con email e password e accetta il permesso delle notifiche.
- **Impostazioni → Notifiche** (amministratori): scegli quali notifiche ricevere, vedi i tuoi telefoni registrati (e puoi toglierli) e attiva le notifiche su questo telefono.
- **Lettura dei PNG più semplice**: la colonna dei punti non si legge più, i punti li calcola il regolamento (25-18-15-12-10-8-6-4-2-1). La scuderia dei piloti iscritti è sempre quella dell'iscrizione; quella del PNG serve solo per i sostituti.
- **Giro veloce**: se il tempo in viola è di un pilota arrivato dall'11° posto in poi, o ritirato, il giro veloce non si segna (né il tempo né il punto) e non passa a nessun altro.

### 0.59.0 – 10/12/2026

- **Controllo presenze dopo la lettura dei PNG**: i piloti ufficiali iscritti che non compaiono nella classifica del gioco vengono aggiunti in fondo come **DNP**. Per ognuno l'app dice se aveva segnato l'indisponibilità in tempo (entro le 20:00 del giorno di gara), in ritardo o per niente. Se un pilota "da scegliere a mano" è uno di loro, basta sceglierlo nella sua riga e la riga DNP sparisce da sola.
- **Scuderia dei piloti di nuovo letta sul telefono**: con la lettura dell'IA su Android la colonna scuderia restava vuota. Ora l'IA la legge insieme al resto e, se non si legge, l'app prende la scuderia dall'iscrizione del pilota alla categoria (con un avviso da controllare). I sostituti di un'altra categoria restano da scegliere a mano.
- **Sanzione automatica per le assenze non segnalate**, dalle gare di Suzuka in poi: quando salvi il risultato della Gara, chi non ha segnato l'indisponibilità entro le 20:00 riceve da solo la sanzione del regolamento (1 punto patente; dalla seconda volta anche l'ultima posizione al GP successivo). Il messaggio dopo il salvataggio dice a chi è andata; si annulla da Penalità. Il superamento delle assenze consentite resta da confermare in Race Control → Assenze.

### 0.58.3 – 09/12/2026

- **Lettura dei PNG più chiara**: quando due schermate della stessa gara si sovrappongono e nella seconda alcune righe vengono lette sfasate (un pilota una riga sopra o sotto), l'app tiene i piloti e i distacchi della prima schermata e lo dice con un'informazione, senza riempire il messaggio di avvisi rossi. Gli avvisi rossi restano per i dubbi veri.
- **IA solo con Groq**: Google Gemini è stato tolto anche da Race Control (suggerimento IA e chat dei giudici), perché non rispondeva quasi mai in tempo. Se Groq chiede di aspettare qualche secondo, l'app aspetta e riprova.

### 0.58.2 – 08/12/2026

- **Lettura dei PNG con l'IA più affidabile sul telefono**: tolto Google Gemini, che non rispondeva quasi mai e faceva
  aspettare fino a 40 secondi. Resta Groq: quando chiede di aspettare qualche secondo per il limite al minuto
  del piano gratuito (succede dalla terza immagine), si aspetta e si riprova con lui, che poi risponde in 2 secondi.
- Se Groq non risponde, i PNG si leggono sul telefono come prima.

### 0.58.1 – 08/12/2026

- **Giro veloce, regola corretta**: il giro veloce è di chi l'ha fatto davvero (il tempo in viola). Se quel pilota
  è arrivato dall'11° posto in poi, o si è ritirato, il punto bonus **non va a nessuno**: non passa più al più veloce
  tra i primi 10. Dopo la lettura dei PNG un messaggio lo spiega.

### 0.58.0 – 08/12/2026

- **Lettura dei PNG molto più veloce sul telefono**: su Android ogni schermata la legge prima l'IA
  (Groq, o Google Gemini di riserva), che risponde in pochi secondi, invece della lettura sul telefono, che era lenta.
  Le schermate si riconoscono da sole come prima (qualifiche, gara, premi) e restano gli stessi controlli:
  griglia, distacchi in ordine, piloti iscritti, giro veloce solo entro i primi 10.
- Se l'IA non risponde, i PNG si leggono sul telefono come prima e un messaggio lo dice.
- Sul computer non cambia nulla. Con la casella "Controllo con l'IA" spenta, anche sul telefono si legge solo sul dispositivo.

### 0.57.2 – 08/12/2026

- **Giro veloce secondo il regolamento DSP**: vale solo per chi arriva nei primi 10 ed è classificato.
  Se il giro più veloce della gara l'ha fatto un pilota arrivato dall'11° posto in poi, o ritirato, la lettura dei PNG
  dà il giro veloce al più veloce tra i primi 10 e lo spiega in un messaggio.
- Non compare più l'avviso "nei premi il giro più veloce è di… nella classifica di…" quando il premio del gioco
  è andato a un pilota che per il regolamento non può prenderlo.

### 0.57.1 – 08/12/2026
- **Risultati di gara, salvataggio**: "Riporta a provvisorio" e "Rendi ufficiale" ricaricavano la tabella e **cancellavano senza dirlo le righe appena lette dai PNG**, così "Salva" riscriveva il risultato vecchio e la classifica non cambiava. Ora le righe in modifica restano; "Rendi ufficiale" con modifiche non salvate prima salva.
- Accanto a "Salva risultato" compare **"Modifiche non salvate"** finché le righe lette o corrette non sono nel database.
- **Più veloce**: l'IA viene chiamata **solo quando la lettura sul dispositivo ha dubbi** (caselle vuote, distacchi fuori ordine, righe perse). Se la lettura è completa non si aspetta nessuno. Quando serve, l'IA risponde in pochi secondi; se è occupata, dopo al massimo 45 secondi si continua senza.
- **Telefono**: i PNG si leggono uno alla volta (insieme la memoria del telefono non bastava e una schermata poteva risultare vuota). Sul computer restano letti insieme.

### 0.57.0 – 08/12/2026
- **Risultati di gara, controllo con l'IA**: mentre l'app legge i PNG, la tabella (e la schermata dei premi) viene letta anche dall'IA (Groq, con Google Gemini di riserva). Le due letture si confrontano:
  - dove l'app non riusciva a leggere una casella, si usa quella dell'IA (con un avviso);
  - dove le due letture sono diverse compare un avviso con i due valori, da controllare sul PNG; per i distacchi si tiene quello in ordine con i vicini;
  - il nome letto dall'IA aiuta a riconoscere il pilota giusto.
- L'IA propone soltanto: tutto resta modificabile prima di salvare. Se l'IA non risponde, l'app usa solo la sua lettura, come prima.
- Si può spegnere con la casella **"Controllo con l'IA"** sotto il pulsante "Scegli PNG" (la scelta resta su quel dispositivo). Con il controllo acceso le schermate vengono inviate all'IA e non vengono salvate.

### 0.56.0 – 08/12/2026
- **Risultati di gara, lettura dei PNG più veloce e più sicura**: ora puoi scegliere **tutti i PNG insieme** (fine qualifiche, premi di fine gara, prima e seconda schermata della gara) e vengono letti contemporaneamente: circa il doppio più veloce di prima.
- Si riconoscono anche le schermate catturate dal **telefono** o dalla diretta: la prima schermata della gara e quella dei premi (con i titoli "contornati") prima non venivano riconosciute e riempivano la tabella di righe senza senso.
- Una schermata che non è una classifica né i premi ora viene **scartata con un messaggio**, senza sporcare le altre.
- **Controlli automatici sui numeri letti**: i distacchi devono crescere con la posizione (se una cifra è letta male, l'app rilegge quella casella e, se non basta, ti avvisa); le posizioni in griglia devono essere tutte diverse da 1 al numero di piloti (un "18" al posto di "8" viene corretto e segnalato). Controlla sempre gli avvisi prima di salvare.

### 0.55.1 – 08/12/2026
- **Android, prima installazione**: nella pagina della versione 0.55.0 su GitHub mancava il file dell'app Android (l'APK). Con questa versione torna disponibile. Chi ha già l'app non doveva fare niente: l'aggiornamento arrivava comunque con "Cerca aggiornamenti".

### 0.55.0 – 08/12/2026
- **Registro operazioni**: ogni operazione ha colore e simbolo (+ Creato, ✎ Modificato, ✕ Eliminato). Le righe si aprono anche da tastiera e il titolo sta sopra le schede "Operazioni" e "Controlli di coerenza".
- **Utenti e permessi**: lo stato "✓ Attivo" è verde e "– Disattivato" grigio, ben distinti dal ruolo.
- **Le Mans Ultimate (area pilota)**: le risposte "✓ Ci sono", "? Forse", "✕ No" usano i colori del tema e sono pulsanti grandi, comodi da toccare. Le date hanno il giorno della settimana e, se non ci sono eventi, la pagina spiega cosa comparirà.
- **Impostazioni**: mentre scrivi la nuova password vedi se è lunga almeno 10 caratteri e se le due coincidono. Le scelte dell'avatar (iniziali, icone, colori) dicono quale è selezionata anche a chi usa il lettore di schermo.
- **Controlli di coerenza**: il messaggio "nessuna discrepanza" ora si legge anche nel tema scuro (prima era chiaro su chiaro).

### 0.54.0 – 08/12/2026
- **Calendario più chiaro**: ogni evento mostra lo stato con colore, simbolo e testo (○ In programma, ✓ Disputato, ↻ Rinviato, ✕ Annullato). La data ha anche il giorno della settimana, il prossimo evento è in evidenza in alto e nell'elenco, gli eventi passati sono attenuati. Per lo staff, una gara passata ma ancora "In programma" mostra "! Da aggiornare", accanto al pulsante "✓ Disputato".
- **Calendario nell'area pilota**: su telefono ora è un elenco compatto (giorno grande a sinistra, gara e orario al centro, stato sotto) al posto delle schede lunghe. Lo sfondo della pagina arriva sempre in fondo allo schermo.
- **Race Control**: le segnalazioni hanno un bordo colorato e un'etichetta chiara per lo stato (Da decidere, Decisa, Archiviata, in ritardo). Sopra l'elenco c'è un filtro per stato con i conteggi. Le schede si aprono anche da tastiera.
- **IA separata dai giudici**: tutto ciò che viene dall'IA (suggerimenti e risposte in chat) ha un colore proprio, viola, e la scritta "IA · solo proposta"; le decisioni sono nella sezione "Decisioni dei giudici". L'IA continua solo a proporre: la decisione la registra sempre un giudice.

### 0.53.0 – 08/12/2026
- **Giri delle gare calcolati da soli**: dato che il regolamento prevede gare al 50% di quelle vere, l'app ricava i giri di ogni Gara dai giri del Gran Premio reale (metà, arrotondata per eccesso come nel gioco: ad esempio Monza 53 → 27, Zandvoort 72 → 36). Le statistiche dei giri completati si riempiono quindi anche per le gare già corse, senza scrivere niente. Se una gara è stata diversa (accorciata, bandiera rossa…), basta scrivere i giri veri in "Giri della gara": vincono sempre su quelli calcolati. Anche le **Sprint** sono al 50%: i loro giri sono un terzo di quelli della gara vera (come le Sprint reali, circa 100 km), poi la metà, per eccesso (Monza 9, San Paolo 12).
- **Calendario → Circuiti**: nuova colonna "Giri della gara vera", già compilata per tutti i circuiti. Quando si crea un circuito nuovo si compila da sola se è un circuito F1 conosciuto, anche di un calendario passato (Paul Ricard, Portimão, Imola, Sochi, Istanbul, Hockenheim, Sepang, Mugello…); altrimenti si scrive una volta a mano.
- **Campionati**: nuovo campo "Lunghezza delle gare (%)", 50 per tutti i campionati attuali.

### 0.52.0 – 08/12/2026
- **Statistiche più complete**: nella scheda Stagione ci sono nuove colonne: punti per gara, **giri completati**, arrivi, arrivi a punti, miglior arrivo, vittorie e podi nelle Sprint, partenze dalla prima fila e hat-trick (pole, vittoria e giro veloce nello stesso weekend). In **Record di sempre** arrivano le classifiche dei più giri completati, più arrivi a punti, più vittorie Sprint, più partenze in prima fila, più hat-trick e più punti per gara. "Di sempre" vuol dire dal 2026, con i risultati ufficiali caricati nell'app; titoli e vittorie storiche restano nella Hall of Fame.
- **Giri della gara**: in Risultati di gara, sotto "Modifica" di pole e giro veloce, lo staff scrive quanti giri aveva la gara. Ogni pilota riceve da solo i giri della gara meno i giri di ritardo. Per i ritirati i giri si scrivono a mano nella nuova colonna "Giri" (se non li scrivi restano "sconosciuti", mai inventati). Le gare senza giri scritti non contano nei giri.
- **Nuovo aspetto, secondo passo**: menu laterale più ordinato, barra in alto con il percorso (sezione › pagina), link "Vai al contenuto" per chi usa la tastiera, avvisi temporanei in basso.
- **Dashboard**: in alto la data e la prossima gara; subito sotto le cose da fare e le assenze; i riquadri numerici si cliccano e portano alla pagina giusta. Nell'area pilota ci sono le azioni rapide (Non ci sarò, Nuova segnalazione, presenze LMU) e le iscrizioni si leggono bene anche da telefono.
- **Classifiche e risultati**: totale e distacco restano sempre visibili a destra mentre scorri la classifica; le penalità sono etichette chiare (tempo del gioco e decisioni dei giudici) con una legenda sotto la tabella.

### 0.51.0 – 08/12/2026
- **Nuovo aspetto, primo passo**: colori, caratteri, pulsanti, campi, etichette, avvisi, tabelle e finestre ora seguono un'unica impostazione grafica, uguale in tutte le pagine (tema scuro e chiaro). Gli avvisi hanno anche un simbolo (✓, !, i), non solo il colore; i numeri di classifiche, tempi e punti sono allineati in colonna; il grassetto è più nitido.
- **Più comodo da tastiera**: quando si apre una finestra il cursore va subito nel primo campo, il tasto Tab resta dentro la finestra ed Esc la chiude; alla chiusura si torna dove si era.
- **Android**: l'app usa correttamente tutto lo schermo sui telefoni con notch o bordi curvi.
- **Le Mans Ultimate**: tornano le gare online giornaliere (da una fonte di riserva che riporta il calendario del Discord ufficiale) e gli orari degli special events vengono aggiunti da soli appena pubblicati, senza mai toccare quelli già scritti dallo staff.

### 0.50.0 – 08/12/2026
- **App in inglese, finalmente completa**: con la lingua inglese ora sono tradotte tutte le pagine, compresi menu, pulsanti, avvisi, messaggi di conferma, Salute del sistema, Indisponibilità, Stint, Le Mans Ultimate e l'area pilota (prima mancavano circa 900 frasi). Restano in italiano apposta solo i dati scritti dallo staff (nomi, decisioni, regolamenti) e i messaggi pubblicati su Discord. D'ora in poi un controllo automatico impedisce di pubblicare una versione con frasi nuove senza traduzione.
- **Salute del sistema, "Rendi verde…"**: un amministratore può rendere verde a mano una voce gialla o rossa, ad esempio per un problema già noto o già risolto fuori dall'app. Si sceglie per quanto tempo (1, 7, 30 o 90 giorni) e si può scrivere il motivo. La voce mostra chi l'ha resa verde e fino a quando. Torna rossa da sola se nel frattempo peggiora, e il verde si può togliere in qualsiasi momento con "Togli il verde a mano".
- **Race Control**: corretti il messaggio dopo la cancellazione di più segnalazioni ("Cancellate 3 segnalazioni") e la scritta "Pilota segnalato / Piloti segnalati".

### 0.49.0 – 08/12/2026
- **Assenze dopo le 20:00**: un'assenza segnata entro le 20:00 del giorno della gara è giustificata. Se è segnata dopo, conta come **assenza ingiustificata**: lo si vede su Discord, nella fila, nel riepilogo delle assenze e nell'area pilota (colonna "Esito").
- **Pilota del giorno dallo screenshot**: in Risultati puoi caricare anche lo screenshot dei premi di fine gara (Vittoria, Giro più veloce, Pilota del giorno…). L'app legge il nome nel riquadro "Pilota del giorno" e lo imposta da sola. Lo puoi sempre cambiare a mano con "Modifica" in "Pole, giro veloce, pilota del giorno". Se vincitore o giro veloce non coincidono con la classifica, compare un avviso.
- **Risultati, punti al 75% o al 50%**: premere i pulsanti non cancella più le modifiche non ancora salvate. Prima di cambiare i punti l'app chiede conferma.
- **Nomi diversi tra Discord e gioco**: il bot riconosce i piloti dal loro account Discord, non dal nome. Quando lo staff conferma un nuovo pilota, il suo nome Discord diventa uno dei suoi "altri nomi". Se in Risultati scegli a mano un pilota che il PNG non ha riconosciuto, l'app si ricorda il nome del gioco e la volta dopo lo riconosce da sola.
- **Comunicazione → Indisponibilità (nuova pagina)**: qui si scrive il testo del messaggio settimanale del bot e delle scritte dei pulsanti, con l'anteprima di come apparirà su Discord. Ci sono anche le impostazioni del bot (spostate da Race Control), i piloti collegati a Discord con i loro altri nomi (si possono scollegare) e l'elenco dei messaggi pubblicati.
- **Race Control, segnalazioni anonime**: l'app non mostra più "chi segnala". I nomi che arrivano dal modulo sono i **piloti segnalati**. Lo stesso vale nell'area pilota e per l'IA di Race Control.
- **Race Control, link delle clip**: i link delle clip sono pulsanti "▶ Apri clip" che si aprono sia dal computer sia dal telefono. C'è anche "Copia link".
- **Race Control, puntualità dei giudici**: ogni segnalazione ancora da decidere oltre la scadenza del responso (di solito 3 giorni dopo la gara) mostra "in ritardo di N giorni". In cima compare un avviso con il numero delle segnalazioni in ritardo.
- **Salute del sistema**: due nuovi controlli. **Risultati di gara** avvisa se una gara passata non ha i risultati inseriti o non li ha ancora convalidati. **Responsi dei giudici** conta le segnalazioni in ritardo.
- **Esportazioni**: l'immagine della classifica piloti contiene solo i piloti e quella dei costruttori solo i team. La nuova voce **"Classifiche piloti + costruttori (insieme)"** le mette nella stessa immagine, come prima.

### 0.48.2 – 08/12/2026
- **Salute del sistema**: un'attività appena creata, che non ha ancora fatto il primo giro, non compare più come "Non funziona" (succedeva al controllo delle assenze delle 00:01). Le due attività delle assenze su Discord hanno ora un nome chiaro, e il controllo ogni 10 minuti viene giudicato con la sua frequenza vera.
- **Assenze su Discord**: i nickname compaiono esatti, anche con trattini bassi o altri simboli (prima "Pilota_Rosso" diventava "PilotaRosso").

### 0.48.1 – 08/12/2026
- **Assenze su Discord, un messaggio per settimana**: F1 e F2 sono ora nello stesso messaggio, con un riquadro e i pulsanti per ogni categoria. Il messaggio parte alle **00:01 del giorno dopo l'ultima gara della settimana** (ad esempio, con l'ultima gara il mercoledì, parte giovedì alle 00:01) e contiene le gare della settimana successiva. Dopo una pausa di oltre 2 settimane senza gare parte alle 00:01, 5 giorni prima della prima gara (si può cambiare nelle impostazioni del bot).

### 0.48.0 – 08/12/2026
- **Assenze e sostituti su Discord**: per ogni gara il bot DSP pubblica nel canale delle indisponibilità un messaggio con tre pulsanti: "Non ci sono", "Posso sostituire" e "Annulla la mia scelta". Non serve più scrivere l'assenza a mano: nome, team e ora vengono presi in automatico.
- **La fila delle assenze**: il messaggio mostra a tutti gli assenti in ordine di segnalazione (con l'ora al secondo) e chi si è offerto per sostituire. **Chi segna prima l'assenza viene sostituito per primo**: il primo assente prende il primo sostituto o wild card che si è offerto, il secondo il secondo, e così via. Se un assente annulla, il suo sostituto passa da solo al prossimo assente.
- **Prima volta su Discord**: chi usa i pulsanti per la prima volta scrive il proprio nickname. Lo staff conferma chi è in Race Control → Indisponibilità e assenze → "Nuovi piloti su Discord". La scelta conta dall'ora del primo clic, quindi nessuno perde il posto in fila.
- **Area pilota**: in Indisponibilità il pulsante "Fila" mostra per ogni gara assenti e sostituti (la stessa lista di Discord). Il motivo dell'assenza lo vede solo lo staff.
- **Staff**: in Race Control → Indisponibilità e assenze c'è la fila di ogni gara, il pulsante "Pubblica adesso su Discord" e si può aggiungere o togliere a mano chi può sostituire. L'amministratore accende il bot e indica il canale; il messaggio parte da solo 5 giorni prima della gara alle 18:00 (si può cambiare).

### 0.47.1 – 06/12/2026
- **Sicurezza degli aggiornamenti su Windows**: l'app installa un aggiornamento solo se arriva davvero dallo spazio aggiornamenti di DSP. Il controllo ora è più severo. Nell'uso non cambia nulla.

### 0.47.0 – 04/12/2026
- **Risultati – PNG della gara giusta**: se carichi i PNG di un'altra gara (ad esempio Australia mentre sei su Giappone), l'app se ne accorge dal titolo del PNG. Puoi andare alla gara giusta portandoti dietro i PNG, annullare o usarli comunque.
- **Risultati – togli un PNG**: ogni PNG caricato ha il pulsante "Togli questo PNG", se ne hai caricato uno di troppo.
- **Risultati – punti al 75% o al 50%**: in "Classifica calcolata" scegli 100%, 75% o 50% per tutta la sessione, ad esempio per una gara accorciata. I punti tengono i decimali (12,5) in tutte le classifiche. Bonus pole e giro veloce si riducono allo stesso modo. I punti tolti dai giudici restano interi.
- **Registro operazioni – annulla una modifica**: gli amministratori possono annullare una singola operazione, cioè una modifica, una cancellazione o un inserimento. Se nel frattempo qualcuno ha cambiato di nuovo gli stessi dati, l'app lo dice e non annulla.
- **Twitch – gioco della diretta**: a ogni gioco dell'app (per ora F1) si può collegare il gioco di Twitch. Prima della gara la diretta prende in automatico il titolo e anche il gioco giusto. Dalla pagina Twitch si può anche cercare un gioco e impostarlo subito.
- **Race Control – segnalazioni dal modulo**: risolto il problema che dal 24/11 bloccava l'arrivo delle nuove segnalazioni. Una risposta modificata nel modulo dopo l'importazione bloccava tutte le altre. Le segnalazioni mancanti, comprese quelle dell'Australia, sono state recuperate. Le righe "ROUND …" messe a mano nel foglio non danno più avvisi.
- **Race Control – avviso privato su Discord**: quando arriva una segnalazione, il bot DSP può scrivere in privato ai piloti coinvolti. Il messaggio indica gara, sessione, giro, curva e codice per rispondere, e non dice mai chi ha segnalato. L'amministratore lo accende in Race Control, quando il bot è pronto. Nella scheda del pilota c'è il nuovo campo "ID utente Discord".

### 0.46.5 – 03/12/2026
- **Lettura dei PNG dei risultati**: ora legge anche gli screenshot presi dalla diretta Twitch. Prima, se la scritta "PTI." in alto a destra si leggeva male, l'app non trovava la tabella e riempiva le righe con lettere senza senso. Adesso trova la tabella e legge piloti, scuderie, griglia, soste, distacchi e punti.

### 0.46.4 – 03/12/2026
- **Scarica immagine su Android**: corretto l'errore "File exists" che su alcuni telefoni bloccava il salvataggio. Se il telefono dice che il nome è già occupato, l'immagine si salva con il nome successivo, ad esempio "Classifica piloti (2)". Nessun file esistente viene sovrascritto.

### 0.46.3 – 03/12/2026
- Statistiche sul telefono: i titoli delle colonne da ordinare (Gare, Vitt., Podi…) sono più larghi e più facili da toccare.
- Per lo staff tecnico: a ogni modifica GitHub controlla da solo tutte le pagine dell'app, su telefono e computer, prima di pubblicarla. Se una pagina va in errore o esce dallo schermo, ce ne accorgiamo prima che arrivi a voi.

### 0.46.2 – 03/12/2026
- **Immagini nella Galleria del telefono Android**: dopo "Scarica immagine" la foto compare nella Galleria, nell'album **«DSP eSport»**. Sul telefono il file è nella cartella **Immagini › DSP eSport**. PDF, Excel e CSV restano in Download › DSP eSport.

### 0.46.1 – 03/12/2026
- **Immagini salvate dal telefono Android**: adesso le trovi davvero. Vanno nella stessa cartella dei PDF: **Download › DSP eSport**. Si aprono dall'app "File" e di solito compaiono anche nella Galleria. Prima finivano nella cartella Immagini, dove su alcuni telefoni non comparivano.

### 0.46.0 – 03/12/2026
- **Avvio più veloce**: all'apertura l'app scarica meno della metà di prima.
  - Ogni pagina si prepara solo quando la apri. La prima volta può comparire per un attimo "Caricamento…".
  - Gli strumenti più pesanti, cioè il salvataggio in Excel e la lettura dei PNG dei risultati, si preparano solo quando li usi la prima volta.
- Su telefoni e computer meno potenti la differenza si nota di più.

### 0.45.0 – 03/12/2026
- **Più comoda sul telefono**:
  - Calendario, Campionati e stagioni, Categorie, Piloti e Team: ogni riga diventa una scheda, con "Modifica" ed "Elimina" sempre visibili. Non serve più scorrere la tabella di lato.
  - Le istruzioni lunghe in cima alle pagine (Risultati, Classifiche, Penalità, Race Control, Comunicati, Reclami, Esportazioni, Registro operazioni) sono dentro "Come funziona": si aprono con un tocco.
  - Registro operazioni: i filtri sono raccolti in "Filtri e ricerca" e non occupano più tutto lo schermo.
  - Hall of Fame: si vedono tutte le schede, anche "Modifica albo". In Classifiche la legenda va a capo e si legge tutta.
  - Caselle da spuntare, titoli delle colonne in Statistiche e collegamenti più grandi, più facili da toccare col dito.
  - Area piloti: c'è anche qui la barra in basso con Home, Calendario, Classifiche e Altro.
- **Più sicura**: se una pagina ha un problema, si ferma solo quella. Compare il messaggio "Questa pagina ha avuto un problema" con i pulsanti per riprovare. Il resto dell'app continua a funzionare (prima diventava tutta bianca).

### 0.44.3 – 02/12/2026
- **Salvare dal telefono Android**: corretto l'errore "il contenuto del file non è arrivato" su "Scarica immagine", "Salva PDF" e "Scarica Excel". Ora il file arriva davvero al telefono:
  - immagini nella Galleria, album "DSP eSport";
  - PDF ed Excel in Download › DSP eSport.

### 0.44.2 – 02/12/2026
- **Salvare dal telefono Android**: su alcuni telefoni "Scarica immagine", "Salva PDF" e "Scarica Excel" non facevano niente, senza nessun messaggio. Ora il file arriva al telefono in modo molto più leggero e il salvataggio non blocca l'app:
  - immagini nella Galleria, album "DSP eSport";
  - PDF ed Excel in Download › DSP eSport.
- Mentre salva compare "Salvataggio in corso…". Se il telefono non riesce a salvare, ora compare un messaggio rosso con il motivo, invece di non succedere niente.

### 0.44.1 – 02/12/2026
- **Salva PDF dal telefono**: nell'app Android il pulsante "Salva PDF" di Esportazioni prima non faceva niente. Ora crea il PDF direttamente e lo salva in **Download › DSP eSport**, con una pagina per tabella, a colori nello stile DSP. Dal computer resta come prima, con la finestra di stampa e "Salva come PDF".

### 0.44.0 – 02/12/2026
La carriera arriva anche ai piloti, con il confronto e l'immagine.
- **Area pilota → La mia carriera**: ogni pilota vede la sua scheda carriera completa:
  - titoli e vittorie dal 2017;
  - numeri dal 2026, stagione per stagione;
  - Le Mans Ultimate;
  - penalità e patente, visibili solo a lui.
  
  Può aprire anche la carriera degli altri piloti e dei team: di loro vede tutto tranne penalità e patente.
- **Confronta con**: nella scheda carriera scegli un secondo pilota. Esce un confronto voce per voce (titoli, vittorie, podi, pole, giri veloci, punti, arrivo medio…) e in verde c'è chi è meglio. Le medie contano solo con almeno 5 gare.
- **Immagine della carriera e del confronto**: il pulsante "Immagine" crea la scheda nello stile DSP, da vedere in anteprima e scaricare.
  - Lo staff può anche pubblicarla su Discord, nei canali con l'argomento "Statistiche".
  - Nelle immagini non ci sono mai penalità e patente.
- Lo storico della Hall of Fame ora è collegato ai piloti: titoli e vittorie dal 2017 compaiono nelle schede carriera. I piloti storici sono in anagrafica come "non attivi".

### 0.43.0 – 02/12/2026
Statistiche di carriera.
- **Statistiche → Carriera**: la scheda completa di un pilota su tutte le stagioni:
  - titoli e vittorie dal 2017 (Hall of Fame);
  - dal 2026 gare, vittorie, podi, pole, giri veloci, Driver of the Race, arrivo medio, posizioni guadagnate, presenze e ruolo (ufficiale, wild card, sostituto);
  - stagione per stagione e Le Mans Ultimate.

  Penalità e patente le vedono solo lo staff con il permesso Penalità e il pilota stesso. Clicca il nome di un pilota nella tabella della stagione per aprire la sua carriera.
- **Carriera di un team**: albo d'oro, punti, vittorie e podi per stagione e piloti che ci hanno corso.
- **Statistiche → Record di sempre**: le classifiche di tutte le stagioni dell'app (più vittorie, podi, pole, giri veloci, punti, gare, miglior arrivo medio, posizioni guadagnate). Per le medie contano solo i piloti con almeno 5 gare. Titoli e vittorie dal 2017 restano nella Hall of Fame.
- Le carriere usano solo risultati ufficiali.

### 0.42.0 – 02/12/2026
Avvisi automatici su Discord per gli amministratori.
- **Avvisi di sistema**: se una voce della "Salute del sistema" diventa rossa, parte un messaggio nel canale Discord degli amministratori. Succede per esempio se si ferma una sincronizzazione, se l'IA non risponde, se un aggiornamento si blocca a metà o se lo spazio è quasi esaurito.
  - Il controllo gira ogni 10 minuti.
  - Finché la voce resta rossa arriva al massimo un avviso ogni 6 ore; quando torna a posto arriva il messaggio "Tornato a posto".
  - I messaggi non contengono dati dei piloti né menzioni (@everyone).
- **Come attivarli**: in Esportazioni → Canali Discord collega il canale degli amministratori e spunta **"Avvisi di sistema (amministratori)"**.
- **Registro eventi**: gli eventi più vecchi di 30 giorni si cancellano da soli.

### 0.41.0 – 02/12/2026
Salute del sistema: registro degli eventi.
- **IA di Race Control**: la pagina "Salute del sistema" ora vede anche le richieste rimaste senza risposta, non solo quelle arrivate dalla riserva. Se l'ultima richiesta è fallita il semaforo diventa rosso e spiega cosa fare.
- **Ultimi eventi**: in fondo alla pagina c'è l'elenco degli ultimi avvenimenti delle funzioni server, per esempio:
  - risposte dalla riserva Gemini e attese per il limite di Groq;
  - versioni dell'app pubblicate e pulizia dei file vecchi;
  - pubblicazioni su Discord non riuscite.

  Contiene solo esiti tecnici, mai testi delle segnalazioni o dati dei piloti.
- **Sicurezza**: se una pubblicazione su Discord fallisce per un errore di rete, l'indirizzo segreto del canale non compare più nel messaggio di errore.

### 0.40.0 – 02/12/2026
Nuova pagina "Salute del sistema" per gli amministratori.
- **Salute del sistema** (menu Amministrazione): un semaforo 🟢 🟡 🔴 per tutto ciò che lavora in automatico:
  - sincronizzazioni di Twitch, Segnalazioni e Le Mans Ultimate;
  - funzioni server e IA di Race Control;
  - pubblicazioni su Discord e aggiornamenti dell'app;
  - spazio usato rispetto al piano gratuito, avvisi sulla qualità dei dati, richieste di accesso in attesa.

  Ogni voce dice cosa non va e cosa fare. La pagina si aggiorna da sola ogni minuto.
- **Dashboard**: per gli amministratori, una riga "Sistema: tutto funziona" (o "N cose da controllare") che porta alla pagina.

### 0.39.1 – 02/12/2026
Controlli sui dati più utili e penalità protette per categoria.
- **Giudici per categoria**: le penalità applicate ai risultati (secondi, posizioni, squalifiche, punti) ora rispettano il limite di categoria del giudice, come già decisioni e segnalazioni.
- **Registro operazioni → Controlli**: nuovi avvisi per i dati da ricontrollare:
  - distacchi più lunghi dell'intera gara o più piccoli di chi è arrivato davanti;
  - tempo del vincitore troppo breve (probabile errore di lettura del PNG);
  - gare passate ancora "In programma";
  - gare segnate "Disputato" senza risultato.
- **Meno falsi avvisi**: i punti letti male dal PNG (per esempio "12" per un 14° o per un ritirato) non vengono più confrontati né salvati. I punti in classifica restano sempre quelli calcolati dal regolamento.

### 0.39.0 – 01/12/2026
Eventi segnati come disputati con un tocco.
- **Calendario**: accanto a ogni evento "In programma" o "Rinviato" c'è il pulsante **✓ Disputato**. Basta premerlo per segnarlo come disputato, senza aprire la modifica. Gli eventi già disputati mostrano l'etichetta "✓ Disputato".
- Il pulsante lo vede chi può modificare il calendario. Le gare continuano a passare da sole a "Disputato" quando il risultato della gara diventa ufficiale.

### 0.38.0 – 01/12/2026
Lotta per il titolo in dashboard.
- **Lotta per il titolo**: al posto del semplice "Duello" la dashboard mostra tutti i piloti ancora in corsa per il titolo, con il distacco e cosa serve a ciascuno al prossimo round (per esempio "fuori se il primo gli prende 15 punti o più").
- **Prossimo round**: dice se il primo può già chiudere il campionato e con quanto vantaggio su ogni rivale. Ci sono anche esempi pronti con la sola gara: "1° → campione se il secondo arriva 5° o peggio".
- Avvisa quando il titolo è assegnato matematicamente e quando un pilota può arrivare solo a pari punti (decidono i piazzamenti, prima le vittorie).
- Il conto usa i punteggi della stagione: gara, pole, giro veloce e sprint, se c'è.

### 0.37.1 – 01/12/2026
Esportazioni sul telefono Android.
- **Salva immagine** dall'app Android ora salva davvero: le immagini vanno nella **Galleria**, album "DSP eSport"; Excel e CSV nella cartella **Download › DSP eSport**. Prima su Android il file non veniva salvato, anche se l'app diceva il contrario.
- **Anteprima sul telefono**: la finestra non esce più dallo schermo, quindi si vede anche il pulsante "Scarica immagine". L'immagine si vede intera; toccala per ingrandirla e scorrerla in tutte le direzioni, toccala di nuovo per tornare a vederla intera.

### 0.37.0 – 01/12/2026
Più spazio sul telefono e IA di Race Control più affidabile.
- **Telefono**: la barra in basso (Home, Calendario, Classifiche, Altro) si nasconde quando scorri verso il basso e ricompare appena scorri verso l'alto o torni in cima. Così tabelle e classifiche si leggono per intero.
- **IA di Race Control**: se due giudici la usano nello stesso minuto, il servizio gratuito chiede qualche secondo di pausa. Ora l'IA aspetta quei secondi e risponde, invece di passare alla riserva (spesso sovraccarica) e dare errore dopo quasi due minuti.

### 0.36.0 – 30/11/2026
Anteprima delle immagini in Esportazioni.
- **Anteprima immagine**: in Esportazioni, accanto a "Scarica immagine", c'è di nuovo il pulsante per vedere l'immagine (classifiche, gara, penalità…) prima di salvarla. Dall'anteprima puoi chiuderla o scaricarla.

### 0.35.2 – 30/11/2026
Manutenzione: database più veloce e più ordinato.
- **Password dimenticata?**: se l'email di recupero non può partire, l'app ora dice di chiedere una nuova password allo staff DSP (prima mostrava un errore in inglese).
- **Velocità**: classifiche, statistiche e pagine con molti dati restano veloci anche quando le stagioni si accumulano.
- **Pulizia**: tolte dal database le tabelle vuote della prima versione dell'app e, a ogni aggiornamento, i file delle versioni vecchie (si tengono le ultime 3; gli installer restano nelle Release di GitHub).
- **Sicurezza**: chiusi alcuni accessi interni del database segnalati dai controlli di Supabase. Nulla cambia nell'uso.

### 0.35.1 – 30/11/2026
Recupero della password di nuovo funzionante.
- **Password dimenticata?**: scrivi la tua email e premi "Invia email". Ti arriva un'email da Supabase: aprila (anche dal telefono) e premi il link "Reset password", tenendo aperta l'app. L'app se ne accorge da sola e ti chiede la nuova password. Prima il link apriva una pagina di errore.

### 0.35.0 – 30/11/2026
Account dei giudici senza email, avatar con iniziali colorate e comunicati più protetti.
- **Account senza email**: nella pagina Utenti un amministratore può creare un account con un **nome utente** (es. "giudice.rossi") al posto dell'email. Si entra scrivendo il nome utente e la password; se la password si dimentica, la reimposta un amministratore.
- **Permessi Comunicati e Le Mans Ultimate**: ora si possono davvero dare ai collaboratori dalla pagina Utenti (prima venivano persi senza avviso).
- **Comunicati**: chi ha solo il permesso "Esportazioni" (per esempio i giudici) può pubblicarli su Discord ma non modificarne titolo e testo.
- **Profilo**: le iniziali come avatar si possono mettere su qualsiasi colore.
- **Tempo della pole**: lo screenshot di fine qualifiche del gioco ("Qualifiche brevi") viene letto correttamente.
- **IA di Race Control**: la riserva, quando Groq è sovraccarico, è Google Gemini (non OpenRouter, come indicato per errore nella 0.34.0).

### 0.34.0 – 30/11/2026
Tempo della pole dalle qualifiche, IA di Race Control più affidabile e giudici per categoria più sicuri.
- **Tempo della pole**: carica anche lo screenshot di **fine qualifiche** (con la 1ª posizione in cima) insieme ai PNG della gara, oppure dopo con "Aggiungi un altro PNG": pole e tempo si prendono da lì. Se in griglia partiva 1° un altro pilota (penalità), l'app lo segnala.
- **IA di Race Control**: ora usa **Groq** come servizio principale, con una riserva gratuita (OpenRouter). Google Gemini, sempre sovraccarico, non è più usato. I video allegati restano link da aprire.
- **Giudici per categoria**: corretto un difetto per cui un giudice limitato a una categoria poteva vedere segnalazioni, difese e chat delle altre categorie.

### 0.33.1 – 30/11/2026
Correzione: le note degli aggiornamenti mostrano di nuovo le lettere accentate (prima "pi?" al posto di "più").

Contiene anche tutte le novità della 0.33.0:
- **Risultati di gara** dalla schermata "Risultati (totali)" del gioco, anche in **due PNG** per i 22 piloti ("Aggiungi un altro PNG"): posizioni, piloti, team, griglia, distacchi, punti, pole e giro veloce.
- **Penalità del gioco**: nel distacco va sempre il tempo, mai la penalità; la penalità va in "Pen. gioco".
- **Ruolo del pilota automatico**: Pilota ufficiale, Wild card o Sostituto (iscritto a un'altra categoria o a nessuna).
- **Race Control, IA**: non si blocca più, passa subito alla riserva se Google Gemini è sovraccarico, e in chat mostra i secondi di attesa.
- Sicurezza: un collaboratore non può più modificare da solo le proprie categorie da giudice.

### 0.33.0 – 30/11/2026
Risultati di gara dalla schermata del gioco e IA di Race Control più rapida. Da questa versione l'app è sviluppata con Claude Code.
- **Risultati di gara**: si carica la schermata **"Risultati (totali)" del gioco** (anche catture della diretta). L'app legge posizioni, piloti, team, griglia, soste, distacchi, punti, pole (chi partiva 1°) e giro veloce (il tempo in viola). Il vecchio PNG DSP si legge ancora.
- **Due PNG per i 22 piloti**: scegli le due schermate insieme oppure aggiungi la seconda con **"Aggiungi un altro PNG"**. Le righe ripetute si contano una volta sola; posizioni mancanti, stesso PNG caricato due volte o Gara/Sprint mescolate vengono segnalati.
- **Penalità del gioco**: nel distacco va sempre il tempo, mai la penalità. Se il gioco mostra "x1 (+3 sec.)" al posto del tempo, il distacco si prende dall'altra schermata (comprende già la penalità) e la penalità va in "Pen. gioco". Se il distacco non si vede, l'app lo segnala.
- **Ruolo del pilota automatico**: Pilota ufficiale o Wild card dalla sua iscrizione; Sostituto se è iscritto a un'altra categoria (es. un pilota F2 in F1) o a nessuna. Resta modificabile a mano.
- **Race Control, IA**: non si blocca più. Risponde sempre entro pochi secondi o al massimo un paio di minuti; se Google Gemini è sovraccarico passa subito alla riserva. In chat la domanda compare subito con "L'IA sta rispondendo… N s" e le risposte sono più concise.
- Messaggi d'errore dell'IA chiari al posto di "non-2xx status code".
- Sicurezza: un collaboratore non può più modificare da solo le proprie categorie da giudice.
- Distacchi oltre l'ora (1:02:33,511) letti correttamente.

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
