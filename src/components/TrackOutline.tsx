import { findTrack, GENERIC_TRACK, TRACK_VIEWBOX } from "../lib/trackOutlines";

// Piccola sagoma stilizzata del circuito, da mettere nei riquadri delle gare.
// Cerca una corrispondenza nel nome/circuito passato; se non trova nulla mostra una pista generica
// (mai un errore, mai vuoto). Puramente decorativo: non in scala, non ufficiale.
export default function TrackOutline({ names, size = 44, title, className }: { names: (string | null | undefined)[]; size?: number; title?: string; className?: string }) {
  const track = findTrack(...names) ?? GENERIC_TRACK;
  return (
    <svg width={size} height={size * 0.6} viewBox={TRACK_VIEWBOX} role="img" aria-label={title ?? track.label} className={className ? `track-outline ${className}` : "track-outline"}>
      <title>{title ?? track.label}</title>
      <path d={track.d} fill="none" stroke="currentColor" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
    </svg>
  );
}
