// Landing CITE H₂: desplazamiento suave, portada, escenas 3D y video.
const { gsap, ScrollTrigger, Lenis } = window;
gsap.registerPlugin(ScrollTrigger);

const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const movil = window.matchMedia("(max-width: 760px)").matches;

if (!reducido) {
  const lenis = new Lenis({ lerp: 0.1 });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  document.querySelectorAll('a[href^="#"]').forEach((a) =>
    a.addEventListener("click", (e) => { e.preventDefault(); lenis.scrollTo(a.getAttribute("href")); }));
}

// Barra: aparece al salir de la portada
const barra = document.querySelector(".barra");
ScrollTrigger.create({ trigger: ".portada", start: "bottom 70%", onEnter: () => barra.classList.add("visible"), onLeaveBack: () => barra.classList.remove("visible") });
barra.addEventListener("focusin", () => barra.classList.add("visible"));

// Pausa general del movimiento (empieza en pausa si el sistema pide menos movimiento)
let quieto = reducido;
const aLaVista = (e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < window.innerHeight; };
const botonPausa = document.querySelector(".pausa");
function aplicarQuieto() {
  document.documentElement.classList.toggle("quieto", quieto);
  botonPausa.setAttribute("aria-pressed", String(quieto));
  botonPausa.setAttribute("aria-label", quieto ? "Reanudar movimiento" : "Pausar movimiento");
  document.querySelectorAll("video").forEach((v) => (quieto || !aLaVista(v) ? v.pause() : v.play().catch(() => {})));
}
botonPausa.addEventListener("click", () => { quieto = !quieto; aplicarQuieto(); });

// Gota de la portada
const video = document.querySelector("video.gota");
if (/apple/i.test(navigator.vendor)) {
  // Safari no muestra WebM transparente: imagen fija que flota
  const fija = Object.assign(document.createElement("img"), { className: "gota", src: video.poster, alt: video.getAttribute("aria-label") });
  video.replaceWith(fija);
  if (!reducido) gsap.to(fija, { yPercent: 2.5, scale: 1.03, duration: 4, ease: "sine.inOut", yoyo: true, repeat: -1 });
} else {
  video.muted = true;
  if (quieto) video.removeAttribute("autoplay");
  new IntersectionObserver(([e]) => (e.isIntersecting && !quieto ? video.play().catch(() => {}) : video.pause())).observe(video);
}

if (!reducido) {
  const portada = { trigger: ".portada", start: "top top", end: "bottom top", scrub: true };
  gsap.to(".portada-cabeza", { yPercent: 30, ease: "none", scrollTrigger: portada });
  gsap.to(".gota-marco", { yPercent: -36, scale: 1.14, ease: "none", scrollTrigger: portada });

  gsap.utils.toArray(".escalonado span").forEach((linea, i) => {
    gsap.from(linea, { x: i % 2 ? 90 : -90, opacity: 0, ease: "none", scrollTrigger: { trigger: linea, start: "top 96%", end: "top 62%", scrub: true } });
  });
  [[".ficha-domo", 70], [".ficha-cobalto", 120], [".cristal", -110]].forEach(([sel, d]) =>
    gsap.fromTo(sel, { y: d }, { y: -d * 0.35, ease: "none", scrollTrigger: { trigger: ".mosaico", start: "top bottom", end: "bottom top", scrub: true } }));
  gsap.utils.toArray(".lamina img").forEach((img) =>
    gsap.fromTo(img, { scale: 1.14 }, { scale: 1, ease: "none", scrollTrigger: { trigger: img.parentElement, start: "top bottom", end: "bottom 40%", scrub: true } }));
}

