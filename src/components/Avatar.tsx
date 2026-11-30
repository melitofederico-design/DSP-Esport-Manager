// Avatar del profilo: foto caricata ("data:image/..."), icona su colore ("preset:icona:#colore"),
// iniziali su colore ("initials:#colore"), oppure nessuno (iniziali sul colore predefinito).
export const AVATAR_ICONS: Record<string, string> = {
  helmet: "M4 16a8 8 0 0116 0v2H4zM12 8v4M4 16h9M15 13h5",
  flag: "M5 21V4M5 4h3v3H5M11 4h3v3h-3M8 7h3v3H8M14 7h3v3h-3M5 10h3v3H5M11 10h3v3h-3M5 4h12v9H5",
  wheel: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 10a2 2 0 100 4 2 2 0 000-4zM3.6 10.5l6.5 1M13.9 11.5l6.5-1M12 14v7",
  trophy: "M8 4h8v6a4 4 0 01-8 0zM5 5h3M16 5h3M5 5a3 3 0 003 4M19 5a3 3 0 01-3 4M12 14v4M8 20h8",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
  flame: "M12 3c1 3 6 5 6 11a6 6 0 01-12 0c0-3 1.5-4.5 2.5-6 .5 2 1.5 3 2.5 3.5C11 9 11 6 12 3z",
  pad: "M7 9h10a4 4 0 014 4v1a3 3 0 01-5.3 1.9L14.5 14h-5l-1.2 1.9A3 3 0 013 14v-1a4 4 0 014-4zM8 11v4M6 13h4M16 12h.01M18 14h.01",
};
export const AVATAR_COLORS = ["#ff6a3d", "#3b82f6", "#22c55e", "#e11d48", "#a855f7", "#f59e0b", "#14b8a6", "#64748b"];

export function initialsOf(name: string) {
  return (name || "?").replace(/@.*/, "").replace(/^dsp[\s_]+/i, "").split(/[\s_.-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
}

export default function Avatar({ avatar, name, size = 38 }: { avatar?: string | null; name: string; size?: number }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.37) };
  if (avatar?.startsWith("data:image/")) return <img className="avatar" src={avatar} alt="" style={style} />;
  const m = avatar?.match(/^preset:([a-z_]+):(#[0-9a-fA-F]{6})$/);
  if (m && AVATAR_ICONS[m[1]]) {
    return (
      <span className="avatar" aria-hidden="true" style={{ ...style, background: m[2], color: "#fff" }}>
        <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={AVATAR_ICONS[m[1]]} /></svg>
      </span>
    );
  }
  const ini = avatar?.match(/^initials:(#[0-9a-fA-F]{6})$/);
  if (ini) return <span className="avatar" aria-hidden="true" style={{ ...style, background: ini[1], color: "#fff" }}>{initialsOf(name)}</span>;
  return <span className="avatar" aria-hidden="true" style={style}>{initialsOf(name)}</span>;
}
