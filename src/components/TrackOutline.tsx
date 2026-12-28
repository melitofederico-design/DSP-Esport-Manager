import { closeTrack, findTrack, fitTrack, GENERIC_TRACK } from "../lib/trackOutlines";

// Sagoma stilizzata del circuito, da mettere nei riquadri delle gare: riempie sempre lo spazio che ha.
// Cerca una corrispondenza nel nome/circuito passato; se non trova nulla mostra una pista generica
// (mai un errore, mai vuoto). Puramente decorativo: non in scala, non ufficiale.
export default function TrackOutline({ names, size = 44, title, className }: { names: (string | null | undefined)[]; size?: number; title?: string; className?: string }) {
  const track = findTrack(...names) ?? GENERIC_TRACK;
  const fit = fitTrack(track.d);
  // spessore in pixel, uguale per tutti i circuiti; il margine evita che la linea venga tagliata
  const line = Math.max(2, Math.min(4, size / 26));
  return (
    <svg width={size} height={size * 0.6} viewBox={fit.viewBox} style={{ padding: line / 2 + 1, boxSizing: "border-box" }} role="img" aria-label={title ?? track.label} className={className ? `track-outline ${className}` : "track-outline"}>
      <title>{title ?? track.label}</title>
      <path d={closeTrack(track.d)} transform={fit.turned ? "rotate(90)" : undefined} fill="none" stroke="currentColor" strokeWidth={line} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