// Escenas 3D guiadas por el scroll: se cargan al acercarse y se pausan fuera de pantalla
const escenas = [];
function seccion3d({ seccion, lienzo, cargar, marcarTexto, mapa = (p) => p }) {
  const nodo = document.querySelector(lienzo);
  let escena = null;
  let cargando = false;
  let avance = 0;
  const marcar = (bruto) => { const p = mapa(bruto); avance = p; marcarTexto(p, bruto); escena?.progreso(p); };
  ScrollTrigger.create({ trigger: seccion, start: "top top", end: "bottom bottom", onUpdate: (s) => marcar(s.progress), onRefresh: (s) => marcar(s.progress) });
  new IntersectionObserver(async ([e]) => {
    if (!e.isIntersecting) return escena?.activa(false);
    if (escena) return escena.activa(true);
    if (cargando) return;
    cargando = true;
    try {
      escena = await cargar(nodo, { reducido, movil });
      escenas.push(escena);
      nodo.classList.add("con-3d");
      escena.progreso(avance);
      escena.activa(true);
    } catch (error) {
      console.warn("No se pudo iniciar el 3D; queda la imagen.", error);
    }
  }, { rootMargin: "60% 0px" }).observe(document.querySelector(seccion));
}

const activar = (lista, n) => lista.forEach((li, i) => li.classList.toggle("activo", i === n));

const pasos = gsap.utils.toArray(".pasos li");
const barraAvance = document.querySelector(".avance i");
const pista = document.querySelector(".pista");
const leyenda = document.querySelector(".leyenda-motor");
// El motor empieza con el vuelo de dron, que se acerca al domo y se disuelve en el plano 3D
const TOMA = 0.2; // parte del recorrido que ocupa el dron
const suave = (a, b, x) => { const t = gsap.utils.clamp(0, 1, (x - a) / (b - a)); return t * t * (3 - 2 * t); };
const motorFijo = document.querySelector(".motor-fijo");
const entrada = document.querySelector(".entrada");
const dron = entrada.querySelector("video");
const titulo = entrada.querySelector("h2");
function disolver(bruto) {
  const opacidad = 1 - suave(TOMA * 0.42, TOMA * 1.04, bruto);
  entrada.style.opacity = opacidad.toFixed(3);
  entrada.style.visibility = opacidad < 0.005 ? "hidden" : "visible";
  const acerca = reducido ? 0 : suave(0, TOMA, bruto);
  dron.style.transform = `translateY(${(7.5 * acerca).toFixed(2)}%) scale(${(1 + 0.36 * acerca).toFixed(3)})`;
  titulo.style.opacity = (1 - suave(TOMA * 0.34, TOMA * 0.62, bruto)).toFixed(3);
  if (opacidad < 0.005) dron.pause(); else if (dron.paused && !quieto && bruto > 0) dron.play().catch(() => {});
  motorFijo.classList.toggle("en-sitio", bruto < TOMA * 0.8);
}
// Mientras el motor entra, el dron aparece desde el negro del horizonte, sin borde
const llegar = (p) => {
  entrada.style.setProperty("--entrando", (1 - suave(0.72, 1, p)).toFixed(3));
  entrada.style.setProperty("--luz", suave(0.2, 0.92, p).toFixed(3));
};
ScrollTrigger.create({ trigger: ".motor", start: "top bottom", end: "top top", scrub: true, onUpdate: (s) => llegar(s.progress), onRefresh: (s) => llegar(s.progress) });

seccion3d({
  seccion: ".motor", lienzo: "#lienzo",
  cargar: async (nodo, op) => (await import("./escena3d/domo.js?v=65ab8547")).crearEscena(nodo, op),
  mapa: (bruto) => gsap.utils.clamp(0, 1, (bruto - TOMA * 0.8) / (1 - TOMA * 0.8)),
  marcarTexto: (p, bruto) => {
    disolver(bruto);
    const n = [0.16, 0.34, 0.5, 0.62, 0.81].filter((c) => p >= c).length;
    activar(pasos, n);
    leyenda.classList.toggle("visible", n >= 4);
    barraAvance.style.transform = `scaleY(${p})`;
    pista.style.opacity = p > 0.9 ? 0 : 1;
  },
});

