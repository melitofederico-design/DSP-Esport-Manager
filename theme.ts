import { useEffect, useState } from "react";

export type Theme = "dark" | "light";
const KEY = "dsp.theme";

function initial(): Theme {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch { /* preferenza non disponibile: si usa il tema scuro */ }
  return "dark";
}

// Applicato subito, prima che compaia la schermata (niente lampo del tema sbagliato)
export function applyTheme(theme: Theme = initial()) {
  document.documentElement.setAttribute("data-theme", theme);
}

// Tema chiaro / scuro, ricordato su questo computer per la volta successiva.
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(initial);
  useEffect(() => {
    applyTheme(theme);
    try { window.localStorage.setItem(KEY, theme); } catch { /* solo comodità */ }
  }, [theme]);
  return [theme, () => setTheme((t) => (t === "dark" ? "light" : "dark"))];
}
