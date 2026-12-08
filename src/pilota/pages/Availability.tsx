import { useState } from "react";
import { itDate } from "../../lib/options";
import Modal, { ConfirmModal } from "../../components/Modal";
import { call, fmtDateTime, useCall, type J } from "../api";
import { type Ctx, Msg } from "../shared";
import AbsenceQueue, { useQueue } from "../../components/AbsenceQueue";

// ------------------------------------------------------------------ Indisponibilità
export function Availability(ctx: Ctx) {
  const av = useCall<J>("pilota_availability", {});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const mineIds = new Set((av.data?.mine ?? []).map((m: J) => m.event_id));
  const [declaring, setDeclaring] = useState<J | null>(null);
  const [canceling, setCanceling] = useState<string | null>(null);
  const [queueOf, setQueueOf] = useState<J | null>(null);
  const q = useQueue(queueOf?.id ?? null);
  async function declare(id: string) {
    try { await call("pilota_set_availability", { p_event: id, p_notes: notes[id] ?? null }); setMsg({ ok: true, text: "Indisponibilità registrata." }); setDeclaring(null); av.reload(); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }
  async function cancel(id: string) {
    setCanceling(null);
    try { await call("pilota_cancel_availability", { p_id: id }); setMsg({ ok: true, text: "Indisponibilità annullata." }); av.reload(); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }
  return (
    <>
      <div className="page-head"><h2>Indisponibilità</h2></div>
      <p className="small-note">Regolamento 5.1: va segnalata entro le 20:00 del giorno di gara. Data e ora della segnalazione restano registrate.
        Chi segna prima l'assenza viene sostituito per primo: con "Fila" vedi assenti e sostituti di ogni gara (la stessa lista del canale Discord).</p>
      <Msg m={msg} />
      <section className="crud">
        <div className="row between"><h3>Prossime gare <span className="muted count">{(av.data?.events ?? []).length}</span></h3></div>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Data</th><th>Gara</th><th>Entro</th><th></th></tr></thead>
            <tbody>
              {(av.data?.events ?? []).map((e: J) => (
                <tr key={e.id}>
                  <td>{itDate(e.starts_on)}{e.start_time ? ` · ${String(e.start_time).slice(0, 5)}` : ""}</td>
                  <td><strong>{e.category_code} · R{e.round} {e.title}</strong></td>
                  <td>{fmtDateTime(e.deadline)}</td>
                  <td className="actions"><button className="btn small" onClick={() => setQueueOf(e)}>Fila</button>{mineIds.has(e.id) ? <span className="badge on">Segnalata</span> : <button className="btn small primary" onClick={() => { setMsg(null); setDeclaring(e); }}>Non ci sarò</button>}</td>
                </tr>
              ))}
              {!(av.data?.events ?? []).length && <tr><td colSpan={4} className="muted">Nessuna gara in programma.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <section className="crud">
        <div className="row between"><h3>Le mie indisponibilità <span className="muted count">{(av.data?.mine ?? []).length}</span></h3></div>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Gara</th><th>Segnalata il</th><th>Esito</th><th>Note</th><th></th></tr></thead>
            <tbody>
              {(av.data?.mine ?? []).map((m: J) => (
                <tr key={m.id}>
                  <td>{m.category_code} · R{m.round} {m.title} ({itDate(m.starts_on)})</td>
                  <td>{fmtDateTime(m.declared_at)}</td>
                  <td>{m.in_time ? <span className="badge on">Giustificata</span> : <span className="badge off" title="Segnalata dopo le 20:00 del giorno di gara">Ingiustificata</span>}</td>
                  <td className="clip">{m.notes ?? ""}</td>
                  <td className="actions">{m.can_cancel && <button className="btn small" onClick={() => setCanceling(m.id)}>Annulla</button>}</td>
                </tr>
              ))}
              {!(av.data?.mine ?? []).length && <tr><td colSpan={5} className="muted">Nessuna indisponibilità registrata.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      {declaring && (
        <Modal kicker="Indisponibilità" title={`${declaring.category_code} · R${declaring.round} ${declaring.title}`} onClose={() => setDeclaring(null)}
          footer={<><button className="btn" onClick={() => setDeclaring(null)}>Annulla</button><button className="btn primary" onClick={() => void declare(declaring.id)}>Non ci sarò</button></>}>
          <p className="muted" style={{ marginTop: 0 }}>{itDate(declaring.starts_on)}{declaring.start_time ? ` · ore ${String(declaring.start_time).slice(0, 5)}` : ""} · da segnalare entro {fmtDateTime(declaring.deadline)}.</p>
          <label>Motivo (facoltativo)<input value={notes[declaring.id] ?? ""} onChange={(x) => setNotes({ ...notes, [declaring.id]: x.target.value })} /></label>
          {msg && !msg.ok && <p className="alert">{msg.text}</p>}
        </Modal>
      )}
      {queueOf && (
        <Modal kicker="Assenti e sostituti" title={`${queueOf.category_code} · R${queueOf.round} ${queueOf.title}`} onClose={() => setQueueOf(null)}
          footer={<button className="btn" onClick={() => setQueueOf(null)}>Chiudi</button>}>
          <AbsenceQueue rows={q.rows} error={q.error} myDriverId={ctx.me?.driver?.id ?? null} />
          <p className="small-note">Per offrirti come sostituto o wild card usa il pulsante "Posso sostituire" nel canale Discord delle indisponibilità.</p>
        </Modal>
      )}
      {canceling && <ConfirmModal title="Annullare l'indisponibilità?" text="Risulterai disponibile per la gara." confirmLabel="Annulla indisponibilità" danger={false}
        onConfirm={() => void cancel(canceling)} onClose={() => setCanceling(null)} />}
    </>
  );
}
