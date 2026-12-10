import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { registerPush, wantsPush } from "./push";
import { isOAuthSession } from "./oauth";

export type Profile = {
  id: string;
  email: string;
  display_name: string;
  role: "admin" | "guest" | "driver";
  driver_id?: string | null;
  active: boolean;
  must_change_password: boolean;
  language?: "it" | "en";
  first_name?: string | null;
  last_name?: string | null;
  avatar?: string | null;
  version: number;
};

type Ctx = {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  error: string | null;
  can: (module: string, action: string) => boolean;
  // Giudici per categoria (23/11/2026): un account può essere limitato a una o più
  // categorie (tabella dsp.judge_categories). Nessuna riga = nessuna restrizione
  // (comportamento di sempre). Solo per l'interfaccia (mostra/nasconde): la
  // sicurezza vera è nel database (RLS + dsp.category_allowed), controllata di
  // nuovo lì indipendentemente da cosa mostra questa funzione.
  judgeCategoryIds: Set<string>;
  categoryAllowed: (categoryId: string | null | undefined) => boolean;
  reload: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthCtx = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [perms, setPerms] = useState<Set<string>>(new Set());
  const [judgeCategoryIds, setJudgeCategoryIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (!s) {
        setProfile(null);
        setPerms(new Set());
        setJudgeCategoryIds(new Set());
        setLoading(false);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const load = useCallback(async (uid: string) => {
    setError(null);
    const { data: p, error: pe } = await supabase.from("profiles").select("*").eq("id", uid).maybeSingle();
    if (pe) setError(pe.message);
    setProfile((p as Profile) ?? null);
    const { data: pr } = await supabase.from("permissions").select("module,action").eq("user_id", uid);
    setPerms(new Set((pr ?? []).map((x: { module: string; action: string }) => `${x.module}:${x.action}`)));
    const { data: jc } = await supabase.from("judge_categories").select("category_id").eq("user_id", uid);
    setJudgeCategoryIds(new Set((jc ?? []).map((x: { category_id: string }) => x.category_id)));
    setLoading(false);
  }, []);

  // Lo staff (amministratori e collaboratori) entra solo con email e password: Discord/Google sono per i piloti.
  useEffect(() => {
    if (session && profile?.active && profile.role !== "driver" && isOAuthSession(session.access_token)) {
      try { sessionStorage.setItem("dsp.login.notice", "Lo staff entra con email e password. Discord e Google sono solo per i piloti."); } catch { /* ignora */ }
      void supabase.auth.signOut();
    }
  }, [session, profile]);

  // Android: il telefono di un amministratore si registra per le notifiche push delle richieste da accettare
  useEffect(() => {
    if (session && wantsPush(profile) && !isOAuthSession(session.access_token)) void registerPush(session.user.id);
  }, [session, profile]);

  const uid = session?.user.id;
  useEffect(() => {
    if (uid) {
      setLoading(true);
      void load(uid);
    }
  }, [uid, load]);

  const value = useMemo<Ctx>(
    () => ({
      session,
      profile,
      loading,
      error,
      // L'interfaccia usa questo solo per mostrare/nascondere: la sicurezza vera è nel database (RLS).
      can: (m, a) => !!profile?.active && (profile.role === "admin" || perms.has(`${m}:${a}`)),
      judgeCategoryIds,
      // Nessuna riga in judge_categories = nessuna restrizione (comportamento di sempre).
      // Gli amministratori non sono mai limitati. categoryId nullo/assente = sempre permesso
      // (pagine non legate a una categoria specifica).
      categoryAllowed: (categoryId) =>
        !categoryId || profile?.role === "admin" || judgeCategoryIds.size === 0 || judgeCategoryIds.has(categoryId),
      reload: async () => { if (uid) await load(uid); },
      signOut: async () => { await supabase.auth.signOut(); },
    }),
    [session, profile, perms, judgeCategoryIds, loading, error, uid, load]
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
