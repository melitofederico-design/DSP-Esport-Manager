import type { ReactNode } from "react";
import DriverTag from "./DriverTag";
import type { SheetCell, SheetRow, StandingsSheet } from "../lib/standingsImage";

// Tabella gara per gara con i colori della legenda DSP (podio, vincitore Sprint, pole, giro veloce, warning, DNF/DNP/DSQ).
const DOTS = "radial-gradient(#111 1.1px, transparent 1.3px)";

function cellStyle(c: SheetCell) {
  return {
    background: c.bg, color: c.fg === "#2b2b2b" && !c.bg ? "var(--soft)" : c.fg, fontWeight: 600, textAlign: "center" as const, minWidth: 46, padding: "6px 4px",
    textDecoration: c.underline ? "underline" : undefined, textUnderlineOffset: 3,
    ...(c.dotted ? { backgroundImage: DOTS, backgroundSize: "5px 5px" } : {}),
    borderLeft: "1px solid var(--line)",
  };
}
const Cell = ({ c }: { c: SheetCell }) => <td style={cellStyle(c)}>{c.text}</td>;

export function StandingsLegend({ sheet }: { sheet: StandingsSheet }) {
  const items: { c: SheetCell; label: string }[] = [
    { c: { text: "25", bg: "#c9d13e", fg: "#1a1a1a" }, label: "1° posto" },
    { c: { text: "18", bg: "#b4b4b4", fg: "#1a1a1a" }, label: "2° posto" },
    { c: { text: "15", bg: "#9a4a12", fg: "#ffffff" }, label: "3° posto" },
    { c: { text: "8", bg: "#f4a3a3", fg: "#1a1a1a" }, label: "Vincitore Sprint" },
    { c: { text: "1", underline: true }, label: "Pole position" },
    { c: { text: "1", bg: "#f5d90a", fg: "#111", dotted: true }, label: "Warning" },
    { c: { text: "1", fg: "#e01cb0" }, label: "Giro veloce" },
    { c: { text: "DNF", fg: "#2b2b2b" }, label: "Non ha finito" },
    { c: { text: "DSQ", bg: "#e8202a", fg: "#ffffff" }, label: "Squalificato" },
    { c: { text: "DNP", fg: "#ee6a1b" }, label: "Non ha partecipato" },
  ];
  void sheet;
  return (
    <div className="card standings-legend">
      <strong>Legenda</strong>
      {items.map((i) => (
        <span key={i.label} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ ...cellStyle(i.c), border: "1px solid var(--line)", borderRadius: 4, padding: "2px 8px", minWidth: 40, display: "inline-block" }}>{i.c.text}</span>
          <span className="muted small">{i.label}</span>
        </span>
      ))}
    </div>
  );
}

export default function StandingsMatrix({ sheet, rows, isDriver, extra }: {
  sheet: StandingsSheet;
  rows: SheetRow[];
  isDriver: boolean;
  extra?: { head: string; title?: string; cell: (i: number) => ReactNode; after?: { head: string; cell: (i: number) => ReactNode }[] };
}) {
  return (
    <div className="card table-wrap sticky2 standings-matrix">
      <table>
        <thead>
          <tr>
            <th>Pos.</th><th>{isDriver ? "Pilota" : "Team"}</th>
            {sheet.cols.map((c) => (
              <th key={c.key} style={{ textAlign: "center", whiteSpace: "nowrap", color: c.kind === "sprint" ? "#e0242c" : undefined }}>
                {c.flag && <img src={c.flag} alt="" style={{ width: 28, height: 18, objectFit: "cover", display: "block", margin: "0 auto 2px", border: "1px solid #bbb" }} />}
                {c.label}
              </th>
            ))}
            {extra && <th title={extra.title}>{extra.head}</th>}
            {extra?.after?.map((a) => <th key={a.head}>{a.head}</th>)}
            <th className="col-total">Punti</th><th className="col-gap" title="Distacco in punti dal primo">Dist.</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.name}-${i}`}>
              <td><strong>{r.pos}</strong></td>
              <td><DriverTag name={r.name} color={r.color} number={isDriver ? r.number : undefined} /></td>
              {r.cells.map((c, k) => <Cell key={k} c={c} />)}
              {extra && <td className="muted">{extra.cell(i)}</td>}
              {extra?.after?.map((a) => <td key={a.head}>{a.cell(i)}</td>)}
              <td className="col-total"><strong>{r.total}</strong></td>
              <td className="col-gap muted">{r.gap === 0 ? "—" : r.gap}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
