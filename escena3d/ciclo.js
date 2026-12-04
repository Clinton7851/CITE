// Diagrama «un sistema que se alimenta solo»: SVG generado a partir de ciclo.json.
const NS = "http://www.w3.org/2000/svg";
const ICONOS = {
  sol: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2.1 2.1M16.9 16.9 19 19M19 5l-2.1 2.1M7.1 16.9 5 19"/>',
  ola: '<path d="M2 10c3-4 5-4 8 0s5 4 8 0 3-3 4-2M2 17c3-4 5-4 8 0s5 4 8 0 3-3 4-2"/>',
  rayo: '<path d="M13 2 5 13.5h6L10 22l9-12.5h-6z"/>',
  gota: '<path d="M12 3c-4 5-6.2 8.2-6.2 11.4a6.2 6.2 0 0 0 12.4 0C18.200 11.200 16 8 12 3Z"/>',
  chip: '<path d="M6 6h12v12H6zM9.5 9.5h5v5h-5zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  celda: '<path d="M4 7v13h16V7M9 3v13M15 3v13M4 11h16"/>',
  h2: '<circle cx="7.5" cy="12" r="5.5"/><circle cx="16.5" cy="12" r="5.5"/>',
  hoja: '<path d="M4 20C4 11 10 5 20 5c0 10-6 15-16 15ZM4 20l9-9"/>',
};

const crear = (tag, atributos = {}, padre) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(atributos)) n.setAttribute(k, v);
  padre?.append(n);
  return n;
};

// Punto del borde de la caja (centro c, tamaño t) en dirección a q, con un pequeño aire
function borde(c, t, q) {
  const dx = q[0] - c[0], dy = q[1] - c[1];
  const k = Math.min((t[0] / 2 + 5) / Math.abs(dx || 1e-6), (t[1] / 2 + 5) / Math.abs(dy || 1e-6));
  return [c[0] + dx * k, c[1] + dy * k];
}

export async function crearCiclo(contenedor) {
  const datos = await (await fetch(new URL("./ciclo.json", import.meta.url))).json();
  const vertical = window.matchMedia("(max-width: 760px)");

  function dibujar() {
    const d = datos.disposiciones[vertical.matches ? "alta" : "ancha"];
    const svg = crear("svg", { viewBox: `0 0 ${d.lienzo[0]} ${d.lienzo[1]}`, class: "ciclo-svg", role: "group", "aria-label": "Flujos de energía, agua, datos e hidrógeno del proyecto" });
    const defs = crear("defs", {}, svg);
    for (const [id, tipo] of Object.entries(datos.tipos)) {
      const m = crear("marker", { id: `punta-${id}`, viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 11, markerHeight: 11, markerUnits: "userSpaceOnUse", orient: "auto" }, defs);
      crear("path", { d: "M0 0.8 10 5 0 9.2z", fill: tipo.color }, m);
    }
    const tam = (n) => (n.centro ? d.centro : d.caja);
    const porId = Object.fromEntries(datos.nodos.map((n) => [n.id, n]));
    const flujos = datos.flujos.map((f) => {
      const a = d.posiciones[f.de], b = d.posiciones[f.a];
      const dx = b[0] - a[0], dy = b[1] - a[1], largo = Math.hypot(dx, dy);
      const curva = d.curvas[`${f.de}>${f.a}`] || 0;
      const c = [(a[0] + b[0]) / 2 - (dy / largo) * curva, (a[1] + b[1]) / 2 + (dx / largo) * curva];
      const p = borde(a, tam(porId[f.de]), c), q = borde(b, tam(porId[f.a]), c);
      const nodo = crear("path", { d: `M${p} Q${c} ${q}`, class: `ciclo-flujo f-${f.tipo}`, stroke: datos.tipos[f.tipo].color, "marker-end": `url(#punta-${f.tipo})` }, svg);
      return { ...f, nodo };
    });

    const cajas = datos.nodos.map((n) => {
      const [x, y] = d.posiciones[n.id], [w, h] = tam(n);
      const g = crear("g", { class: `ciclo-nodo${n.centro ? " centro" : ""}`, transform: `translate(${x} ${y})`, tabindex: 0, "aria-label": `${n.titulo}: ${n.detalle}` }, svg);
      const dentro = crear("g", { class: "ciclo-caja" }, g);
      crear("rect", { x: -w / 2, y: -h / 2, width: w, height: h }, dentro);
      const icono = crear("g", { class: "ciclo-icono", transform: `translate(-13 ${-h / 2 + 10}) scale(1.08)` }, dentro);
      icono.innerHTML = ICONOS[n.icono];
      crear("text", { class: "ciclo-titulo", y: h / 2 - 28, "text-anchor": "middle" }, dentro).textContent = n.titulo;
      crear("text", { class: "ciclo-detalle", y: h / 2 - 11, "text-anchor": "middle" }, dentro).textContent = n.detalle;
      return { n, g };
    });

    // Al señalar un nodo quedan solo sus flujos
    const enfocar = (id) => {
      svg.classList.toggle("enfocado", Boolean(id));
      const vecinos = new Set([id]);
      for (const f of flujos) {
        const si = f.de === id || f.a === id;
        f.nodo.classList.toggle("si", si);
        if (si) vecinos.add(f.de).add(f.a);
      }
      cajas.forEach(({ n, g }) => g.classList.toggle("si", vecinos.has(n.id)));
    };
    for (const { n, g } of cajas) {
      g.addEventListener("pointerenter", () => enfocar(n.id));
      g.addEventListener("pointerleave", () => enfocar(null));
      g.addEventListener("focus", () => enfocar(n.id));
      g.addEventListener("blur", () => enfocar(null));
    }
    contenedor.replaceChildren(svg);
  }

  dibujar();
  vertical.addEventListener("change", dibujar);
}
