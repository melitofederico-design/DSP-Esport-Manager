import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

export type Profile = {
  id: string;
  email: string;
  display_name: string;
  role: "admin" | "guest" | "driver";
  driver_id?: string | null;
  active: boolean;
  must_change_password: boolean;
  language?: "it" | "en";
  version: number;
};

type Ctx = {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  error: string | null;
  can: (module: string, action: string) => boolean;
  reload: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthCtx = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [perms, setPerms] = useState<Set<string>>(new Set());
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
    setLoading(false);
  }, []);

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
      reload: async () => { if (uid) await load(uid); },
      signOut: async () => { await supabase.auth.signOut(); },
    }),
    [session, profile, perms, loading, error, uid, load]
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
