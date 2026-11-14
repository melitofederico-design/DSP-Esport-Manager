import { textOn } from "../lib/color";

// Nome del pilota sul colore della sua vettura (come nelle grafiche DSP), con il numero di gara a destra.
export default function DriverTag({ name, color, number, empty }: {
  name: string;
  color?: string | null;
  number?: number | string | null;
  empty?: boolean;   // sedile vacante
}) {
  const fg = textOn(color);
  const style = color && fg ? { background: color, color: fg } : undefined;
  return (
    <span className={`driver-tag${empty ? " empty" : ""}`} style={style}>
      <span>{name}</span>
      {number !== null && number !== undefined && number !== "" && <span className="num">{number}</span>}
    </span>
  );
}
