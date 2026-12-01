import { useState } from "react";

// Anteprima di un'immagine esportata: si vede intera (adattata alla larghezza); un tocco la mostra
// a grandezza reale, da scorrere in tutte le direzioni (utile sul telefono); un altro tocco la riadatta.
export default function ZoomImage({ src, alt }: { src: string; alt: string }) {
  const [zoom, setZoom] = useState(false);
  return (
    <>
      <p className="small-note" style={{ margin: "0 0 6px" }}>{zoom ? "Tocca l'immagine per vederla intera." : "Tocca l'immagine per ingrandirla."}</p>
      <div className={`preview-scroll${zoom ? " zoom" : ""}`}>
        <img className={`discord-preview${zoom ? " zoom" : ""}`} src={src} alt={alt} onClick={() => setZoom(!zoom)} />
      </div>
    </>
  );
}
