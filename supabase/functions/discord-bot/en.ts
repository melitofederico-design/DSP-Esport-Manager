// Versione inglese dei messaggi del bot (scelta DSP del 23/12/2026): il messaggio nel canale resta in italiano, il pulsante
// "English" ne manda una copia in inglese che vede solo chi lo preme. Testi fissi, senza IA: le frasi del bot si traducono qui,
// quindi chi cambia una frase italiana in logic.ts, lmu.ts o index.ts aggiorna anche questa tabella (lo controlla en_test.ts).
export const EN_BUTTON = (custom_id: string) => ({ type: 2, style: 2, label: "English", emoji: { name: "🇬🇧" }, custom_id });

const DAYS: Record<string, string> = { lun: "Mon", mar: "Tue", mer: "Wed", gio: "Thu", ven: "Fri", sab: "Sat", dom: "Sun" };
const MONTHS: Record<string, string> = { gennaio: "January", febbraio: "February", marzo: "March", aprile: "April", maggio: "May", giugno: "June", luglio: "July", agosto: "August", settembre: "September", ottobre: "October", novembre: "November", dicembre: "December" };
const G = "lun|mar|mer|gio|ven|sab|dom", M = Object.keys(MONTHS).join("|");

const RULES: [RegExp, string | ((...a: string[]) => string)][] = [
  // date
  [new RegExp(`(\\d{1,2}(?: (?:${M}))?) e (?=(?:${G}) \\d)`, "g"), "$1 and "],
  [new RegExp(`\\b(${G}) (?=\\d)`, "gi"), (_m, d) => `${DAYS[d.toLowerCase()]} `],
  [new RegExp(`(\\d{1,2}) (${M})\\b`, "g"), (_m, n, m) => `${n} ${MONTHS[m]}`],
  // messaggio delle indisponibilità
  [/📅 Settimana /g, "📅 Week "],
  [/Assenza entro le `20:00` del giorno di gara/g, "Report your absence by `20:00` on race day"],
  [/_Indisponibilità chiuse: per correzioni scrivete allo staff\._/g, "_Reporting is closed: contact the staff for corrections._"],
  [/\*\*ASSENTI \(/g, "**ABSENT ("], [/\*\*PRONTI A SOSTITUIRE \(/g, "**READY TO SUB ("],
  [/_nessuno, per ora_/g, "_nobody yet_"],
  [/ingiustificata \(dopo le 20:00\)/g, "unexcused (after 20:00)"],
  [/✅ sostituito da /g, "✅ replaced by "], [/🔎 cerca sostituto/g, "🔎 needs a sub"],
  [/ · al posto di /g, " · racing for "], [/🪑 in riserva/g, "🪑 on standby"], [/ · sostituto(?=\n)/g, " · sub"],
  [/\(elenco completo nell'app\)/g, "(full list in the app)"],
  [/L'elenco si aggiorna da solo a ogni risposta/g, "This is a copy: press English again for the latest list"],
  [/Orari in ora italiana/g, "All times are Italian time"],
  // gare e presenze LMU
  [/^Questa settimana: /g, "This week: "], [/\buno special event\b/g, "one special event"], [/\buna gara della settimana\b/g, "one race of the week"],
  [/(\d+) gare della settimana/g, "$1 races of the week"], [/\buna gara sempre aperta\b/g, "one always-open race"], [/(\d+) gare sempre aperte/g, "$1 always-open races"],
  [/(events?|race|races|week) e (?=one |\d)/g, "$1 and "], [/nessuna gara\./g, "no races."],
  [/GARA DELLA SETTIMANA/g, "RACE OF THE WEEK"], [/\*\*Ci sei\? Rispondi qui sotto\*\*/g, "**Are you in? Answer below**"],
  [/Ogni gara riparte circa ogni ora/g, "Each race restarts about every hour"], [/Ogni gara riparte circa ogni (\d+) ore/g, "Each race restarts about every $1 hours"], [/Ogni gara riparte circa ogni (\d+) minuti/g, "Each race restarts about every $1 minutes"],
  [/^ogni ora, dalle (.+) alle /gm, "every hour, from $1 to "], [/^ogni (\d+) ore, dalle (.+) alle /gm, "every $1 hours, from $2 to "], [/^ogni (\d+) minuti, dalle (.+) alle /gm, "every $1 minutes, from $2 to "],
  [/\(notte dopo\)/g, "(following night)"], [/⏱️ (\d+)(?:,(\d))? ore/g, (_m, a, b) => `⏱️ ${a}${b ? `.${b}` : ""} hours`],
  [/Circuito da annunciare/g, "Circuit to be announced"], [/Tutte le classi/g, "All classes"], [/Fonte: LMU Helper, sito non ufficiale/g, "Source: LMU Helper, unofficial site"],
  [/✅ \*\*Ci sono \(/g, "✅ **I'm in ("], [/❔ \*\*Forse \(/g, "❔ **Maybe ("], [/Orari non ancora pubblicati/g, "Times not published yet"], [/Evento concluso\./g, "Event finished."],
  [/Puoi scegliere più classi e più orari, e cambiare idea quando vuoi\./g, "You can pick several classes and times, and change your mind whenever you like."],
  [/Questo evento non è più aperto\./g, "This event is no longer open."],
  [/^Segnato: per (.+) non ci sei\./gm, "Noted: you're out for $1."], [/Sei segnato come \*\*Forse\*\* per /g, "You're marked as **Maybe** for "], [/\*\*Ci sei\*\* per /g, "**You're in** for "], [/✅ Fatto!/g, "✅ Done!"],
  [/Sei nuovo per l'app DSP: lo staff ti collega al tuo profilo, la risposta vale già da adesso\./g, "You're new to the DSP app: the staff will link you to your profile, your answer already counts."],
  [/Hai cambiato idea\? Premi di nuovo un pulsante nel messaggio dell'evento\./g, "Changed your mind? Press a button in the event message again."],
  [/Passo (\d) di 2 · Con quali classi correresti\?/g, "Step $1 of 2 · Which classes would you race?"], [/Passo (\d) di 2 · In quali orari puoi correre\?/g, "Step $1 of 2 · Which times suit you?"],
  [/Apri l'elenco e tocca \*\*tutte\*\* quelle che ti vanno bene\./g, "Open the list and tap **all** the ones you'd race."], [/Apri l'elenco e tocca \*\*tutti\*\* gli orari che ti vanno bene\./g, "Open the list and tap **all** the times that work for you."],
  [/^Scegli una o più classi$/g, "Pick one or more classes"], [/^Scegli uno o più orari$/g, "Pick one or more times"], [/^Cambia classi$/g, "Change classes"], [/^Ci sono$/g, "I'm in"], [/^Forse$/g, "Maybe"],
  [/Non sono riuscito a salvare, riprova tra poco\./g, "I couldn't save it, please try again shortly."],
  // risposte private sulle indisponibilità
  [/Assenza registrata\./g, "Absence recorded."], [/Sei in elenco per sostituire\./g, "You're on the sub list."], [/Assenza annullata: sei uscito dalla fila\./g, "Absence cancelled: you're off the list."], [/Non sei più in elenco per sostituire\./g, "You're no longer on the sub list."],
  [/ Sei (\d+)° tra gli assenti/g, " You're number $1 on the absence list"], [/ Sei (\d+)° tra chi può sostituire/g, " You're number $1 on the sub list"], [/, sostituito da /g, ", replaced by "], [/, al posto di /g, ", racing for "],
  [/Gara non trovata\./g, "Race not found."], [/La gara è già passata\./g, "This race is already over."],
  [/Non risulti pilota ufficiale di questa categoria: se vuoi correre al posto di qualcuno usa "Posso sostituire"\./g, "You're not an official driver in this category: to race for someone else use \"I can sub\"."],
  [/Avevi già segnato la tua assenza per questa gara\./g, "You had already reported your absence for this race."], [/Non si può più annullare: dopo le 20:00 del giorno di gara decide lo staff\./g, "It can't be cancelled any more: after 20:00 on race day the staff decides."],
  [/Non avevi segnato nessuna assenza per questa gara\./g, "You hadn't reported an absence for this race."], [/Sei pilota ufficiale di questa categoria: corri già con il tuo team\./g, "You're an official driver in this category: you already race for your team."],
  [/Hai segnato la tua assenza per questa gara: annullala prima di offrirti come sostituto\./g, "You reported your absence for this race: cancel it before offering to sub."], [/Ti eri già offerto per questa gara\./g, "You had already offered to sub in this race."], [/Non ti eri offerto per questa gara\./g, "You hadn't offered to sub in this race."],
  [/Non risulti collegato a nessun pilota DSP: non c'è nulla da annullare\./g, "You're not linked to any DSP driver: there's nothing to cancel."], [/Non risulti collegato a nessun pilota DSP\./g, "You're not linked to any DSP driver."],
  [/Hai già una richiesta in attesa: lo staff la conferma a breve, la tua prima scelta resta valida\./g, "You already have a pending request: the staff will confirm it soon, your first choice still counts."], [/Hai già una richiesta in attesa: lo staff la conferma a breve\./g, "You already have a pending request: the staff will confirm it soon."],
  [/^Grazie! È la prima volta: lo staff deve confermare che sei /g, "Thanks! It's your first time: the staff must confirm that you are "], [/La tua scelta \(assenza\) resta/g, "Your choice (absence) resta"], [/La tua scelta \(disponibilità a sostituire\) resta/g, "Your choice (available to sub) resta"],
  [/resta registrata con l'ora di adesso e comparirà in elenco appena confermata\./g, "is recorded with the current time and will appear on the list once confirmed."],
  [/\*\*Indica la scuderia e la piattaforma\*\* qui sotto/g, "**Pick your team and platform** below"], [/\*\*Indica la scuderia\*\* qui sotto/g, "**Pick your team** below"], [/\*\*Indica la piattaforma\*\* qui sotto/g, "**Pick your platform** below"],
  [/serve allo staff per trovarti il sostituto/g, "the staff needs it to find your sub"], [/serve allo staff per l'anagrafica/g, "the staff needs it for the driver list"],
  [/^Per quale scuderia corri\?$/g, "Which team do you race for?"], [/^Da quale piattaforma giochi\?$/g, "Which platform do you play on?"],
  [/^Piattaforma indicata: /g, "Platform saved: "], [/^Scuderia indicata: /g, "Team saved: "], [/ Grazie!$/g, " Thanks!"],
  [/La richiesta non è più in attesa: per la (?:piattaforma|scuderia) scrivi allo staff\./g, "This request is no longer pending: please contact the staff."],
  [/La tua (?:piattaforma|scuderia) è già indicata: per cambiarla scrivi allo staff\./g, "It's already set: contact the staff to change it."], [/Scuderia non trovata\./g, "Team not found."], [/Piattaforma non valida\./g, "Invalid platform."], [/Scelta non valida\./g, "Invalid choice."],
  [/^Utente Discord non riconosciuto\.$/g, "Discord user not recognised."], [/^Azione non supportata\.$/g, "Action not supported."],
  [/^Chi sei\? \(solo la prima volta\)$/g, "Who are you? (first time only)"], [/^Il tuo nickname nel campionato DSP$/g, "Your nickname in the DSP championship"], [/^Scrivi il tuo nickname\.$/g, "Write your nickname."],
  [/^Non è stato possibile registrare la richiesta, riprova tra poco\.$/g, "The request could not be recorded, please try again shortly."], [/^Richiesta non valida\.$/g, "Invalid request."], [/^Pulsante non valido\.$/g, "Invalid button."],
];
export const en = (s: string): string => RULES.reduce((t, [re, to]) => t.replace(re, to as string), s);

const TEXT = new Set(["content", "title", "description", "label", "placeholder", "text"]);
/** Traduce i testi di una risposta e segna i pulsanti con ":en", così anche i passi dopo restano in inglese. */
// deno-lint-ignore no-explicit-any
export function toEnglish(v: any, key = ""): any {
  if (typeof v === "string") return TEXT.has(key) ? en(v) : key === "custom_id" && /^(dsp|lmu):/.test(v) && !v.endsWith(":en") ? `${v}:en` : v;
  if (Array.isArray(v)) return v.map((x) => toEnglish(x, key));
  return v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toEnglish(x, k)])) : v;
}

/** Copia in inglese di un messaggio LMU già pubblicato (riquadri e pulsanti), visibile solo a chi la chiede. */
// deno-lint-ignore no-explicit-any
export function lmuCopy(message: any) {
  // deno-lint-ignore no-explicit-any
  const embeds = (message?.embeds ?? []).map((e: any) => ({ title: e.title, description: e.description, color: e.color,
    ...(e.image?.url ? { image: { url: e.image.url } } : {}), ...(e.thumbnail?.url ? { thumbnail: { url: e.thumbnail.url } } : {}), ...(e.footer?.text ? { footer: { text: e.footer.text } } : {}) }));
  // deno-lint-ignore no-explicit-any
  const components = (message?.components ?? []).map((r: any) => ({ type: 1, components: (r.components ?? []).filter((c: any) => c.custom_id !== "lmu:en")
    // deno-lint-ignore no-explicit-any
    .map((c: any) => ({ type: c.type, style: c.style, label: c.label, emoji: c.emoji?.name ? { name: c.emoji.name } : undefined, custom_id: c.custom_id })) })).filter((r: any) => r.components.length);
  return toEnglish({ content: "", embeds, components });
}
