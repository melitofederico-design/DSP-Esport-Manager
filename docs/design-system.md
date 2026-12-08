# Design system – DSP eSport Manager

Direzione: **"muretto box"**. Superfici grafite, un solo colore di segnale (l'arancio DSP) per le azioni
principali e per ciò che è selezionato; gli stati hanno colori propri e sono **sempre accompagnati da
testo o simbolo** (mai informazioni affidate solo al colore). Numeri allineati in colonna ovunque
(classifiche, tempi, punti, distacchi).

## Dove sta cosa
- `src/tokens.css` – **fonte unica** di colori, caratteri, spaziature, arrotondamenti, ombre, movimento (tema scuro e chiaro).
- `src/styles.css`, sezione finale "DESIGN SYSTEM" – aspetto dei componenti base.
- `src/components/ui.tsx` – componenti React condivisi: `Badge`, `StatusDot`, `Alert`, `EmptyState`, `Spinner`, `Skeleton`, `toast()` + `ToastHost`.
- `src/components/Modal.tsx` – finestra unica (focus dentro la finestra, Esc, ritorno del focus alla chiusura).

## Regole
1. Nel codice nuovo niente colori, grandezze di testo o arrotondamenti scritti a mano: solo token (`var(--…)`).
2. Le variabili storiche (`--bg`, `--panel`, `--accent`…) sono alias: restano finché tutte le pagine non sono passate ai nomi nuovi.
3. Un'azione principale per area (pulsante `primary`); le altre `btn` (secondario) o `btn ghost`; le azioni che cancellano `btn danger`.
4. Stati: `success` (fatto/ufficiale), `info` (informazione/in corso), `warning` (da controllare), `danger` (errore/bloccato), `neutral` (bozza/inattivo), `brand` (selezionato/in evidenza).
5. Aree di tocco ≥ 44 px su telefono; testo mai sotto 11 px (11 px solo per etichette maiuscole).
6. Animazioni brevi (`--dur-*`) e spente se il sistema chiede meno movimento.

## Token principali
| Gruppo | Nomi |
|---|---|
| Superfici | `--surface-0` fondo · `--surface-1` pannelli · `--surface-2` rialzato/hover · `--surface-3` premuto/selezionato · `--surface-inset` riquadri |
| Bordi | `--border-subtle` · `--border` · `--border-strong` |
| Testo | `--text-1` · `--text-2` · `--text-3` · `--text-disabled` · `--text-strong` |
| Segnale | `--brand` · `--brand-hover` · `--brand-press` · `--on-brand` · `--brand-soft` · `--brand-text` |
| Stati | `--{success,info,warning,danger,neutral}` + `-bg` `-line` `-text` · `--live` |
| Testo (grandezze) | `--fs-2xs` 11 · `--fs-xs` 12 · `--fs-sm` 13 · `--fs-md` 15 · `--fs-lg` 17 · `--fs-xl` 19 · `--fs-2xl` 22 · `--fs-3xl` 26 · `--fs-4xl` 30 · `--fs-5xl` 36 |
| Spazi | `--sp-1` 4 … `--sp-12` 48 (multipli di 4) |
| Forme | `--r-xs` 6 · `--r-sm` 8 · `--r-md` 12 · `--r-lg` 16 · `--r-xl` 22 · `--r-pill` |
| Controlli | `--control-sm` 34 · `--control-md` 40 · `--control-lg` 48 · `--touch` 44 |
| Movimento | `--ease` · `--dur-fast` · `--dur-med` · `--dur-slow` |

## Classi dei componenti
- Pulsanti: `btn`, `btn primary`, `btn ghost`, `btn danger`, `btn danger-fill`, `small`, `large`, `icon`, `block`; `aria-busy="true"` mostra l'attesa.
- Campi: `input/select/textarea` (focus arancio, `aria-invalid="true"` rosso), `field-hint`, `field-error`.
- Etichette: `badge` + `success|info|warning|danger|brand|live`, con `<span class="dot">` facoltativo.
- Messaggi: `alert` (errore), `ok` (conferma), `warn` (attenzione), `info-msg` (informazione); `plain` toglie il simbolo.
- Altro: `card`, `tabs`, `pills`, `modal`, `data-tip="…"` (suggerimento), `toast`, `spinner`, `skeleton line|title|block`, `empty-state`, `breadcrumb`, `pagination`, `kbd`.
