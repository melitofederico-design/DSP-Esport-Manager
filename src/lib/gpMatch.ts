// Riconosce il Gran Premio da un testo (titolo del PNG del gioco, titolo/circuito/paese della gara)
// per evitare di caricare i PNG di una gara in un'altra (es. Australia dentro Giappone).
// Si confrontano "chiavi" di paese: il nome nel PNG può essere in italiano o in inglese,
// e la gara nel database può avere titolo in inglese, paese in italiano, circuito per nome.

type Gp = { key: string; label: string; words: string[] };

// Le parole si cercano intere (AUSTRIA non trova AUSTRALIA). Le più specifiche prima.
export const GPS: Gp[] = [
  { key: "AUS", label: "Australia", words: ["AUSTRALIA", "AUSTRALIAN", "MELBOURNE", "ALBERT PARK"] },
  { key: "CHN", label: "Cina", words: ["CINA", "CHINA", "CHINESE", "SHANGHAI"] },
  { key: "JPN", label: "Giappone", words: ["GIAPPONE", "JAPAN", "JAPANESE", "SUZUKA"] },
  { key: "BHR", label: "Bahrain", words: ["BAHRAIN", "BAHREIN", "SAKHIR"] },
  { key: "SAU", label: "Arabia Saudita", words: ["ARABIA SAUDITA", "SAUDI ARABIA", "SAUDI ARABIAN", "SAUDITA", "SAUDI", "JEDDAH", "GEDDA"] },
  { key: "MIA", label: "Miami", words: ["MIAMI"] },
  { key: "EMI", label: "Emilia-Romagna", words: ["EMILIA ROMAGNA", "IMOLA"] },
  { key: "MON", label: "Monaco", words: ["MONACO", "MONTE CARLO", "MONTECARLO"] },
  { key: "ESP", label: "Spagna", words: ["SPAGNA", "SPAIN", "SPANISH", "ESPANA", "BARCELLONA", "BARCELONA", "CATALUNYA", "MADRID", "MADRING"] },
  { key: "CAN", label: "Canada", words: ["CANADA", "CANADIAN", "MONTREAL"] },
  { key: "AUT", label: "Austria", words: ["AUSTRIA", "AUSTRIAN", "SPIELBERG", "RED BULL RING"] },
  { key: "GBR", label: "Gran Bretagna", words: ["GRAN BRETAGNA", "GREAT BRITAIN", "BRITISH", "BRITANNICO", "SILVERSTONE", "REGNO UNITO"] },
  { key: "BEL", label: "Belgio", words: ["BELGIO", "BELGIUM", "BELGIAN", "SPA", "SPA FRANCORCHAMPS"] },
  { key: "HUN", label: "Ungheria", words: ["UNGHERIA", "HUNGARY", "HUNGARIAN", "HUNGARORING"] },
  { key: "NED", label: "Paesi Bassi", words: ["PAESI BASSI", "OLANDA", "NETHERLANDS", "DUTCH", "ZANDVOORT"] },
  { key: "ITA", label: "Italia", words: ["ITALIA", "ITALY", "ITALIAN", "MONZA"] },
  { key: "AZE", label: "Azerbaigian", words: ["AZERBAIGIAN", "AZERBAIJAN", "AZERBAIDJAN", "BAKU"] },
  { key: "SGP", label: "Singapore", words: ["SINGAPORE", "MARINA BAY"] },
  { key: "LVG", label: "Las Vegas", words: ["LAS VEGAS", "VEGAS"] },
  { key: "USA", label: "Stati Uniti", words: ["STATI UNITI", "UNITED STATES", "USA", "AUSTIN", "COTA", "AMERICAS"] },
  { key: "MEX", label: "Messico", words: ["MESSICO", "MEXICO", "MEXICO CITY", "CITTA DEL MESSICO"] },
  { key: "BRA", label: "Brasile", words: ["BRASILE", "BRAZIL", "BRASIL", "SAN PAOLO", "SAO PAULO", "SAO PAOLO", "INTERLAGOS"] },
  { key: "QAT", label: "Qatar", words: ["QATAR", "LOSAIL", "DOHA"] },
  { key: "ABU", label: "Abu Dhabi", words: ["ABU DHABI", "YAS MARINA"] },
  { key: "POR", label: "Portogallo", words: ["PORTOGALLO", "PORTUGAL", "PORTIMAO"] },
  { key: "FRA", label: "Francia", words: ["FRANCIA", "FRANCE", "FRENCH", "PAUL RICARD", "LE CASTELLET"] },
  { key: "LEM", label: "Le Mans", words: ["LE MANS", "SARTHE"] },
];

const norm = (t: string) => " " + t.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim() + " ";

// Tutti i GP nominati nel testo
export function gpKeys(text: string | null | undefined): string[] {
  if (!text) return [];
  const t = norm(text);
  return GPS.filter((g) => g.words.some((w) => t.includes(` ${w} `))).map((g) => g.key);
}
export const gpLabel = (key: string) => GPS.find((g) => g.key === key)?.label ?? key;

// Dal titolo del PNG ("GRAND PRIX D'AUSTRALIA - GARA") il GP, se si riconosce con certezza (uno solo)
export function gpOfTitle(title: string | null | undefined): string | null {
  const k = gpKeys(title);
  return k.length === 1 ? k[0] : null;
}

export type GpCheck =
  | { ok: true }
  | { ok: false; reason: "other_event"; png: string; event: string }
  | { ok: false; reason: "mixed"; pngs: string[] };

// I PNG sono della gara scelta? Se il GP non si legge (o la gara non ha un paese riconoscibile) non si blocca.
export function checkGp(pngGps: (string | null)[], eventText: string): GpCheck {
  const found = [...new Set(pngGps.filter((x): x is string => !!x))];
  if (found.length > 1) return { ok: false, reason: "mixed", pngs: found };
  if (!found.length) return { ok: true };
  const ev = gpKeys(eventText);
  if (!ev.length || ev.includes(found[0])) return { ok: true };
  return { ok: false, reason: "other_event", png: found[0], event: ev[0] };
}

// La gara (tra quelle della categoria) che corrisponde al GP del PNG, se ce n'è una sola
export function eventForGp<T>(gp: string, events: T[], textOf: (e: T) => string): T | null {
  const m = events.filter((e) => gpKeys(textOf(e)).includes(gp));
  return m.length === 1 ? m[0] : null;
}
