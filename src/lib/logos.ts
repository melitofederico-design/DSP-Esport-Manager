import f1 from "../assets/categories/f1.png";
import f2 from "../assets/categories/f2.png";
import f3 from "../assets/categories/f3.png";
import f4 from "../assets/categories/f4.png";
import f5 from "../assets/categories/f5.png";
import f6 from "../assets/categories/f6.png";

// Loghi di categoria inclusi nell'app: stile "gomma da corsa" disegnato da Claude
// su richiesta di DSP il 17/11/2026 (fascia colorata come le mescole Pirelli F1 2018).
export const CATEGORY_LOGOS: Record<string, string> = { f1, f2, f3, f4, f5, f6 };
export const LOGO_OPTIONS = [
  { value: "f1", label: "Logo Formula 1" },
  { value: "f2", label: "Logo Formula 2" },
  { value: "f3", label: "Logo Formula 3" },
  { value: "f4", label: "Logo Formula 4" },
  { value: "f5", label: "Logo Formula 5" },
  { value: "f6", label: "Logo Formula 6" },
];
