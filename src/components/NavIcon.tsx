// Icone del menu laterale (tratto sottile, stesso stile per tutte le voci)
const P: Record<string, string> = {
  dashboard: "M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  standings: "M5 20V10M12 20V4M19 20v-7",
  statistics: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
  hall_of_fame: "M8 4h8v6a4 4 0 01-8 0zM5 5h3M16 5h3M12 14v4M8 20h8",
  championships: "M5 21V4M5 4h11l-2 4 2 4H5",
  categories: "M5 21V4M5 4h11l-2 4 2 4H5",
  endurance: "M5 21V4M5 4h11l-2 4 2 4H5",
  drivers: "M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-3 3-5 6-5s6 2 6 5M17 11a3 3 0 000-6M21 20c0-2.5-1.8-4.2-4-4.8",
  teams: "M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-3 3-5 6-5s6 2 6 5M17 11a3 3 0 000-6M21 20c0-2.5-1.8-4.2-4-4.8",
  results: "M12 4v11M7 10l5 5 5-5M5 20h14",
  exports: "M12 4v11M7 10l5 5 5-5M5 20h14",
  race_control: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  appeals: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  penalties: "M14 5l5 5M9 10l5 5M4 20l6-6M12 3l3 3-5 5-3-3z",
  licenses: "M4 6h16v12H4zM8 11h4M8 14h8",
  regulations: "M5 4h12a2 2 0 012 2v14H7a2 2 0 01-2-2zM9 8h6",
  registry: "M5 4h12a2 2 0 012 2v14H7a2 2 0 01-2-2zM9 8h6",
  announcements: "M4 10v4l12 5V5zM4 12H2M18 8a4 4 0 010 8",
  twitch: "M3 6h18v12H3zM8 21h8",
  unavailability: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 13l6 5M15 13l-6 5",
  stint: "M12 8v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z",
  audit: "M6 4h12v16H6zM9 9h6M9 13h6M9 17h4",
  users: "M14 10a4 4 0 11-3.3-3.9L20 15v3h-3v-2h-2v-2h-2",
  health: "M3 12h4l3-7 4 14 3-7h4",
  // gruppi del menu
  g_season: "M8 4h8v6a4 4 0 01-8 0zM5 5h3M16 5h3M12 14v4M8 20h8",
  g_setup: "M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-3 3-5 6-5s6 2 6 5M17 11a3 3 0 000-6M21 20c0-2.5-1.8-4.2-4-4.8",
  g_rc: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4",
  g_comms: "M4 10v4l12 5V5zM4 12H2M18 8a4 4 0 010 8",
  g_admin: "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z",
  g_lmu: "M12 8v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z",
  g_licence: "M4 6h16v12H4zM8 11h4M8 14h8",
  settings: "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z",
  profile: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.6-6 8-6s8 2 8 6",
  appearance: "M12 3a9 9 0 100 18c1 0 1.5-.7 1.5-1.5 0-.4-.2-.8-.4-1.1-.3-.3-.4-.6-.4-1 0-.8.7-1.5 1.5-1.5H16a5 5 0 005-5c0-4.4-4-8-9-8zM7.5 11.5h.01M10 7.5h.01M14.5 7.5h.01",
  update: "M21 12a9 9 0 11-3-6.7L21 8M21 3v5h-5",
  bell: "M6 8a6 6 0 1112 0c0 7 3 8 3 8H3s3-1 3-8M10.3 20a1.9 1.9 0 003.4 0",
};
export default function NavIcon({ k }: { k: string }) {
  return (
    <svg className="nav-ico" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[k] ?? P.dashboard} /></svg>
  );
}
