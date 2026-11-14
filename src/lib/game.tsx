import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import { supabase } from "./supabase";
import { useAuth } from "./auth";

export type Game = { id: string; code: string; name: string; active: boolean; sort_order: number; version: number };
type Ctx = { games: Game[]; game: Game | null; setGameId: (id: string) => void; reloadGames: () => Promise<void> };

const GameCtx = createContext<Ctx>({ games: [], game: null, setGameId: () => {}, reloadGames: async () => {} });
export const useGame = () => useContext(GameCtx);

const KEY = "dsp.game";
function remembered(): string | null {
  try { return window.localStorage.getItem(KEY); } catch { return null; }
}

// Gioco su cui si sta lavorando (F1, Le Mans Ultimate...). Ogni pagina mostra solo i dati di quel gioco.
export function GameProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [games, setGames] = useState<Game[]>([]);
  const [gameId, setId] = useState<string | null>(remembered());

  const reloadGames = useCallback(async () => {
    const { data } = await supabase.from("games").select("*").order("sort_order");
    setGames((data ?? []) as Game[]);
  }, []);
  const active = !!profile?.active;
  useEffect(() => { if (active) void reloadGames(); }, [active, reloadGames]);

  const value = useMemo<Ctx>(() => {
    const game = games.find((g) => g.id === gameId) ?? games.find((g) => g.active) ?? games[0] ?? null;
    return {
      games, game, reloadGames,
      setGameId: (id) => { setId(id); try { window.localStorage.setItem(KEY, id); } catch { /* solo comodità */ } },
    };
  }, [games, gameId, reloadGames]);

  return <GameCtx.Provider value={value}>{children}</GameCtx.Provider>;
}
