import { useState } from "react";
import BopPanel from "../../components/BopPanel";
import { itDate } from "../../lib/options";
import { dayDate, EventStatus } from "../../components/EventBits";
import { EmptyState } from "../../components/ui";
import { openLink } from "../../lib/twitch";
import Modal from "../../components/Modal";
import { call, useCall, type J } from "../api";
import { type Ctx, Msg } from "../shared";

// ------------------------------------------------------------------ Le Mans Ultimate
// risposte: colore dei token + simbolo + testo (mai solo colore)
const LMU_ST = [{ v: "yes", l: "Ci sono", tone: "success", i: "✓" }, { v: "maybe", l: "Forse", tone: "warning", i: "?" }, { v: "no", l: "No", tone: "danger", i: "✕" }];
export function Lmu(_ctx: Ctx) {
  const ev = useCall<J[]>("pilota_lmu", {});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [area, setArea] = useState<"events" | "bop">("events");
  const [editing, setEditing] = useState<{ e: J; status: string; classes: string[]; slots: string[]; notes: string } | null>(null);
  async function save(e: J, patch: J) {
    const cur = { status: e.mine?.status ?? "yes", classes: e.mine?.classes ?? [], slots: e.mine?.slots ?? [], notes: e.mine?.notes ?? null, ...patch };
    try {
      await call("pilota_set_lmu_classes", { p_event: e.id, p_status: cur.status, p_classes: cur.classes, p_slots: cur.slots, p_notes: cur.notes });
      setMsg({ ok: true, text: "Presenza salvata." }); setEditing(null); ev.reload();
    } catch (x) { setMsg({ ok: false, text: (x as Error).message }); }
  }
  return (
    <>
      <div className="page-head"><h2>Le Mans Ultimate</h2></div>
      <div className="tabs">
        <button className={area === "events" ? "active" : ""} aria-pressed={area === "events"} onClick={() => setArea("events")}>Special events</button>
        <button className={area === "bop" ? "active" : ""} aria-pressed={area === "bop"} onClick={() => setArea("bop")}>Balance of Performance</button>
      </div>
      {area === "bop" && <BopPanel eventTrack={(ev.data ?? []).find((e: J) => e.status === "scheduled")?.track} />}
      {area === "events" && <><Msg m={msg} />
      <div className="lmu-crews">
        {(ev.data ?? []).map((e: J) => (
          <div key={e.id} className={`card crew${e.status !== "scheduled" ? " past" : ""}`}>
            <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <h3 style={{ margin: 0 }}>{e.name}</h3>
              {e.official_url && <button className="btn small" onClick={() => void openLink(e.official_url)}>Pagina ufficiale</button>}
            </div>
            <p className="muted small">{e.race_day ? dayDate(e.race_day) : `Settimana del ${itDate(e.week_start)}`}{e.duration_hours ? ` · ${Number(e.duration_hours)} ore` : ""}{e.track ? ` · ${e.track}` : ""} · {e.counts?.yes ?? 0} ci sono, {e.counts?.maybe ?? 0} forse</p>
            {e.status === "scheduled" ? (
              <div className="row between" style={{ flexWrap: "wrap" }}>
                {(() => { const st = LMU_ST.find((x) => x.v === e.mine?.status); return st
                  ? <span className={`badge ${st.tone}`}><span aria-hidden="true">{st.i}</span>{st.l}{(e.mine?.classes ?? []).length ? ` · ${(e.mine.classes as string[]).join(", ")}` : ""}{(e.mine?.slots ?? []).length ? ` · ${(e.mine.slots as string[]).join(", ")}` : ""}</span>
                  : <span className="muted small">Non hai ancora risposto.</span>; })()}
                <button className="btn small primary" onClick={() => { setMsg(null); setEditing({ e, status: e.mine?.status ?? "yes", classes: e.mine?.classes ?? [], slots: e.mine?.slots ?? [], notes: e.mine?.notes ?? "" }); }}>{e.mine ? "Modifica presenza" : "Rispondi"}</button>
              </div>
            ) : <EventStatus status={e.status} />}
            {(e.crews ?? []).length > 0 && (
              <div>
                <span className="muted small">Equipaggi DSP</span>
                {(e.crews as J[]).map((c, i) => (
                  <p key={i} className={c.is_mine ? "ok-text" : ""}><strong>{c.name}</strong>{c.car_number ? ` #${c.car_number}` : ""}{c.class ? ` · ${c.class}` : ""}{c.car_model ? ` · ${c.car_model}` : ""}{c.slot ? ` · ${c.slot}` : ""}: {(c.members ?? []).join(", ")}</p>
                ))}
              </div>
            )}
          </div>
        ))}
        {ev.data !== null && !ev.data.length && (
          <EmptyState title="Nessun evento in programma.">Gli special events di Le Mans Ultimate compaiono qui appena lo staff li pubblica: potrai dire se ci sei, la classe e le fasce orarie.</EmptyState>
        )}
      </div></>}
      {editing && (
        <Modal kicker="Presenza" title={editing.e.name} onClose={() => setEditing(null)}
          footer={<><button className="btn" onClick={() => setEditing(null)}>Annulla</button>
            <button className="btn primary" onClick={() => void save(editing.e, { status: editing.status, classes: editing.classes, slots: editing.slots, notes: editing.notes || null })}>Salva</button></>}>
          <div className="row" style={{ flexWrap: "wrap", marginBottom: 16 }}>
            {LMU_ST.map((st) => (
              <button key={st.v} className={`choice ${st.tone}${editing.status === st.v ? " on" : ""}`} aria-pressed={editing.status === st.v}
                onClick={() => setEditing({ ...editing, status: st.v })}><span aria-hidden="true">{st.i}</span> {st.l}</button>
            ))}
          </div>
          {editing.status !== "no" && (
            <div className="form-grid">
              <fieldset className="topics">
                <legend>Classi (anche più di una)</legend>
                {((editing.e.classes ?? []) as string[]).map((c) => (
                  <label key={c} className="check"><input type="checkbox" checked={editing.classes.includes(c)}
                    onChange={(x) => setEditing({ ...editing, classes: x.target.checked ? [...editing.classes, c] : editing.classes.filter((y) => y !== c) })} /> {c}</label>
                ))}
              </fieldset>
              <label>Note<input value={editing.notes} onChange={(x) => setEditing({ ...editing, notes: x.target.value })} /></label>
              <fieldset className="topics">
                <legend>Fasce orarie</legend>
                {(editing.e.slots ?? []).length ? (editing.e.slots as string[]).map((sl) => (
                  <label key={sl} className="check"><input type="checkbox" checked={editing.slots.includes(sl)}
                    onChange={(x) => setEditing({ ...editing, slots: x.target.checked ? [...editing.slots, sl] : editing.slots.filter((y) => y !== sl) })} /> {sl}</label>
                )) : <span className="muted small">Orari non ancora pubblicati.</span>}
              </fieldset>
            </div>
          )}
          {msg && !msg.ok && <p className="alert">{msg.text}</p>}
        </Modal>
      )}
    </>
  );
}
