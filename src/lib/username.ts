// Account senza email (richiesta DSP 30/11/2026, per i giudici di gara): l'accesso di Supabase vuole
// un'email, quindi a un "nome utente" si associa un indirizzo che non può esistere. Il dominio
// ".invalid" è riservato apposta (RFC 2606): nessuna email partirà mai verso qualcuno.
// La stessa regola è nella funzione server admin-users (USERNAME_DOMAIN): tenerle uguali.
export const USERNAME_DOMAIN = "utenti.dsp-esport.invalid";

// nome utente: lettere, numeri, punto, trattino e trattino basso, da 3 a 30 caratteri
export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/;

export const isUsernameEmail = (email?: string | null) => !!email && email.toLowerCase().endsWith("@" + USERNAME_DOMAIN);

// Quello che si scrive nel campo di accesso -> l'email da usare con Supabase
export function loginEmail(input: string): string {
  const v = input.trim().toLowerCase();
  return v.includes("@") ? v : `${v}@${USERNAME_DOMAIN}`;
}

// Come mostrare l'account: il nome utente per gli account senza email, altrimenti l'email
export function accountLabel(email?: string | null): string {
  if (!email) return "";
  return isUsernameEmail(email) ? email.slice(0, email.length - USERNAME_DOMAIN.length - 1) : email;
}

// Controllo del campo "Email o nome utente" quando si crea un account
export function checkAccountInput(input: string): { ok: true; email: string; username: boolean } | { ok: false; error: string } {
  const v = input.trim().toLowerCase();
  if (v.includes("@")) return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? { ok: true, email: v, username: false } : { ok: false, error: "Email non valida." };
  if (!USERNAME_RE.test(v)) return { ok: false, error: "Nome utente: da 3 a 30 caratteri tra lettere minuscole, numeri, punto, trattino e trattino basso." };
  return { ok: true, email: `${v}@${USERNAME_DOMAIN}`, username: true };
}
