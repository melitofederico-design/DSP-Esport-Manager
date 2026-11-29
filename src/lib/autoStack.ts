// Su telefono, le tabelle più larghe dello schermo diventano "schede" (ogni riga una scheda con le etichette sopra i valori).
// Le tabelle che ci stanno restano tabelle. Si controlla da solo a ogni cambio di pagina o di larghezza.
export function startAutoStack(): () => void {
  const mq = window.matchMedia("(max-width: 860px)");
  let raf = 0;

  const label = (table: HTMLTableElement) => {
    const heads = Array.from(table.querySelectorAll("thead th")).map((th) => (th.textContent ?? "").trim());
    table.querySelectorAll("tbody tr").forEach((tr) => {
      let i = 0;
      Array.from(tr.children).forEach((td) => {
        const span = Number((td as HTMLTableCellElement).colSpan) || 1;
        if (heads[i] && span === 1 && !td.hasAttribute("data-label")) td.setAttribute("data-label", heads[i]);
        i += span;
      });
    });
  };

  const run = () => {
    raf = 0;
    document.querySelectorAll<HTMLElement>(".table-wrap:not(.stack-off)").forEach((wrap) => {
      const table = wrap.querySelector("table") as HTMLTableElement | null;
      if (!table) return;
      if (!mq.matches) { wrap.classList.remove("stack"); return; }
      wrap.classList.remove("stack");                        // misura com'è, senza schede
      if (table.scrollWidth > wrap.clientWidth + 2) { label(table); wrap.classList.add("stack"); }
    });
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(run); };

  const mo = new MutationObserver(schedule);
  mo.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("resize", schedule);
  mq.addEventListener("change", schedule);
  schedule();
  return () => { mo.disconnect(); window.removeEventListener("resize", schedule); mq.removeEventListener("change", schedule); if (raf) cancelAnimationFrame(raf); };
}
