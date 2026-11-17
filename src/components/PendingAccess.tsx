import { useEffect, useState } from "react";
import type { Row } from "./CrudPage";
import { supabase } from "../lib/supabase";

// Account senza accesso: se è un pilota in attesa, lo dice chiaramente.
export default function PendingAccess({ onSignOut }: { onSignOut: () => void }) {
  const [req, setReq] = useState<Row | null | undefined>(undefined);
  useEffect(() => {
    supabase.from("driver_requests").select("*").order("created_at", { ascending: false }).limit(1)
      .then(({ data }) => setReq(((data ?? []) as Row[])[0] ?? null));
  }, []);
  return (
    <div className="login-wrap">
      <div className="card login">
        {req?.status === "pending" ? (
          <>
            <h1>Richiesta in attesa</h1>
            <p>La tua richiesta come pilota (<strong>{req.requested_nickname}</strong>) è arrivata allo staff DSP.</p>
            <p className="muted">Potrai entrare appena sarà approvata. Riprova più tardi.</p>
          </>
        ) : req?.status === "rejected" ? (
          <>
            <h1>Richiesta non approvata</h1>
            <p className="muted">Lo staff DSP non ha approvato la richiesta{req.decision_note ? `: ${req.decision_note}` : "."} Per chiarimenti contatta lo staff su Discord.</p>
          </>
        ) : (
          <>
            <h1>Accesso non attivo</h1>
            <p className="muted">Il tuo account non è ancora abilitato. Contatta un amministratore DSP.</p>
          </>
        )}
        <button className="btn" onClick={onSignOut}>Esci</button>
      </div>
    </div>
  );
}
