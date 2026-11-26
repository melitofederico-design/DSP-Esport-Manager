export const MODULES = [
  { key: "championships", label: "Campionati e stagioni" },
  { key: "categories", label: "Categorie" },
  { key: "drivers", label: "Piloti" },
  { key: "teams", label: "Team" },
  { key: "calendar", label: "Calendario ed eventi" },
  { key: "results", label: "Risultati di gara" },
  { key: "standings", label: "Classifiche" },
  { key: "race_control", label: "Race Control" },
  { key: "penalties", label: "Penalità" },
  { key: "appeals", label: "Reclami e ricorsi" },
  { key: "licenses", label: "Patenti a punti" },
  { key: "regulations", label: "Regolamenti" },
  { key: "announcements", label: "Comunicati" },
  { key: "exports", label: "Esportazioni" },
  { key: "endurance", label: "Le Mans Ultimate" },
  { key: "audit", label: "Registro operazioni" },
] as const;

export const ACTIONS = [
  { key: "view", label: "Vedi" },
  { key: "create", label: "Crea" },
  { key: "update", label: "Modifica" },
  { key: "delete", label: "Elimina" },
  { key: "approve", label: "Approva" },
] as const;

export type Perm = { module: string; action: string };
