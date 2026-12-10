// peru.js — «Lo que cambia»: fertilizante hecho en el Perú, desde Chancay hasta las regiones
// que más lo necesitan. Mapa holográfico del Perú (fondo OSCURO) controlado por el scroll.
// Departamentos de la lámina 07 (Sheet07.astro), preparados en peru.json por herramientas/geodatos.mjs.
// Uso: const esc = await crearPeru(div, { reducido, movil });
//      esc.progreso(p); esc.redimensionar(); esc.activa(true|false); esc.destruir();
// Tiempos (n = floor(p·4)): 0 el mapa y Chancay · 1 sol y mar alimentan la planta ·
//                           2 arcos hacia las 10 regiones críticas · 3 el país completo, estable.
// Planteamiento («adonde podría llegar»): sin cifras ni textos dentro del 3D.
import * as THREE from 'three';

// ---------- utilidades ----------
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

const C = {
  plata: new THREE.Color('#d2d4d8'),
  cobalto: new THREE.Color('#0038ff'),
  cobalto2: new THREE.Color('#1c58ff'),
  luz: new THREE.Color('#5d86ff'),
  blanco: new THREE.Color('#ffffff'),
};

// ---------- material de línea luminosa (mismo lenguaje que domo.js) ----------
// aU: 0..1 a lo largo (dibujo progresivo con uDraw) · aD: distancia (pulsos que viajan con uTime)
const VS_LINEA = /* glsl */`
  attribute float aU; attribute float aD; varying float vU; varying float vD;
  void main(){ vU = aU; vD = aD; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FS_LINEA = /* glsl */`
  uniform vec3 uColor; uniform vec3 uPulseColor;
  uniform float uOpacity, uDraw, uTime, uFlow, uSpeed, uGap, uHead;
  varying float vU; varying float vD;
  void main(){
    if (vU > uDraw) discard;
    float cabeza = smoothstep(uDraw - 0.05, uDraw, vU) * step(uDraw, 0.995) * uHead;
    float f = fract(vD / uGap - uTime * uSpeed);
    float pulso = smoothstep(0.78, 1.0, f) * uFlow;
    float a = uOpacity + pulso + cabeza;
    gl_FragColor = vec4(mix(uColor, uPulseColor, clamp(pulso + cabeza, 0.0, 1.0)), a);
  }`;
function materialLinea({ color = C.cobalto2, pulso = C.blanco, opacity = 0.6, flow = 0, speed = 0.6, gap = 1, head = 0.9 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: color.clone() }, uPulseColor: { value: pulso.clone() },
      uOpacity: { value: opacity }, uDraw: { value: 1 }, uTime: { value: 0 },
      uFlow: { value: flow }, uSpeed: { value: speed }, uGap: { value: gap }, uHead: { value: head },
    },
    vertexShader: VS_LINEA, fragmentShader: FS_LINEA,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}
// Polilínea con aU / aD (THREE.Line)
function geoPolilinea(pts) {
  const pos = new Float32Array(pts.length * 3), aU = new Float32Array(pts.length), aD = new Float32Array(pts.length);
  let d = 0;
  for (let i = 0; i < pts.length; i++) { if (i > 0) d += pts[i].distanceTo(pts[i - 1]); pts[i].toArray(pos, i * 3); aD[i] = d; }
  for (let i = 0; i < pts.length; i++) aU[i] = d > 0 ? aD[i] / d : 0;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
  g.setAttribute('aD', new THREE.BufferAttribute(aD, 1));
  return g;
}
function texturaBrillo() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.22, 'rgba(120,160,255,0.6)');
  gr.addColorStop(0.55, 'rgba(28,88,255,0.16)'); gr.addColorStop(1, 'rgba(0,56,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export async function crearPeru(contenedor, opciones = {}) {
  const { reducido = false, movil = false } = opciones;
  const datos = await (await fetch(new URL('./peru.json', import.meta.url))).json();

  // ---------- renderer ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, movil ? 1.5 : 2));
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%', position: 'absolute', inset: '0' });
  if (getComputedStyle(contenedor).position === 'static') contenedor.style.position = 'relative';
  contenedor.appendChild(canvas);

  const escena = new THREE.Scene();
  const camara = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
  escena.add(new THREE.HemisphereLight(0x9fb4ff, 0x05081a, 1.6));
  const sol = new THREE.DirectionalLight(0xffffff, 1.1); sol.position.set(-4, 10, 6); escena.add(sol);

  const desechables = [];
  const reg = (x) => { desechables.push(x); return x; };
  const conTiempo = []; // materiales con uTime
  const mL = (o) => { const m = reg(materialLinea(o)); conTiempo.push(m); return m; };

  // ---------- coordenadas: SVG (x→este, y→sur) → mundo (X este, Z sur, Y arriba) ----------
  const [vbX, vbY, vbW, vbH] = datos.viewBox;
  const S = 10 / vbW;                                  // el país mide ~10 unidades de ancho
  const cx = vbX + vbW / 2, cy = vbY + vbH / 2;
  const X = (x) => (x - cx) * S, Z = (y) => (y - cy) * S;
  const ESP = 0.14;                                     // espesor de las losas
  const yTop = ESP + 0.004;
  const mundo = (x, y, h = yTop) => new THREE.Vector3(X(x), h, Z(y));
  const mapa = new THREE.Group(); escena.add(mapa);

  // ---------- rejilla de coordenadas (Mercator del SVG, cada 2°) ----------
  {
    const g = datos.georef; const [bx0, by0, bx1, by1] = g.caja; const E = g.extremos;
    const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    const sx = (lon) => bx0 + ((lon - E.lon0) / (E.lon1 - E.lon0)) * (bx1 - bx0);
    const sy = (lat) => by0 + ((merc(E.latN) - merc(lat)) / (merc(E.latN) - merc(E.latS))) * (by1 - by0);
    const pts = [];
    const lon0 = -84, lon1 = -66, lat0 = 2, lat1 = -20;
    for (let lon = lon0; lon <= lon1; lon += 2) pts.push(mundo(sx(lon), sy(lat0), -0.02), mundo(sx(lon), sy(lat1), -0.02));
    for (let lat = lat0; lat >= lat1; lat -= 2) pts.push(mundo(sx(lon0), sy(lat), -0.02), mundo(sx(lon1), sy(lat), -0.02));
    // se desvanece hacia los bordes para no invadir la columna de texto
    const m = reg(new THREE.ShaderMaterial({
      uniforms: { uColor: { value: C.cobalto2.clone() }, opacity: { value: 0 } },
      vertexShader: /* glsl */`varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`uniform vec3 uColor; uniform float opacity; varying vec2 vP;
        void main(){ float r = length(vP * vec2(1.25, 0.95)); gl_FragColor = vec4(uColor, opacity * (1.0 - smoothstep(3.6, 7.0, r))); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    var matRejilla = { set opacity(v) { m.uniforms.opacity.value = v; } };
    mapa.add(new THREE.LineSegments(reg(new THREE.BufferGeometry().setFromPoints(pts)), m));
  }

  // ---------- departamentos: losas finas extruidas + bordes de línea ----------
  const matLosa = reg(new THREE.MeshStandardMaterial({ color: 0x0b1442, metalness: 0.35, roughness: 0.5, transparent: true, opacity: 0, emissive: 0x050d33, emissiveIntensity: 1 }));
  const anillos = (d) => d.anillos.map((a) => { const v = []; for (let i = 0; i < a.length; i += 2) v.push([a[i], a[i + 1]]); return v; });
  const shapesDe = (d) => {
    const an = anillos(d); const huecos = d.huecos || an.map(() => false);
    const formas = an.filter((_, i) => !huecos[i]).map((a) => new THREE.Shape(a.map(([x, y]) => new THREE.Vector2(X(x), -Z(y)))));
    an.forEach((a, i) => { if (huecos[i]) formas[0]?.holes.push(new THREE.Path(a.map(([x, y]) => new THREE.Vector2(X(x), -Z(y))))); });
    return formas;
  };
  // Bordes superiores de todos los departamentos en una sola geometría.
  // aU combina norte→sur con el avance local: el mapa «se dibuja» de norte a sur.
  const bordeSup = [], bordeU = [], bordeInf = [];
  const yMin = vbY, yRango = vbH;
  const depto = {};
  for (const [id, d] of Object.entries(datos.deptos)) {
    const geo = reg(new THREE.ExtrudeGeometry(shapesDe(d), { depth: ESP, bevelEnabled: false, curveSegments: 1 }));
    geo.rotateX(-Math.PI / 2);
    const losa = new THREE.Mesh(geo, matLosa); mapa.add(losa);
    for (const a of anillos(d)) {
      let largo = 0; for (let i = 1; i < a.length; i++) largo += Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]);
      let acc = 0;
      for (let i = 0; i < a.length; i++) {
        const j = (i + 1) % a.length; const [x0, y0] = a[i], [x1, y1] = a[j];
        const u0 = 0.7 * (y0 - yMin) / yRango + 0.3 * (acc / largo);
        acc += Math.hypot(x1 - x0, y1 - y0);
        const u1 = 0.7 * (y1 - yMin) / yRango + 0.3 * (acc / largo);
        bordeSup.push(X(x0), yTop, Z(y0), X(x1), yTop, Z(y1)); bordeU.push(u0, u1);
        bordeInf.push(X(x0), 0, Z(y0), X(x1), 0, Z(y1));
      }
    }
    depto[id] = { d, centro: mundo(d.centro[0], d.centro[1]) };
  }
  const gSup = reg(new THREE.BufferGeometry());
  gSup.setAttribute('position', new THREE.Float32BufferAttribute(bordeSup, 3));
  gSup.setAttribute('aU', new THREE.Float32BufferAttribute(bordeU, 1));
  gSup.setAttribute('aD', new THREE.Float32BufferAttribute(bordeU.map((u) => u * 40), 1));
  const matBorde = mL({ color: C.plata, pulso: C.luz, opacity: 0.0, gap: 3, speed: 0.12, head: 1.0 });
  mapa.add(new THREE.LineSegments(gSup, matBorde));
  const matBordeInf = reg(new THREE.LineBasicMaterial({ color: C.cobalto2, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  mapa.add(new THREE.LineSegments(reg(new THREE.BufferGeometry().setFromPoints(
    Array.from({ length: bordeInf.length / 3 }, (_, i) => new THREE.Vector3(bordeInf[i * 3], bordeInf[i * 3 + 1], bordeInf[i * 3 + 2])))), matBordeInf));

  // ---------- regiones críticas: relleno cobalto translúcido + contorno propio ----------
  const texBrillo = reg(texturaBrillo());
  const criticas = datos.criticas.map((id) => {
    const D = depto[id];
    const relleno = reg(new THREE.MeshBasicMaterial({ color: C.cobalto2, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    const gR = reg(new THREE.ShapeGeometry(shapesDe(D.d))); gR.rotateX(-Math.PI / 2); gR.translate(0, yTop + 0.003, 0);
    const mR = new THREE.Mesh(gR, relleno); mR.renderOrder = 2; mapa.add(mR);
    const contorno = mL({ color: C.luz, pulso: C.blanco, opacity: 0, gap: 0.6, speed: 0.5, head: 0 });
    for (const a of anillos(D.d)) { const pts = a.map(([x, y]) => mundo(x, y, yTop + 0.006)); pts.push(pts[0].clone()); mapa.add(new THREE.Line(reg(geoPolilinea(pts)), contorno)); }
    return { id, centro: D.centro, relleno, contorno };
  });

  // ---------- Chancay: punto cobalto con anillo ----------
  const pCh = mundo(datos.chancay[0], datos.chancay[1]);
  const brillo = (escala, color, op = 0) => {
    const s = new THREE.Sprite(reg(new THREE.SpriteMaterial({ map: texBrillo, color, transparent: true, opacity: op, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending })));
    s.scale.setScalar(escala); s.renderOrder = 5; return s;
  };
  const chNucleo = brillo(0.34, C.blanco); chNucleo.position.copy(pCh).setY(yTop + 0.06); mapa.add(chNucleo);
  const chHalo = brillo(1.5, C.cobalto2); chHalo.position.copy(chNucleo.position); mapa.add(chHalo);
  const circulo = (r, n = 72) => { const p = []; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; p.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); } return p; };
  const geoAro = reg(geoPolilinea(circulo(1)));
  const matAroCh = mL({ color: C.luz, opacity: 0, head: 0 });
  const aroCh = new THREE.Line(geoAro, matAroCh); aroCh.position.copy(pCh).setY(yTop + 0.01); aroCh.scale.setScalar(0.2); mapa.add(aroCh);
  // pulsos de energía: anillos que se abren desde la planta
  const anillosE = [0, 1, 2, 3].map(() => {
    const m = reg(materialLinea({ color: C.cobalto2, opacity: 0, head: 0 }));
    const l = new THREE.Line(geoAro, m); l.position.copy(aroCh.position); mapa.add(l); return l;
  });
  // el sol (rayos que bajan) y el mar (líneas que llegan desde el oeste) alimentan la planta
  const matSol = mL({ color: C.plata, pulso: C.blanco, opacity: 0, gap: 0.55, speed: 1.1, flow: 0, head: 0 });
  const matMar = mL({ color: C.cobalto2, pulso: C.blanco, opacity: 0, gap: 0.45, speed: 0.9, flow: 0, head: 0 });
  const trazosE = [];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.4; const r = 0.12;
    const fin = pCh.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.05, Math.sin(a) * r));
    const ini = fin.clone().add(new THREE.Vector3(-0.35 + k * 0.12, 2.4, -0.3 + k * 0.05));
    const pts = [ini, fin]; mapa.add(new THREE.Line(reg(geoPolilinea(pts)), matSol)); trazosE.push(pts);
  }
  for (let k = 0; k < 4; k++) {
    const dz = (k - 1.5) * 0.16;
    const pts = []; const largo = 2.6;
    for (let i = 0; i <= 40; i++) { const u = i / 40; pts.push(new THREE.Vector3(pCh.x - largo * (1 - u), yTop * 0.5 + 0.02 * Math.sin(u * 18 + k), pCh.z + dz * (1 - u) * 1.6 + dz * 0.15)); }
    mapa.add(new THREE.Line(reg(geoPolilinea(pts)), matMar)); trazosE.push(pts);
  }

  // ---------- arcos elevados de Chancay a cada región crítica ----------
  const arcos = criticas.map((c) => {
    const a = pCh.clone().setY(yTop + 0.02), b = c.centro.clone().setY(yTop + 0.02);
    const dist = a.distanceTo(b); const h = 0.35 + dist * 0.32;
    const n = movil ? 48 : 90; const pts = [];
    for (let i = 0; i <= n; i++) { const u = i / n; pts.push(a.clone().lerp(b, u).setY(a.y + h * Math.sin(Math.PI * u))); }
    const mat = mL({ color: C.cobalto2, pulso: C.blanco, opacity: 0, gap: 0.9, speed: 0.8, flow: 0, head: 1.2 });
    mapa.add(new THREE.Line(reg(geoPolilinea(pts)), mat));
    const aro = new THREE.Line(geoAro, mL({ color: C.luz, opacity: 0, head: 0 })); aro.position.copy(b).setY(yTop + 0.012); mapa.add(aro);
    const punto = brillo(0.5, C.cobalto2); punto.position.copy(b).setY(yTop + 0.05); mapa.add(punto);
    return { c, pts, mat, dist, aro, punto };
  });
  // orden de llegada: de la más cercana a la más lejana
  [...arcos].sort((a, b) => a.dist - b.dist).forEach((a, i) => { a.ini = 0.505 + i * 0.016; });

  // ---------- pulsos gruesos (puntos aditivos) sobre arcos y líneas de energía ----------
  const matsPix = [];
  const pulsosPuntos = (trazos, paso, gap, speed, tam, col) => {
    const P3 = [], U = [], Dd = [], Id = [];
    trazos.forEach((pts, k) => {
      let total = 0; for (let i = 1; i < pts.length; i++) total += pts[i].distanceTo(pts[i - 1]);
      let d = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], l = a.distanceTo(b);
        for (let s = 0; s < l; s += paso) { const q = a.clone().lerp(b, s / l); P3.push(q.x, q.y, q.z); U.push((d + s) / total); Dd.push(d + s); Id.push(k); }
        d += l;
      }
    });
    const g = reg(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(P3, 3));
    g.setAttribute('aU', new THREE.Float32BufferAttribute(U, 1));
    g.setAttribute('aD', new THREE.Float32BufferAttribute(Dd, 1));
    g.setAttribute('aId', new THREE.Float32BufferAttribute(Id, 1));
    const m = reg(new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uFlow: { value: 0 }, uGap: { value: gap }, uSpeed: { value: speed }, uTam: { value: tam }, uPix: { value: 1 }, uCol: { value: col }, uDraw: { value: new Array(12).fill(0) } },
      vertexShader: /* glsl */`
        attribute float aU; attribute float aD; attribute float aId;
        uniform float uTime, uFlow, uGap, uSpeed, uTam, uPix; uniform float uDraw[12]; varying float vA;
        void main(){
          float dib = uDraw[int(aId + 0.5)];
          float f = fract(aD / uGap - uTime * uSpeed);
          vA = smoothstep(0.80, 1.0, f) * uFlow * step(aU, dib);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = vA > 0.001 ? clamp(uTam * uPix * 60.0 / -mv.z, 2.0, 16.0) : 0.0;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uCol; varying float vA;
        void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d) * vA;
          gl_FragColor = vec4(mix(uCol, vec3(1.0), smoothstep(0.3, 0.0, d) * 0.85), a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    conTiempo.push(m); matsPix.push(m);
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; mapa.add(pts);
    return m;
  };
  const matPulsosArcos = pulsosPuntos(arcos.map((a) => a.pts), movil ? 0.05 : 0.03, 0.9, 0.8, 1.6, new THREE.Color(0.18, 0.42, 1.0));
  const matPulsosE = pulsosPuntos(trazosE, movil ? 0.04 : 0.025, 0.5, 1.0, 1.1, new THREE.Color(0.3, 0.5, 1.0));
  matPulsosE.uniforms.uDraw.value.fill(1);

  // ======================= cámara =======================
  // mira (centro), dir (desde dónde se mira) y radio de encuadre
  const centroPais = new THREE.Vector3(0.25, 0, 1.0);          // la perspectiva agranda el sur: se compensa
  const costa = pCh.clone().lerp(centroPais, 0.25);
  const DIR_A = new THREE.Vector3(0.22, 1.0, 0.92).normalize();
  const DIR_B = new THREE.Vector3(-0.18, 1.0, 0.75).normalize();
  const CLAVES = [
    { p: 0.0, mira: centroPais, dir: DIR_A, radio: 6.5 },
    { p: 0.2, mira: centroPais, dir: DIR_A, radio: 6.5 },
    { p: 0.34, mira: costa, dir: DIR_B, radio: 4.1 },
    { p: 0.46, mira: costa, dir: DIR_B, radio: 3.9 },
    { p: 0.58, mira: centroPais.clone().lerp(costa, 0.25), dir: DIR_A, radio: 6.5 },
    { p: 0.8, mira: centroPais, dir: DIR_A, radio: 6.7 },
    { p: 1.0, mira: centroPais, dir: DIR_A, radio: 6.7 },
  ];
  let ancho = 1, alto = 1;
  const mira = new THREE.Vector3(), dir = new THREE.Vector3();
  function colocarCamara(p, t) {
    let i = 0; while (i < CLAVES.length - 2 && p > CLAVES[i + 1].p) i++;
    const a = CLAVES[i], b = CLAVES[i + 1];
    const u = sm(0.1, 0.9, (p - a.p) / (b.p - a.p));
    mira.lerpVectors(a.mira, b.mira, u);
    dir.lerpVectors(a.dir, b.dir, u).normalize();
    let radio = mix(a.radio, b.radio, u);
    const asp0 = ancho / alto;
    if (asp0 < 0.8) radio += (6.5 - radio) * 0.55;          // en celular el acercamiento es más suave
    if (!reducido) { dir.x += Math.sin(t * 0.15) * 0.03; dir.normalize(); }
    const asp = ancho / alto; const vertical = asp < 0.8;
    const fw = vertical ? 1 : 0.6, fh = vertical ? 0.56 : 1;
    const tv = Math.tan(THREE.MathUtils.degToRad(camara.fov / 2));
    const medio = Math.min(Math.atan(tv * fh), Math.atan(tv * asp * fw));
    const d = radio / Math.sin(medio);
    camara.position.copy(mira).addScaledVector(dir, d);
    camara.lookAt(mira);
    if (vertical) camara.setViewOffset(ancho, alto, 0, alto * (0.5 - fh / 2) - alto * 0.01, ancho, alto);
    else camara.setViewOffset(ancho, alto, -ancho * (0.5 - fw / 2) + ancho * 0.02, 0, ancho, alto);
    camara.near = Math.max(0.1, d * 0.05); camara.far = d * 6; camara.updateProjectionMatrix();
    const pix = renderer.getPixelRatio() * Math.min(1.3, Math.max(0.7, Math.min(ancho * fw, alto * fh) / 640));
    for (const m of matsPix) m.uniforms.uPix.value = pix;
  }

  // ======================= actualización por p y tiempo =======================
  function actualizar(p, t) {
    colocarCamara(p, t);
    for (const m of conTiempo) m.uniforms.uTime.value = t;
    // 1 · el mapa se dibuja
    const dibujo = sm(0.0, 0.17, p);
    matBorde.uniforms.uDraw.value = dibujo >= 0.999 ? 1.01 : 0.02 + dibujo;
    matBorde.uniforms.uOpacity.value = 0.42 + 0.16 * sm(0.75, 0.9, p);
    matBorde.uniforms.uFlow.value = reducido ? 0 : 0.18 * sm(0.75, 0.9, p);
    matLosa.opacity = 0.88 * sm(0.04, 0.18, p);
    matBordeInf.opacity = 0.18 * sm(0.04, 0.18, p);
    matRejilla.opacity = 0.1 * sm(0.0, 0.12, p);
    // Chancay se enciende
    const ch = sm(0.12, 0.2, p);
    const latido = reducido ? 0.5 : 0.5 + 0.5 * Math.sin(t * 2.6);
    chNucleo.material.opacity = ch;
    chNucleo.scale.setScalar(0.3 + 0.06 * latido * sm(0.7, 0.85, p) + 0.04 * latido);
    chHalo.material.opacity = ch * (0.55 + 0.25 * latido);
    chHalo.scale.setScalar(1.2 + 0.3 * latido);
    matAroCh.uniforms.uOpacity.value = 0.85 * ch;
    aroCh.scale.setScalar(0.16 + 0.04 * latido * ch);
    // 2 · sol y mar: anillos de energía y líneas que llegan a la planta
    const energia = sm(0.26, 0.34, p);
    const energiaRest = mix(energia, 0.35, sm(0.52, 0.62, p));         // queda latiendo, más suave
    matSol.uniforms.uOpacity.value = 0.16 * energia * (1 - sm(0.5, 0.6, p));
    matMar.uniforms.uOpacity.value = 0.22 * energia * (1 - sm(0.5, 0.6, p));
    matSol.uniforms.uFlow.value = matMar.uniforms.uFlow.value = reducido ? 0.5 * energia : energia * (1 - sm(0.5, 0.6, p));
    matPulsosE.uniforms.uFlow.value = reducido ? 0 : energia * (1 - sm(0.5, 0.6, p));
    anillosE.forEach((l, k) => {
      const f = reducido ? (k + 0.6) / 4.2 : (t * 0.35 + k / 4) % 1;
      l.scale.setScalar(0.18 + 1.25 * f);
      l.material.uniforms.uOpacity.value = Math.max(energiaRest, 0.25 * ch) * (1 - f) * 0.9;
    });
    // 3 · arcos de Chancay a las regiones; cada región se ilumina cuando su arco llega
    const flujo = sm(0.55, 0.62, p);
    arcos.forEach((a, i) => {
      const dib = sm(a.ini, a.ini + 0.06, p);
      a.mat.uniforms.uDraw.value = dib >= 0.999 ? 1.01 : dib;
      a.mat.uniforms.uOpacity.value = dib > 0 ? mix(0.5, 0.36, sm(0.8, 0.95, p)) : 0;
      a.mat.uniforms.uFlow.value = reducido ? 0.6 * flujo : flujo;
      matPulsosArcos.uniforms.uDraw.value[i] = dib;
      const llega = sm(a.ini + 0.05, a.ini + 0.075, p);
      a.c.relleno.opacity = 0.34 * llega * (reducido ? 1 : 0.9 + 0.1 * Math.sin(t * 1.5 + i));
      a.c.contorno.uniforms.uOpacity.value = 0.75 * llega;
      a.aro.material.uniforms.uOpacity.value = 0.7 * llega;
      a.aro.scale.setScalar(0.1 + 0.05 * llega + (reducido ? 0 : 0.02 * Math.sin(t * 2 + i)));
      a.punto.material.opacity = 0.75 * llega;
    });
    matPulsosArcos.uniforms.uFlow.value = reducido ? 0 : flujo;
  }

  // ======================= ciclo de vida =======================
  let pObj = 0, pAct = 0, tiempo = 0, activo = false, raf = 0, ultimo = 0, vivo = true;
  function dibujar() { actualizar(pAct, tiempo); renderer.render(escena, camara); }
  function bucle(ms) {
    if (!activo || !vivo) return;
    const dt = Math.min(0.05, ultimo ? (ms - ultimo) / 1000 : 0.016); ultimo = ms;
    tiempo += dt; pAct += (pObj - pAct) * Math.min(1, dt * 7);
    if (Math.abs(pObj - pAct) < 1e-4) pAct = pObj;
    dibujar(); raf = requestAnimationFrame(bucle);
  }
  function redimensionar() {
    const r = contenedor.getBoundingClientRect();
    ancho = Math.max(1, Math.round(r.width)); alto = Math.max(1, Math.round(r.height));
    renderer.setSize(ancho, alto, false); camara.aspect = ancho / alto;
    dibujar();
  }
  const ro = new ResizeObserver(() => redimensionar()); ro.observe(contenedor);
  if (reducido) tiempo = 1.2;
  redimensionar();

  return {
    progreso(p) {
      pObj = clamp(+p || 0, 0, 1);
      if (reducido || !activo) { pAct = pObj; dibujar(); }
    },
    redimensionar,
    activa(on) {
      on = !!on && vivo;
      if (reducido) { activo = on; if (on) dibujar(); return; }
      if (on === activo) return;
      activo = on; cancelAnimationFrame(raf); ultimo = 0;
      if (on) raf = requestAnimationFrame(bucle);
    },
    destruir() {
      vivo = false; activo = false; cancelAnimationFrame(raf); ro.disconnect();
      for (const x of desechables) x.dispose?.();
      renderer.dispose(); renderer.forceContextLoss?.(); canvas.remove();
    },
    // solo para pruebas: salta sin suavizado
    _saltar(p) { pObj = pAct = clamp(+p || 0, 0, 1); dibujar(); },
  };
}
