// Visor de la versión publicada: láminas seguidas con desplazamiento vertical.
(() => {
  "use strict";

  const root = document.documentElement;
  const sheets = [...document.querySelectorAll(".sheet:not(.blank-sheet)")];
  if (!sheets.length) return;
  const frames = sheets.map((s) => s.closest(".sheet-frame"));
  const total = document.querySelectorAll(".sheet").length;
  const contador = document.createElement("div");
  contador.className = "web-contador";
  document.body.append(contador);
  let activa = 0;

  function marcar() {
    const centro = window.innerHeight / 2;
    let mejor = Infinity;
    frames.forEach((f, i) => {
      const r = f.getBoundingClientRect();
      const d = Math.abs(r.top + r.height / 2 - centro);
      if (d < mejor) { mejor = d; activa = i; }
    });
    contador.textContent = `${sheets[activa].dataset.sheetNumber} / ${total}`;
  }

  function escalar() {
    const w = sheets[0].offsetWidth;
    const h = sheets[0].offsetHeight;
    const margen = window.innerWidth <= 760 ? 12 : 48;
    const escala = Math.min((root.clientWidth - margen) / w, (window.innerHeight - 32) / h, 1.7);
    const anterior = activa;
    root.style.setProperty("--sheet-scale", String(escala));
    root.style.setProperty("--frame-width", `${w * escala}px`);
    root.style.setProperty("--frame-height", `${h * escala}px`);
    if (window.scrollY > 0) frames[anterior].scrollIntoView({ block: "center" });
    marcar();
  }

  // Mientras dura el desplazamiento suave, las pulsaciones se suman al destino y no a la lámina visible
  let destino = null;
  let espera;
  function ir(i) {
    destino = Math.max(0, Math.min(i, frames.length - 1));
    frames[destino].scrollIntoView({ block: "center", behavior: "smooth" });
    clearTimeout(espera);
    espera = setTimeout(() => { destino = null; }, 700);
  }

  let pendiente = false;
  window.addEventListener("scroll", () => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => { pendiente = false; marcar(); });
  }, { passive: true });
  window.addEventListener("resize", escalar);

  window.addEventListener("keydown", (e) => {
    const tecla = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (tecla === "p" || tecla === "s")) { e.preventDefault(); return; }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const paso = { arrowright: 1, arrowdown: 1, pagedown: 1, " ": 1, arrowleft: -1, arrowup: -1, pageup: -1 }[tecla];
    if (paso) { e.preventDefault(); ir((destino ?? activa) + (e.shiftKey && tecla === " " ? -1 : paso)); }
    else if (tecla === "home") { e.preventDefault(); ir(0); }
    else if (tecla === "end") { e.preventDefault(); ir(frames.length - 1); }
  });

  // Gota de la portada en movimiento
  const agua = document.querySelector("video.cover-water");
  if (agua) {
    if (/apple/i.test(navigator.vendor)) {
      // Safari y los navegadores de iPhone no muestran WebM transparente: imagen fija que flota
      const fija = document.createElement("img");
      fija.className = "cover-water cover-water-flota";
      fija.src = agua.poster;
      fija.alt = agua.getAttribute("aria-label");
      agua.replaceWith(fija);
    } else {
      agua.muted = true;
      const mover = () => agua.play().catch(() => {});
      new IntersectionObserver(([e]) => (e.isIntersecting ? mover() : agua.pause())).observe(agua);
      // Si el navegador frena la reproducción automática, arranca con el primer gesto
      for (const gesto of ["pointerdown", "keydown", "touchstart"]) window.addEventListener(gesto, () => { if (window.scrollY < window.innerHeight) mover(); }, { once: true, passive: true });
    }
  }

  // Frena la copia casual (no impide capturas de pantalla)
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("dragstart", (e) => e.preventDefault());

  escalar();
  document.fonts.ready.then(escalar);
})();
