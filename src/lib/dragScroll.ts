// Con il mouse, le tabelle più larghe dello schermo si possono anche trascinare di lato
// (clic e trascina su una zona senza campi). Su touch scorrono già col dito; Maiusc + rotella funziona sempre.
export function startDragScroll() {
  let wrap: HTMLElement | null = null, startX = 0, startLeft = 0, moved = false;
  const skip = "input, select, textarea, button, a, label, [contenteditable], .no-drag";
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const t = e.target as HTMLElement;
    const w = t.closest<HTMLElement>(".table-wrap");
    if (!w || t.closest(skip) || w.scrollWidth <= w.clientWidth + 1) return;
    wrap = w; startX = e.clientX; startLeft = w.scrollLeft; moved = false;
  });
  document.addEventListener("pointermove", (e) => {
    if (!wrap) return;
    const dx = e.clientX - startX;
    if (!moved && Math.abs(dx) < 4) return;
    if (!moved) { moved = true; wrap.classList.add("dragging"); }
    wrap.scrollLeft = startLeft - dx;
    e.preventDefault();
  });
  const end = () => {
    if (!wrap) return;
    wrap.classList.remove("dragging");
    if (moved) { const stop = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); }; window.addEventListener("click", stop, { capture: true, once: true }); window.setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 0); }
    wrap = null;
  };
  document.addEventListener("pointerup", end);
  document.addEventListener("pointercancel", end);
}
