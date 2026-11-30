import { describe, expect, it } from "vitest";
import { AI_TIMEOUT_TEXT, invokeErrorText, isTimeout } from "./aiWait";

describe("attesa dell'IA di Race Control", () => {
  it("riconosce il tempo scaduto di supabase.functions.invoke", () => {
    const abort = Object.assign(new Error("Failed to send a request to the Edge Function"), { name: "FunctionsFetchError", context: { name: "AbortError" } });
    expect(isTimeout(abort)).toBe(true);
    expect(isTimeout(new Error("Failed to send a request to the Edge Function"))).toBe(false);
    expect(isTimeout(null)).toBe(false);
  });
  it("mostra il messaggio della funzione invece di 'non-2xx status code'", async () => {
    const http = Object.assign(new Error("Edge Function returned a non-2xx status code"), {
      name: "FunctionsHttpError", context: { json: async () => ({ error: "Il servizio IA non è disponibile in questo momento" }) },
    });
    expect(await invokeErrorText(http, null, "x")).toBe("Il servizio IA non è disponibile in questo momento");
  });
  it("tempo scaduto, errore nei dati, o messaggio generico", async () => {
    expect(await invokeErrorText({ context: { name: "AbortError" } }, null, "x")).toBe(AI_TIMEOUT_TEXT);
    expect(await invokeErrorText(null, { error: "Messaggio vuoto" }, "x")).toBe("Messaggio vuoto");
    expect(await invokeErrorText({ message: "rete", context: { json: async () => { throw new Error(); } } }, null, "x")).toBe("rete");
    expect(await invokeErrorText(null, null, "Invio non riuscito.")).toBe("Invio non riuscito.");
  });
});
