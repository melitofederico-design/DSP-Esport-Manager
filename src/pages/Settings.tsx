import { FormEvent, useEffect, useRef, useState } from "react";
import Avatar, { AVATAR_COLORS, AVATAR_ICONS } from "../components/Avatar";
import NavIcon from "../components/NavIcon";
import { checkUpdates, currentVersion, installUpdate } from "../lib/updates";
import { getLang, setLang, type Lang } from "../lib/i18n";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { useTheme } from "../lib/theme";
import { accountLabel, isUsernameEmail } from "../lib/username";
import { PUSH_KINDS, pushEnabled, registerPush, wantsPush } from "../lib/push";

type Tab = "profile" | "appearance" | "notifications" | "updates";
const TABS: { key: Tab; label: string; icon: string; hint: string }[] = [
  { key: "profile", label: "Profilo", icon: "profile", hint: "Nome, avatar e password" },
  { key: "appearance", label: "Aspetto", icon: "appearance", hint: "Tema e lingua" },
  { key: "notifications", label: "Notifiche", icon: "bell", hint: "Avvisi sul telefono" },
  { key: "updates", label: "Aggiornamenti", icon: "update", hint: "Versione dell'app" },
];
type Msg = { ok: boolean; text: string } | null;
// nomi dei colori dell'avatar (stesso ordine di AVATAR_COLORS), per chi usa il lettore di schermo
const COLOR_NAMES = ["arancio", "blu", "verde", "rosso", "viola", "ambra", "verde acqua", "grigio"];
const Note = ({ m }: { m: Msg }) => (m ? <p className={m.ok ? "ok" : "alert"} style={{ margin: 0 }}>{m.text}</p> : null);

// Foto scelta dall'utente: ritagliata al centro in un quadrato 192×192 e salvata come JPEG leggero
function resizeImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const S = 192, side = Math.min(img.width, img.height);
      const cv = document.createElement("canvas"); cv.width = S; cv.height = S;
      const ctx = cv.getContext("2d")!;
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
      URL.revokeObjectURL(url);
      resolve(cv.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Immagine non leggibile")); };
    img.src = url;
  });
}

// Pagina Impostazioni (staff e piloti), a schede: Profilo, Aspetto, Notifiche (solo amministratori), Aggiornamenti.
export default function Settings({ roleLabel }: { roleLabel: string }) {
  const { profile } = useAuth();
  const [tab, setTab] = useState<Tab>("profile");
  const tabs = TABS.filter((x) => x.key !== "notifications" || wantsPush(profile));
  const t = tabs.find((x) => x.key === tab) ?? tabs[0];
  return (
    <div className="settings">
      <nav className="settings-tabs" role="tablist" aria-label="Impostazioni">
        {tabs.map((x) => (
          <button key={x.key} role="tab" aria-selected={tab === x.key} className={tab === x.key ? "on" : ""} onClick={() => setTab(x.key)}>
            <NavIcon k={x.icon} />
            <span><strong>{x.label}</strong><small>{x.hint}</small></span>
          </button>
        ))}
      </nav>
      <section className="settings-panel" role="tabpanel" aria-label={t.label}>
        <header className="settings-head"><h2>{t.label}</h2><p className="muted">{t.hint}</p></header>
        {tab === "profile" && <ProfileTab roleLabel={roleLabel} />}
        {tab === "appearance" && <AppearanceTab />}
        {tab === "notifications" && <NotificationsTab />}
        {tab === "updates" && <UpdatesTab />}
      </section>
    </div>
  );
}

