// Letture con la rete ballerina (telefono): se la connessione cade, si riprova da soli due volte.
// Solo le letture (GET/HEAD): un salvataggio non si ripete mai da solo, per non farlo due volte.
export function retryFetch(base: typeof fetch = (...a) => fetch(...a), waits = [400, 1200]): typeof fetch {
  return async (input, init) => {
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const tries = method === "GET" || method === "HEAD" ? waits.length : 0;
    for (let i = 0; ; i++) {
      try { return await base(input, init); } catch (e) {
        if (i >= tries || init?.signal?.aborted) throw e;
        await new Promise((r) => setTimeout(r, waits[i]));
      }
    }
  };
}
