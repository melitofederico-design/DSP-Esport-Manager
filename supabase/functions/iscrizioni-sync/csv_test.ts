import { assertEquals } from "jsr:@std/assert@1";
import { parseCsv, toRows } from "./csv.ts";

Deno.test("legge il CSV del modulo e mappa le colonne", () => {
  const csv = '"Informazioni cronologiche","Tipo di registrazione","Nome","Cognome","Email","Numero di Telefono","ID Ea","ID Discord","Hai delle indisponibilità?","Che ruolo vorresti ricoprire?","Tempo Giro 1"\r\n' +
    '"19/12/2026 0.09.11","Staff","Anna","Rossi","a@b.it","333","EA1","anna_r","Lunedì, Mercoledì","Commento (regia), Addetto inviti","1:20,000"\r\n';
  const rows = toRows(parseCsv(csv));
  assertEquals(rows.length, 1);
  assertEquals(rows[0].submitted, "19/12/2026 0.09.11");
  assertEquals(rows[0].type, "Staff");
  assertEquals(rows[0].ea, "EA1");
  assertEquals(rows[0].roles, "Commento (regia), Addetto inviti");
  assertEquals(rows[0].unavailability, "Lunedì, Mercoledì");
  assertEquals(rows[0].raw, { "Tempo Giro 1": "1:20,000" });
});

Deno.test("virgole, virgolette e a capo dentro un campo", () => {
  assertEquals(parseCsv('a,"b, c","d ""e""\nf"\n'), [["a", "b, c", 'd "e"\nf']]);
});
