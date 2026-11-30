import { describe, expect, it } from "vitest";
import { accountLabel, checkAccountInput, isUsernameEmail, loginEmail, USERNAME_DOMAIN } from "./username";

describe("account con nome utente (senza email)", () => {
  it("al login un nome utente diventa l'indirizzo interno, un'email resta email", () => {
    expect(loginEmail(" Giudice.Rossi ")).toBe(`giudice.rossi@${USERNAME_DOMAIN}`);
    expect(loginEmail("Mario@Example.com")).toBe("mario@example.com");
  });
  it("si mostra il nome utente, non l'indirizzo interno", () => {
    expect(accountLabel(`giudice.rossi@${USERNAME_DOMAIN}`)).toBe("giudice.rossi");
    expect(accountLabel("mario@example.com")).toBe("mario@example.com");
    expect(accountLabel(null)).toBe("");
    expect(isUsernameEmail(`x@${USERNAME_DOMAIN}`)).toBe(true);
  });
  it("il dominio interno è riservato (.invalid): nessuna email può arrivare a qualcuno", () => {
    expect(USERNAME_DOMAIN.endsWith(".invalid")).toBe(true);
  });
  it("controllo del campo quando si crea un account", () => {
    expect(checkAccountInput("giudice_f1")).toEqual({ ok: true, email: `giudice_f1@${USERNAME_DOMAIN}`, username: true });
    expect(checkAccountInput("mario@example.com")).toEqual({ ok: true, email: "mario@example.com", username: false });
    expect(checkAccountInput("ab").ok).toBe(false);
    expect(checkAccountInput("giudice rossi").ok).toBe(false);
    expect(checkAccountInput(".giudice").ok).toBe(false);
    expect(checkAccountInput("mario@").ok).toBe(false);
  });
});
