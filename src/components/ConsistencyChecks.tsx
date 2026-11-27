import { useCallback, useEffect, useState } from "react";
import type { Row } from "./CrudPage";
import { supabase } from "../lib/supabase";

// Controlli automatici sui dati (funzione dsp.data_consistency_checks, migrazione 0025)
const LABELS: Record<string, { title: string; hint: string }> = {
  png_points: { title: "Punti diversi dal PNG caricato", hint: "I punti calcolati dal regolamento non coincidono con quelli stampati nel PNG (solo risultati non corretti da un giudice)." },
  licence_drift: { title: "Punti patente non allineati", hint: "Il valore in anagrafica è diverso da quello ricalcolato dai movimenti." },
  hof_to_verify: { title: "Titoli albo d'oro da verificare", hint: "Titoli ancora segnati \"da verificare\"." },
  hof_orphan_driver: { title: "Titoli collegati a un pilota non più in anagrafica", hint: "Il pilota collegato al titolo non esiste più." },
};

export default function ConsistencyChecks() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  const [at, setAt] = useState<Date | null>(null);
  const run = useCallback(async () => {
    setErr(""); setRows(null);
    const { data, error } = await supabase.rpc("data_consistency_checks");
    if (error) { setErr(error.message); setRows([]); return; }
    setRows((data ?? []) as Row[]); setAt(new Date());
  }, []);
  useEffect(() => { void run(); }, [run]);

  const keys = Object.keys(LABELS);
  const extra = Array.from(new Set((rows ?? []).map((r) => r.check_key as string))).filter((k) => !keys.includes(k));
  return (
    <div>
      <h2>Controlli di coerenza dati</h2>
      <p className="small-note">L'app ricalcola da sola somme e totali e segnala le discrepanze. Le segnalazioni sono solo un avviso: non cambiano nessun dato.</p>
      <div className="row" style={{ alignItems: "center", marginBottom: 12 }}>
        <button className="btn small" onClick={() => void run()}>Ricontrolla</button>
        {at && <span className="muted small">Ultimo controllo {at.toLocaleTimeString("it-IT")}</span>}
      </div>
      {err && <div className="notice err">{err}</div>}
      {rows === null && <p className="muted">Controllo in corso…</p>}
      {rows && !err && rows.length === 0 && <div className="notice ok" style={{ background: "#e6f6ec", color: "#1f6b3a", border: "1px solid #1f9d55", padding: 12, borderRadius: 10 }}>✓ Nessuna discrepanza: tutti i controlli sono a posto.</div>}
      {[...keys, ...extra].map((k) => {
        const list = (rows ?? []).filter((r) => r.check_key === k);
        if (!list.length) return null;
        const l = LABELS[k] ?? { title: k, hint: "" };
        return (
          <section key={k} className="card" style={{ marginBottom: 14 }}>
            <h3 style={{ marginTop: 0 }}><span style={{ color: "#d69e2e" }}>⚠</span> {l.title} <span className="badge">{list.length}</span></h3>
            {l.hint && <p className="small-note">{l.hint}</p>}
            <ul style={{ margin: 0, paddingLeft: 20 }}>{list.map((r, i) => <li key={i}>{r.detail as string}</li>)}</ul>
          </section>
        );
      })}
    </div>
  );
}