function ProfileTab({ roleLabel }: { roleLabel: string }) {
  const { profile, reload, signOut } = useAuth();
  const [first, setFirst] = useState(profile?.first_name ?? "");
  const [last, setLast] = useState(profile?.last_name ?? "");
  const [avatar, setAvatar] = useState<string | null>(profile?.avatar ?? null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const preset = avatar?.match(/^preset:([a-z_]+):(#[0-9a-fA-F]{6})$/);
  const initials = avatar?.match(/^initials:(#[0-9a-fA-F]{6})$/);
  const [icon, setIcon] = useState(preset?.[1] ?? "helmet");
  const [color, setColor] = useState(preset?.[2] ?? initials?.[1] ?? AVATAR_COLORS[0]);
  const fullName = `${first} ${last}`.trim() || profile?.display_name || accountLabel(profile?.email) || "";
  const dirty = first !== (profile?.first_name ?? "") || last !== (profile?.last_name ?? "") || avatar !== (profile?.avatar ?? null);

  async function pickFile(f?: File) {
    if (!f) return;
    try { setAvatar(await resizeImage(f)); setMsg(null); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }
  const choosePreset = (i: string, c: string) => { setIcon(i); setColor(c); setAvatar(`preset:${i}:${c}`); };
  // iniziali sul colore scelto (prima le iniziali restavano sempre sul colore predefinito)
  const chooseInitials = (c: string) => { setColor(c); setAvatar(`initials:${c}`); };
  // un colore vale per ciò che è scelto: iniziali se sono le iniziali (o nessun avatar), altrimenti l'icona
  const chooseColor = (c: string) => (preset ? choosePreset(icon, c) : chooseInitials(c));

  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    const { error } = await supabase.rpc("set_my_profile", { p_first_name: first, p_last_name: last, p_avatar: avatar });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    await reload();
    setMsg({ ok: true, text: "Profilo salvato." });
  }

  return (
    <div className="settings-stack">
      <form className="set-card" onSubmit={save}>
        <div className="set-card-head"><h3>Informazioni personali</h3></div>
        <div className="avatar-editor">
          <div className="avatar-preview">
            <Avatar avatar={avatar} name={fullName} size={96} />
            <div className="row" style={{ flexWrap: "wrap", justifyContent: "center" }}>
              <button type="button" className="btn small" onClick={() => fileRef.current?.click()}>Carica foto</button>
              {!initials && avatar && <button type="button" className="btn small" onClick={() => chooseInitials(color)}>Usa iniziali</button>}
            </div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { void pickFile(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          <div className="avatar-choices">
            <span className="muted small">Oppure scegli le iniziali o un'icona, e un colore</span>
            <div className="avatar-icons">
              <button type="button" className={initials || !avatar ? "on" : ""} aria-label="Iniziali" aria-pressed={!!(initials || !avatar)} onClick={() => chooseInitials(color)}>
                <Avatar avatar={`initials:${color}`} name={fullName} size={40} />
              </button>
              {Object.keys(AVATAR_ICONS).map((i) => (
                <button type="button" key={i} className={preset && icon === i ? "on" : ""} aria-label={`Icona ${i}`} aria-pressed={!!(preset && icon === i)} onClick={() => choosePreset(i, color)}>
                  <Avatar avatar={`preset:${i}:${color}`} name="" size={40} />
                </button>
              ))}
            </div>
            <div className="avatar-colors">
              {AVATAR_COLORS.map((c, i) => (
                <button type="button" key={c} className={(preset || initials) && color === c ? "on" : ""} style={{ background: c }} title={COLOR_NAMES[i]} aria-label={`Colore ${COLOR_NAMES[i] ?? c}`}
                  aria-pressed={!!((preset || initials) && color === c)} onClick={() => chooseColor(c)} />
              ))}
            </div>
          </div>
        </div>
        <div className="set-fields">
          <label>Nome<input value={first} maxLength={60} autoComplete="given-name" onChange={(e) => setFirst(e.target.value)} /></label>
          <label>Cognome<input value={last} maxLength={60} autoComplete="family-name" onChange={(e) => setLast(e.target.value)} /></label>
          <label>{isUsernameEmail(profile?.email) ? "Nome utente" : "Email"}<input value={accountLabel(profile?.email)} disabled /></label>
          <label>Ruolo<input value={roleLabel} disabled /></label>
        </div>
        <div className="set-actions">
          <Note m={msg} />
          <button className="btn primary" disabled={busy || !dirty}>{busy ? "Salvataggio…" : "Salva profilo"}</button>
        </div>
      </form>
      <PasswordCard />
      <div className="set-card set-danger">
        <div><h3>Esci dall'account</h3><p className="muted small" style={{ margin: 0 }}>Chiude la sessione su questo dispositivo.</p></div>
        <button className="btn" onClick={signOut}>Esci</button>
      </div>
    </div>
  );
}

function PasswordCard() {
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setMsg(null);
    if (p1.length < 10) return setMsg({ ok: false, text: "La password deve avere almeno 10 caratteri." });
    if (p1 !== p2) return setMsg({ ok: false, text: "Le due password non coincidono." });
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: p1 });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setP1(""); setP2(""); setMsg({ ok: true, text: "Password aggiornata." });
  }
  return (
    <form className="set-card" onSubmit={submit}>
      <div className="set-card-head"><h3>Password</h3><span className="muted small">Almeno 10 caratteri</span></div>
      <div className="set-fields">
        <label>Nuova password<input type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} /></label>
        <label>Ripeti la password<input type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></label>
      </div>
      {p1 && (
        <ul className="pw-checks" aria-live="polite">
          <li className={p1.length >= 10 ? "ok" : ""}><span aria-hidden="true">{p1.length >= 10 ? "✓" : "○"}</span> {`Almeno 10 caratteri (${p1.length})`}</li>
          <li className={p2 && p1 === p2 ? "ok" : ""}><span aria-hidden="true">{p2 && p1 === p2 ? "✓" : "○"}</span> Le due password coincidono</li>
        </ul>
      )}
      <div className="set-actions"><Note m={msg} /><button className="btn primary" disabled={busy || !p1}>Cambia password</button></div>
    </form>
  );
}

function AppearanceTab() {
  const [theme, toggleTheme] = useTheme();
  const [lang, setL] = useState<Lang>(getLang());
  async function changeLang(l: Lang) { setL(l); await supabase.rpc("set_my_language", { p_language: l }); setLang(l); }
  return (
    <div className="settings-stack">
      <div className="set-card">
        <div className="set-card-head"><h3>Tema</h3><span className="muted small">Ricordato su questo dispositivo</span></div>
        <div className="theme-choices">
          {(["dark", "light"] as const).map((th) => (
            <button key={th} className={`theme-choice ${th}${theme === th ? " on" : ""}`} aria-pressed={theme === th} onClick={() => { if (theme !== th) toggleTheme(); }}>
              <span className="theme-mock"><i /><b /><b /><b /></span>
              <strong>{th === "dark" ? "Scuro" : "Chiaro"}</strong>
            </button>
          ))}
        </div>
      </div>
      <div className="set-card">
        <div className="set-card-head"><h3>Lingua</h3><span className="muted small">Salvata nel tuo profilo</span></div>
        <div className="seg" role="group" aria-label="Lingua" translate="no">
          {([["it", "Italiano"], ["en", "English"]] as const).map(([k, l]) => (
            <button key={k} className={lang === k ? "on" : ""} aria-pressed={lang === k} onClick={() => void changeLang(k)}>{l}</button>
          ))}
        </div>
      </div>
    </div>
  );
}

function UpdatesTab() {
  const [version, setVersion] = useState("");
  const [state, setState] = useState<"idle" | "checking" | "ok" | "new" | "error">("idle");
  const [text, setText] = useState("");
  const [download, setDownload] = useState<string | null>(null);
  useEffect(() => { void currentVersion().then(setVersion); }, []);
  async function check() {
    setState("checking"); setText("");
    try {
      const info = await checkUpdates();
      window.dispatchEvent(new CustomEvent("dsp-update", { detail: info }));
      if (info.available && info.latest && info.download) { setState("new"); setDownload(info.download); setText(`È disponibile la versione ${info.latest.version}.`); }
      else { setState("ok"); setText(info.latest ? "Hai già l'ultima versione." : "Nessuna versione pubblicata."); }
    } catch (e) { setState("error"); setText(e instanceof Error ? e.message : String(e)); }
  }
  return (
    <div className="settings-stack">
      <div className="set-card update-card">
        <div className="update-ver">
          <span className="muted small">Versione installata</span>
          <strong>{version || "…"}</strong>
        </div>
        <div className="set-actions">
          {text && <p className={state === "error" ? "alert" : state === "new" ? "ok" : "muted"} style={{ margin: 0 }}>{text}</p>}
          {state === "new" && download
            ? <button className="btn primary" onClick={() => void installUpdate(download).catch((e) => { setState("error"); setText(String(e)); })}>Aggiorna ora</button>
            : <button className="btn primary" disabled={state === "checking"} onClick={() => void check()}>{state === "checking" ? "Controllo…" : "Cerca aggiornamenti"}</button>}
        </div>
      </div>
    </div>
  );
}

// Notifiche push (amministratori): quali ricevere, attivazione su questo telefono, telefoni registrati.
// Le scelte valgono per l'account, su tutti i telefoni (dsp.push_preferences, migrazione 0067).
function NotificationsTab() {
  const { profile } = useAuth();
  const [muted, setMuted] = useState<string[] | null>(null);
  const [devices, setDevices] = useState<{ id: string; platform: string; created_at: string; last_seen_at: string }[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const { data: p } = await supabase.from("push_preferences").select("muted_kinds").maybeSingle();
    setMuted(((p as { muted_kinds?: string[] } | null)?.muted_kinds) ?? []);
    const { data: d } = await supabase.from("push_devices").select("id, platform, created_at, last_seen_at").order("last_seen_at", { ascending: false });
    setDevices((d ?? []) as typeof devices);
  }
  useEffect(() => { void load(); }, []);

  async function toggle(kind: string, on: boolean) {
    const next = on ? (muted ?? []).filter((k) => k !== kind) : [...(muted ?? []), kind];
    setMuted(next); setMsg(null);
    const { data, error } = await supabase.rpc("push_set_preferences", { p_muted: next });
    if (error) { setMsg({ ok: false, text: error.message }); return void load(); }
    setMuted((data as string[]) ?? next);
    setMsg({ ok: true, text: on ? "Notifica attivata." : "Notifica disattivata." });
  }

  async function activate() {
    if (!profile) return;
    setBusy(true); setMsg(null);
    const r = await registerPush(profile.id, true);
    setBusy(false);
    setMsg(r === "ok" ? { ok: true, text: "Questo telefono riceve le notifiche." }
      : r === "denied" ? { ok: false, text: "Permesso negato: attiva le notifiche di DSP eSport Manager nelle impostazioni di Android, poi riprova." }
      : r === "off" ? { ok: false, text: "Le notifiche arrivano solo sull'app Android aggiornata." }
      : { ok: false, text: "Attivazione non riuscita: riprova tra poco." });
    await load();
  }

  async function remove(id: string) {
    const { error } = await supabase.from("push_devices").delete().eq("id", id);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: "Telefono tolto: non riceverà più notifiche (finché non le riattivi da lì)." });
    await load();
  }
  const when = (s: string) => new Date(s).toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="settings-stack">
      <div className="set-card">
        <div className="set-card-head"><h3>Quali notifiche ricevere</h3><span className="muted small">Valgono su tutti i tuoi telefoni</span></div>
        {muted === null ? <p className="muted">Caricamento…</p> : PUSH_KINDS.map((k) => (
          <label key={k.key} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
            <input type="checkbox" style={{ marginTop: 4 }} checked={!muted.includes(k.key)} onChange={(e) => void toggle(k.key, e.target.checked)} />
            <span><strong>{k.label}</strong><br /><span className="muted small">{k.hint}</span></span>
          </label>
        ))}
      </div>
      <div className="set-card">
        <div className="set-card-head"><h3>Telefoni che ricevono le notifiche</h3><span className="muted small">Solo app Android</span></div>
        {devices.length === 0
          ? <p className="muted" style={{ margin: 0 }}>Nessun telefono registrato.{pushEnabled ? " Premi \"Attiva su questo telefono\"." : " Entra dall'app Android per attivarle."}</p>
          : devices.map((d) => (
            <div key={d.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <span>Telefono Android<br /><span className="muted small">Registrato il {when(d.created_at)} · ultimo accesso {when(d.last_seen_at)}</span></span>
              <button className="btn" onClick={() => void remove(d.id)}>Rimuovi</button>
            </div>
          ))}
        <div className="set-actions">
          <Note m={msg} />
          {pushEnabled && <button className="btn primary" disabled={busy} onClick={() => void activate()}>{busy ? "Attivazione…" : "Attiva su questo telefono"}</button>}
        </div>
      </div>
    </div>
  );
}