// Relatos: «El problema» (globo) y «Lo que cambia» (mapa del Perú). Texto y barra avanzan con el 3D.
function relato({ seccion, lienzo, cargar }) {
  const pasosR = gsap.utils.toArray(`${seccion} .relato-pasos li`);
  const rutaR = gsap.utils.toArray(`${seccion} .ruta li`);
  const total = pasosR.length;
  seccion3d({
    seccion, lienzo, cargar,
    marcarTexto: (p) => {
      const n = Math.min(total - 1, Math.floor(p * total));
      activar(pasosR, n);
      activar(rutaR, n);
      rutaR.forEach((li, i) => li.style.setProperty("--llenado", gsap.utils.clamp(0, 1, p * total - i).toFixed(3)));
    },
  });
}
relato({ seccion: ".problema", lienzo: "#lienzo-problema", cargar: async (nodo, op) => (await import("./escena3d/globo.js?v=65ab8547")).crearGlobo(nodo, op) });
relato({ seccion: ".cambio", lienzo: "#lienzo-cambio", cargar: async (nodo, op) => (await import("./escena3d/peru.js?v=65ab8547")).crearPeru(nodo, op) });

const etapas = gsap.utils.toArray(".etapas li");
const ruta = gsap.utils.toArray(".ruta li");
seccion3d({
  seccion: ".campo", lienzo: "#lienzo-campo",
  cargar: async (nodo, op) => (await import("./escena3d/proceso.js?v=65ab8547")).crearProceso(nodo, op),
  marcarTexto: (p) => {
    const n = Math.min(3, Math.floor(p * 4));
    activar(etapas, n);
    activar(ruta, n);
    ruta.forEach((li, i) => li.style.setProperty("--llenado", gsap.utils.clamp(0, 1, p * 4 - i).toFixed(3)));
  },
});

// Clips del proyecto: se cargan y reproducen solo a la vista
document.querySelectorAll("video.clip").forEach((clip) => {
  clip.muted = true;
  if (reducido) { clip.controls = true; return; }
  new IntersectionObserver(([e]) => (e.isIntersecting && !quieto ? clip.play().catch(() => {}) : clip.pause()), { rootMargin: "25% 0px" }).observe(clip);
});

// Ciclo autosustentable: maqueta 3D a partir de JSON; si no hay 3D, queda el diagrama plano
const cicloNodo = document.querySelector("#ciclo");
let ciclo = null;
let cicloCargando = false;
new IntersectionObserver(async ([e]) => {
  if (!e.isIntersecting) return ciclo?.activa(false);
  if (ciclo) return ciclo.activa(true);
  if (cicloCargando) return;
  cicloCargando = true;
  try {
    cicloNodo.classList.add("en-3d");
    const { crearCiclo3d } = await import("./escena3d/ciclo3d.js?v=65ab8547");
    ciclo = await crearCiclo3d(cicloNodo, { reducido, movil });
    escenas.push(ciclo);
    ciclo.activa(true);
  } catch (error) {
    console.warn("Sin maqueta 3D del ciclo; queda el diagrama.", error);
    cicloNodo.classList.remove("en-3d");
    const { crearCiclo } = await import("./escena3d/ciclo.js?v=65ab8547");
    await crearCiclo(cicloNodo);
  }
  ScrollTrigger.refresh();
}, { rootMargin: "60% 0px" }).observe(cicloNodo);

// Video: YouTube solo se carga cuando se pide
document.querySelector(".reproducir").addEventListener("click", (e) => {
  const boton = e.currentTarget;
  const marco = Object.assign(document.createElement("iframe"), {
    src: `https://www.youtube-nocookie.com/embed/${boton.dataset.video}?autoplay=1&rel=0`,
    title: "Video del proyecto CITE Agroindustrial Hidrógeno Verde",
    allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
    allowFullscreen: true,
    referrerPolicy: "strict-origin-when-cross-origin",
  });
  boton.replaceWith(marco);
  marco.focus();
});

aplicarQuieto();

let espera;
window.addEventListener("resize", () => { clearTimeout(espera); espera = setTimeout(() => escenas.forEach((x) => x.redimensionar()), 150); });
document.fonts.ready.then(() => ScrollTrigger.refresh());
