// proceso.js — «Del agua al campo»: agua → electrólisis → hidrógeno verde → fertilizante.
// Escena Three.js controlada por el scroll (p de 0 a 1). Los datos viven en proceso.json.
// Uso: const esc = await crearProceso(div, { reducido, movil });
//      esc.progreso(p); esc.redimensionar(); esc.activa(true|false); esc.destruir();
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ---------- utilidades ----------
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
// Generador pseudoaleatorio determinista (misma escena en cada carga).
function azar(semilla = 7) { let s = semilla >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export async function crearProceso(contenedor, opciones = {}) {
  const { reducido = false, movil = false } = opciones;
  const datos = await (await fetch(new URL('./proceso.json', import.meta.url))).json();
  const C = datos.colores;
  const rnd = azar(11);

  // ---------- renderer ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  const dprMax = movil ? 1.5 : 2;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprMax));
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%', position: 'absolute', inset: '0' });
  if (getComputedStyle(contenedor).position === 'static') contenedor.style.position = 'relative';
  contenedor.appendChild(canvas);

  const escena = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const entorno = new RoomEnvironment();
  const envTex = pmrem.fromScene(entorno, 0.04).texture;
  escena.environment = envTex;
  entorno.traverse?.((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
  pmrem.dispose();

  escena.add(new THREE.HemisphereLight(0xffffff, 0xdfe3ea, 0.6));
  const sol = new THREE.DirectionalLight(0xffffff, 1.4);
  sol.position.set(4, 10, 6);
  escena.add(sol);

  const camara = new THREE.PerspectiveCamera(datos.camara.fov, 1, 0.1, 200);

  // ---------- materiales ----------
  const desechables = [];
  const reg = (x) => { desechables.push(x); return x; };
  const M = {
    cromo: reg(new THREE.MeshPhysicalMaterial({ color: C.cromo, metalness: 1, roughness: 0.16, envMapIntensity: 1.2 })),
    cromoMate: reg(new THREE.MeshPhysicalMaterial({ color: C.cromo, metalness: 0.85, roughness: 0.38 })),
    negro: reg(new THREE.MeshPhysicalMaterial({ color: C.negro, metalness: 0.4, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.15 })),
    cobalto: reg(new THREE.MeshPhysicalMaterial({ color: C.cobalto, metalness: 0.15, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 })),
    cobalto2: reg(new THREE.MeshPhysicalMaterial({ color: C.cobalto2, metalness: 0.1, roughness: 0.3, clearcoat: 0.8 })),
    vidrio: reg(new THREE.MeshPhysicalMaterial({ color: C.vidrio, metalness: 0, roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 })),
    agua: reg(new THREE.MeshPhysicalMaterial({ color: C.agua, metalness: 0, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.3, depthWrite: false, envMapIntensity: 1.5 })),
    aguaGota: reg(new THREE.MeshPhysicalMaterial({ color: C.aguaClara, metalness: 0, roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 2.0 })),
    aguaTubo: reg(new THREE.MeshPhysicalMaterial({ color: C.cobalto2, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.5, depthWrite: false })),
    llenoH2: reg(new THREE.MeshPhysicalMaterial({ color: C.cobalto2, roughness: 0.1, transparent: true, opacity: 0, depthWrite: false })),
    membrana: reg(new THREE.MeshPhysicalMaterial({ color: C.cobalto2, roughness: 0.4, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide })),
    gasH2: reg(new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.15, transparent: true, opacity: 0.85, clearcoat: 1 })),
    gasO2: reg(new THREE.MeshPhysicalMaterial({ color: C.burbujaO2, roughness: 0.15, transparent: true, opacity: 0.85, clearcoat: 1 })),
    suelo: reg(new THREE.MeshPhysicalMaterial({ color: C.suelo, roughness: 0.7, metalness: 0.05 })),
    losa: reg(new THREE.MeshPhysicalMaterial({ color: C.losa, roughness: 0.5, clearcoat: 0.3 })),
    pulso: reg(new THREE.MeshBasicMaterial({ color: C.cobalto2 })),
    linea: reg(new THREE.LineBasicMaterial({ color: C.negro, transparent: true, opacity: 0.35 })),
    lineaFina: reg(new THREE.LineBasicMaterial({ color: C.negro, transparent: true, opacity: 0.16 })),
    lineaCobalto: reg(new THREE.LineBasicMaterial({ color: C.cobalto, transparent: true, opacity: 0.55 })),
  };
  const atomoMat = {
    H: reg(new THREE.MeshPhysicalMaterial({ color: C.atomoH, roughness: 0.18, clearcoat: 1, metalness: 0 })),
    O: reg(new THREE.MeshPhysicalMaterial({ color: C.atomoO, roughness: 0.18, clearcoat: 1, metalness: 0.1 })),
    N: reg(new THREE.MeshPhysicalMaterial({ color: C.atomoN, roughness: 0.22, clearcoat: 1, metalness: 0.35 })),
  };
  const geoAtomo = reg(new THREE.SphereGeometry(1, 18, 14));
  const geoBurbuja = reg(new THREE.SphereGeometry(1, 12, 9));

  // Sombra de contacto falsa: degradado radial generado en canvas (sin texturas externas).
  const texSombra = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(3,4,8,0.55)'); gr.addColorStop(0.45, 'rgba(3,4,8,0.22)'); gr.addColorStop(1, 'rgba(3,4,8,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return reg(t);
  })();
  const matSombra = reg(new THREE.MeshBasicMaterial({ map: texSombra, transparent: true, depthWrite: false, opacity: 0.6 }));
  const geoPlano = reg(new THREE.PlaneGeometry(1, 1));
  function sombra(x, z, sx, sz, op = 0.6) {
    const m = new THREE.Mesh(geoPlano, op === 0.6 ? matSombra : reg(matSombra.clone()));
    m.material.opacity = op; m.rotation.x = -Math.PI / 2; m.position.set(x, 0.003, z); m.scale.set(sx, sz, 1); m.renderOrder = -1;
    escena.add(m); return m;
  }
  function malla(geo, mat, x = 0, y = 0, z = 0, padre = escena) {
    reg(geo); const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); padre.add(m); return m;
  }
  function aristas(geo, mat, x, y, z) {
    const l = new THREE.LineSegments(reg(new THREE.EdgesGeometry(geo, 20)), mat); l.position.set(x, y, z); escena.add(l); return l;
  }
  function curva(puntos) { return new THREE.CatmullRomCurve3(puntos.map(v3), false, 'centripetal', 0.5); }
  function tuberia(cv, r = datos.tuberias.radio, segs = 80) {
    const tubo = malla(new THREE.TubeGeometry(cv, segs, r, 14, false), M.vidrio);
    // bridas de cromo en los extremos y cada tramo
    const n = Math.max(2, Math.round(cv.getLength() / 1.6));
    for (let i = 0; i <= n; i++) {
      const u = i / n; const p = cv.getPointAt(u); const t = cv.getTangentAt(u);
      const anillo = malla(new THREE.TorusGeometry(r * 1.08, r * 0.22, 8, 24), M.cromo, p.x, p.y, p.z);
      anillo.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), t);
    }
    return tubo;
  }

  // ---------- sistema de moléculas instanciadas ----------
  const mTmp = new THREE.Matrix4(), aTmp = new THREE.Matrix4(), oTmp = new THREE.Matrix4();
  const qTmp = new THREE.Quaternion(), eTmp = new THREE.Euler(), sTmp = new THREE.Vector3(), pTmp = new THREE.Vector3();
  class Moleculas {
    constructor(tipo, n) {
      this.n = n; this.plantilla = datos.moleculas[tipo]; this.mallas = {}; this.indices = [];
      const cuenta = {};
      for (const [el] of this.plantilla) cuenta[el] = (cuenta[el] || 0) + 1;
      for (const el in cuenta) {
        const im = new THREE.InstancedMesh(geoAtomo, atomoMat[el], n * cuenta[el]);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; escena.add(im);
        this.mallas[el] = { im, k: cuenta[el] };
      }
      // índice local de cada átomo dentro de su malla de elemento
      const c2 = {}; for (const [el] of this.plantilla) { this.indices.push(c2[el] || 0); c2[el] = (c2[el] || 0) + 1; }
    }
    poner(i, pos, rx, ry, rz, s) {
      eTmp.set(rx, ry, rz); qTmp.setFromEuler(eTmp); sTmp.setScalar(Math.max(s, 1e-5));
      mTmp.compose(pos, qTmp, sTmp);
      this.plantilla.forEach(([el, x, y, z, r], j) => {
        aTmp.makeScale(r, r, r).setPosition(x, y, z);
        oTmp.multiplyMatrices(mTmp, aTmp);
        const mm = this.mallas[el]; mm.im.setMatrixAt(i * mm.k + this.indices[j], oTmp);
      });
    }
    ocultar(i) { this.poner(i, pTmp.set(0, -50, 0), 0, 0, 0, 0); }
    listo() { for (const el in this.mallas) this.mallas[el].im.instanceMatrix.needsUpdate = true; }
  }
  function instancias(geo, mat, n) {
    const im = new THREE.InstancedMesh(geo, mat, n); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; escena.add(im); return im;
  }
  function ponerInst(im, i, x, y, z, s, sy = s, sz = s, rx = 0, ry = 0, rz = 0) {
    eTmp.set(rx, ry, rz); qTmp.setFromEuler(eTmp); sTmp.set(Math.max(s, 1e-5), Math.max(sy, 1e-5), Math.max(sz, 1e-5));
    mTmp.compose(pTmp.set(x, y, z), qTmp, sTmp); im.setMatrixAt(i, mTmp);
  }
  const aleatorioEnEsfera = (r) => { let x, y, z; do { x = rnd() * 2 - 1; y = rnd() * 2 - 1; z = rnd() * 2 - 1; } while (x * x + y * y + z * z > 1); return new THREE.Vector3(x * r, y * r, z * r); };

  // ---------- líneas técnicas de piso ----------
  {
    const pts = [new THREE.Vector3(-2.5, 0.002, 2.2), new THREE.Vector3(28, 0.002, 2.2)];
    for (const e of datos.etapas) { const x = e.camara.mira[0]; pts.push(new THREE.Vector3(x, 0.002, 2.05), new THREE.Vector3(x, 0.002, 2.35)); }
    escena.add(new THREE.LineSegments(reg(new THREE.BufferGeometry().setFromPoints(pts)), M.lineaFina));
  }

  // ======================= 1. AGUA =======================
  const A = datos.agua; const cA = v3(A.centro);
  {
    // gota: perfil de revolución con punta superior
    const perfil = [];
    for (let i = 0; i <= 48; i++) {
      const th = (i / 48) * Math.PI; const k = Math.max(0, (th - Math.PI / 2) / (Math.PI / 2));
      perfil.push(new THREE.Vector2(Math.sin(th) * A.radio * (1 - 0.08 * k), -Math.cos(th) * A.radio * (1 + 0.85 * Math.pow(k, 1.6))));
    }
    const gota = malla(new THREE.LatheGeometry(perfil, 64), M.aguaGota, cA.x, cA.y, cA.z);
    gota.renderOrder = 2;
    const brillo = malla(new THREE.LatheGeometry(perfil, 64), M.vidrio, cA.x, cA.y, cA.z); brillo.scale.setScalar(1.015); brillo.renderOrder = 3;
    // anillo técnico de base
    const base = malla(new THREE.TorusGeometry(A.radio * 0.78, 0.012, 6, 96), M.cobalto, cA.x, 0.01, cA.z); base.rotation.x = Math.PI / 2;
    sombra(cA.x, cA.z, A.radio * 3.2, A.radio * 2.2);
  }
  const curvaAgua = curva(datos.tuberias.agua); tuberia(curvaAgua);
  const molAgua = new Moleculas('H2O', A.moleculas);
  const agua0 = Array.from({ length: A.moleculas }, () => { const v = aleatorioEnEsfera(A.radio * 0.72); v.y *= 1.1; return { pos: v.add(cA), r: [rnd() * 6, rnd() * 6, rnd() * 6], f: rnd() * 6.28 }; });
  // las que salen primero son las más cercanas a la salida
  const salidaA = curvaAgua.getPointAt(0);
  agua0.sort((a, b) => a.pos.distanceTo(salidaA) - b.pos.distanceTo(salidaA));

  // ======================= 2. ELECTRÓLISIS =======================
  const E = datos.electrolisis; const ce = E.celda; const ex = E.centro[0];
  const yAgua = ce.base + ce.nivelAgua;
  {
    const gC = new THREE.BoxGeometry(ce.ancho, ce.alto, ce.fondo);
    const tanque = malla(gC, M.vidrio, ex, ce.base + ce.alto / 2, 0); tanque.renderOrder = 3;
    aristas(gC, M.linea, ex, ce.base + ce.alto / 2, 0);
    const liquido = malla(new THREE.BoxGeometry(ce.ancho - 0.04, ce.nivelAgua, ce.fondo - 0.04), M.agua, ex, ce.base + ce.nivelAgua / 2, 0); liquido.renderOrder = 1;
    malla(new THREE.BoxGeometry(ce.ancho + 0.16, 0.2, ce.fondo + 0.16), M.negro, ex, 0.1, 0);
    malla(new THREE.BoxGeometry(ce.ancho + 0.1, 0.06, ce.fondo + 0.1), M.cromo, ex, ce.base + ce.alto + 0.03, 0);
    // membrana con retícula
    const gm = new THREE.BoxGeometry(0.03, ce.nivelAgua - 0.1, ce.fondo - 0.12);
    malla(gm, M.membrana, E.membranaX, ce.base + ce.nivelAgua / 2, 0).renderOrder = 2;
    const ret = []; const hM = ce.nivelAgua - 0.1, fM = ce.fondo - 0.12;
    for (let i = 0; i <= 8; i++) { const y = ce.base + 0.05 + (hM * i) / 8; ret.push(new THREE.Vector3(E.membranaX + 0.02, y, -fM / 2), new THREE.Vector3(E.membranaX + 0.02, y, fM / 2)); }
    for (let i = 0; i <= 6; i++) { const z = -fM / 2 + (fM * i) / 6; ret.push(new THREE.Vector3(E.membranaX + 0.02, ce.base + 0.05, z), new THREE.Vector3(E.membranaX + 0.02, ce.base + 0.05 + hM, z)); }
    escena.add(new THREE.LineSegments(reg(new THREE.BufferGeometry().setFromPoints(ret)), M.lineaCobalto));
    // electrodos: cátodo (−) negro, ánodo (+) cromo, con bornes
    for (const [x, mat, tapa] of [[E.catodoX, M.negro, M.negro], [E.anodoX, M.cromo, M.cobalto]]) {
      malla(new THREE.BoxGeometry(0.07, 1.75, ce.fondo - 0.35), mat, x, ce.base + 0.15 + 1.75 / 2, 0);
      malla(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 12), M.cromo, x, ce.base + ce.alto + 0.1, 0.45);
      malla(new THREE.CylinderGeometry(0.09, 0.09, 0.1, 20), tapa, x, ce.base + ce.alto + 0.38, 0.45);
    }
    sombra(ex, 0, ce.ancho * 1.9, ce.fondo * 2.4);
  }
  // Tubos colectores (tipo Hofmann): el gas se acumula arriba y desplaza el agua.
  const T = E.tubos;
  const tubosGas = [];
  for (const [x, mat] of [[E.catodoX, M.gasH2], [E.anodoX, M.gasO2]]) {
    const g = new THREE.CylinderGeometry(T.radio, T.radio, T.alto, 28, 1, true);
    malla(g, M.vidrio, x, T.base + T.alto / 2, 0).renderOrder = 3;
    malla(new THREE.TorusGeometry(T.radio, 0.025, 8, 28), M.cromo, x, T.base, 0).rotation.x = Math.PI / 2;
    malla(new THREE.CylinderGeometry(T.radio * 1.05, T.radio * 1.05, 0.12, 28), M.cromo, x, T.base + T.alto + 0.06, 0);
    const aguaT = malla(new THREE.CylinderGeometry(T.radio * 0.92, T.radio * 0.92, 1, 24), M.aguaTubo, x, 0, 0);
    const gas = malla(new THREE.CylinderGeometry(T.radio * 0.92, T.radio * 0.92, 1, 24), mat, x, 0, 0);
    tubosGas.push({ aguaT, gas });
  }
  // válvula de O2 (venteo)
  malla(new THREE.CylinderGeometry(0.06, 0.06, 0.35, 12), M.cromo, E.anodoX, T.base + T.alto + 0.28, 0);
  malla(new THREE.SphereGeometry(0.1, 16, 12), M.cobalto, E.anodoX, T.base + T.alto + 0.48, 0);

  // Burbujas: mismo tamaño; en el cátodo el doble de burbujas → doble volumen de H2.
  const nO2 = E.burbujasO2, nH2 = E.burbujasO2 * E.relacionH2O2;
  const burH2 = instancias(geoBurbuja, M.gasH2, nH2), burO2 = instancias(geoBurbuja, M.gasO2, nO2);
  const semH2 = Array.from({ length: nH2 }, () => [rnd(), rnd(), rnd(), 0.6 + rnd() * 0.5]);
  const semO2 = Array.from({ length: nO2 }, () => [rnd(), rnd(), rnd(), 0.6 + rnd() * 0.5]);
  // moléculas de agua suspendidas en la celda
  const molCelda = new Moleculas('H2O', E.moleculasAgua);
  const celda0 = Array.from({ length: E.moleculasAgua }, (_, i) => ({
    pos: new THREE.Vector3(ex - ce.ancho / 2 + 0.25 + rnd() * (ce.ancho - 0.5), ce.base + 0.3 + rnd() * (ce.nivelAgua - 0.6), -0.4 + rnd() * 0.8),
    r: [rnd() * 6, rnd() * 6, rnd() * 6], f: rnd() * 6.28,
  }));

  // Fuente 1: panel solar
  const PS = E.panelSolar; const pps = v3(PS.pos);
  const texPanel = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 160; const g = c.getContext('2d');
    g.fillStyle = '#060a1c'; g.fillRect(0, 0, 256, 160);
    const cols = 8, fil = 5;
    for (let i = 0; i < cols; i++) for (let j = 0; j < fil; j++) {
      const x = 4 + i * 31, y = 4 + j * 31; const gr = g.createLinearGradient(x, y, x + 28, y + 28);
      gr.addColorStop(0, '#1c58ff'); gr.addColorStop(1, '#0a1f8f'); g.fillStyle = gr; g.fillRect(x, y, 28, 28);
      g.strokeStyle = 'rgba(210,212,216,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + 14, y); g.lineTo(x + 14, y + 28); g.stroke();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return reg(t);
  })();
  const panel = new THREE.Group(); panel.position.set(pps.x, PS.alto, pps.z); escena.add(panel);
  panel.rotation.x = THREE.MathUtils.degToRad(PS.inclinacion); // cara hacia el frente (cámara)
  malla(new THREE.BoxGeometry(PS.ancho + 0.08, 0.06, PS.fondo + 0.08), M.cromo, 0, -0.02, 0, panel);
  const cara = malla(new THREE.PlaneGeometry(PS.ancho, PS.fondo), reg(new THREE.MeshPhysicalMaterial({ map: texPanel, roughness: 0.15, clearcoat: 1, metalness: 0.2 })), 0, 0.015, 0, panel);
  cara.rotation.x = -Math.PI / 2;
  malla(new THREE.CylinderGeometry(0.04, 0.05, PS.alto, 12), M.cromo, pps.x, PS.alto / 2, pps.z);
  malla(new THREE.BoxGeometry(0.22, 0.14, 0.14), M.negro, pps.x + 0.25, PS.alto * 0.45, pps.z); // caja de conexión
  sombra(pps.x, pps.z + 0.1, PS.ancho * 1.6, PS.fondo * 1.6, 0.45);

  // Fuente 2: columna de agua oscilante (ola → aire → turbina)
  const CO = E.columnaOscilante; const pco = v3(CO.pos);
  const [pl, ph, pf] = CO.piscina;
  const gPis = new THREE.BoxGeometry(pl, ph, pf);
  malla(gPis, M.vidrio, pco.x, ph / 2, pco.z).renderOrder = 3; aristas(gPis, M.lineaFina, pco.x, ph / 2, pco.z);
  const gOla = reg(new THREE.PlaneGeometry(pl - 0.04, pf - 0.04, 36, 6)); gOla.rotateX(-Math.PI / 2);
  const olaBase = gOla.attributes.position.array.slice();
  const ola = malla(gOla, reg(new THREE.MeshPhysicalMaterial({ color: C.agua, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false })), pco.x, ph * 0.72, pco.z);
  const cuerpoPis = malla(new THREE.BoxGeometry(pl - 0.04, 1, pf - 0.04), M.agua, pco.x, 0, pco.z);
  const colX = pco.x + pl * 0.22;
  malla(new THREE.CylinderGeometry(CO.radio, CO.radio, CO.alto, 32, 1, true), M.vidrio, colX, CO.alto / 2 + 0.15, pco.z).renderOrder = 3;
  aristas(new THREE.CylinderGeometry(CO.radio, CO.radio, CO.alto, 16, 1, true), M.lineaFina, colX, CO.alto / 2 + 0.15, pco.z);
  const aguaCol = malla(new THREE.CylinderGeometry(CO.radio * 0.93, CO.radio * 0.93, 1, 28), M.agua, colX, 0, pco.z);
  const yTurb = CO.alto + 0.3;
  malla(new THREE.CylinderGeometry(CO.radio * 0.75, CO.radio, 0.3, 28), M.cromo, colX, yTurb - 0.05, pco.z);
  const turbina = new THREE.Group(); turbina.position.set(colX, yTurb + 0.22, pco.z); escena.add(turbina);
  malla(new THREE.CylinderGeometry(0.08, 0.08, 0.16, 16), M.negro, 0, 0, 0, turbina);
  for (let i = 0; i < 5; i++) { const a = malla(new THREE.BoxGeometry(0.42, 0.03, 0.09), M.cobalto, 0, 0, 0, turbina); a.rotation.y = (i / 5) * Math.PI * 2; a.position.set(Math.cos(a.rotation.y) * 0.2, 0, -Math.sin(a.rotation.y) * 0.2); a.rotation.x = 0.35; }
  sombra(pco.x, pco.z, pl * 1.6, pf * 1.8, 0.5);

  // Cables con pulsos de corriente hacia los bornes
  const bornCat = new THREE.Vector3(E.catodoX, ce.base + ce.alto + 0.4, 0.45);
  const bornAn = new THREE.Vector3(E.anodoX, ce.base + ce.alto + 0.4, 0.45);
  const cables = [
    new THREE.CatmullRomCurve3([new THREE.Vector3(pps.x + 0.36, PS.alto * 0.45, pps.z), new THREE.Vector3(pps.x + 0.7, 0.06, pps.z + 0.4), new THREE.Vector3(5.2, 0.06, 0.9), new THREE.Vector3(5.35, 1.8, 0.9), new THREE.Vector3(5.7, 3.0, 0.6), bornCat]),
    new THREE.CatmullRomCurve3([new THREE.Vector3(colX, yTurb + 0.22, pco.z), new THREE.Vector3(colX - 0.2, yTurb + 0.5, pco.z + 0.3), new THREE.Vector3(9.0, 3.4, 0.1), new THREE.Vector3(8.3, 3.05, 0.45), bornAn]),
  ];
  for (const cv of cables) malla(new THREE.TubeGeometry(cv, 90, 0.022, 8, false), M.negro);
  const nPul = E.pulsosPorCable; const pulsos = instancias(geoBurbuja, M.pulso, nPul * cables.length);

  // ======================= 3. HIDRÓGENO VERDE =======================
  const H = datos.hidrogeno;
  const curvaH2 = curva(datos.tuberias.hidrogeno); tuberia(curvaH2, datos.tuberias.radio, 120);
  {
    const k = H.compresor; const largo = k.x[1] - k.x[0]; const cx = (k.x[0] + k.x[1]) / 2;
    const cuerpo = malla(new THREE.CylinderGeometry(k.radio, k.radio, largo, 40), M.cromo, cx, k.y, 0); cuerpo.rotation.z = Math.PI / 2;
    for (let i = 0; i <= 6; i++) { const r = malla(new THREE.TorusGeometry(k.radio * 1.02, 0.028, 8, 40), i % 3 === 0 ? M.negro : M.cromoMate, k.x[0] + 0.1 + (largo - 0.2) * i / 6, k.y, 0); r.rotation.y = Math.PI / 2; }
    malla(new THREE.BoxGeometry(largo * 0.7, 0.28, 0.7), M.negro, cx, 0.14, 0);
    malla(new THREE.CylinderGeometry(0.06, 0.06, k.y - 0.28, 10), M.cromo, cx, 0.28 + (k.y - 0.28) / 2 - k.radio / 2, 0);
    sombra(cx, 0, largo * 1.6, 1.4, 0.5);
  }
  // tanque esférico
  const ES = H.esfera; const pes = v3(ES.pos);
  malla(new THREE.SphereGeometry(ES.radio, 48, 32), M.vidrio, pes.x, pes.y, pes.z).renderOrder = 3;
  malla(new THREE.TorusGeometry(ES.radio * 1.005, 0.035, 10, 64), M.cromo, pes.x, pes.y, pes.z).rotation.x = Math.PI / 2;
  malla(new THREE.TorusGeometry(ES.radio * 1.005, 0.015, 8, 64), M.cromoMate, pes.x, pes.y, pes.z);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; malla(new THREE.CylinderGeometry(0.045, 0.045, pes.y, 12), M.cromo, pes.x + Math.cos(a) * ES.radio * 0.92, pes.y / 2, pes.z + Math.sin(a) * ES.radio * 0.92); }
  malla(new THREE.CylinderGeometry(0.08, 0.1, 0.2, 16), M.negro, pes.x, pes.y + ES.radio + 0.08, pes.z);
  sombra(pes.x, pes.z, ES.radio * 3, ES.radio * 2.6);
  // tanque cilíndrico horizontal
  const CI = H.cilindro; const pci = v3(CI.pos);
  const cil = malla(new THREE.CapsuleGeometry(CI.radio, CI.largo, 10, 36), M.vidrio, pci.x, pci.y, pci.z); cil.rotation.z = Math.PI / 2; cil.renderOrder = 3;
  for (const dx of [-CI.largo / 2, 0, CI.largo / 2]) { const r = malla(new THREE.TorusGeometry(CI.radio * 1.01, 0.03, 8, 48), M.cromo, pci.x + dx, pci.y, pci.z); r.rotation.y = Math.PI / 2; }
  for (const dx of [-CI.largo * 0.32, CI.largo * 0.32]) malla(new THREE.BoxGeometry(0.16, pci.y - CI.radio * 0.6, CI.radio * 1.4), M.negro, pci.x + dx, (pci.y - CI.radio * 0.6) / 2, pci.z);
  sombra(pci.x, pci.z, (CI.largo + CI.radio * 2) * 1.5, CI.radio * 3.4);
  const rellenoE = malla(new THREE.SphereGeometry(ES.radio * 0.96, 40, 28), M.llenoH2, pes.x, pes.y, pes.z); rellenoE.renderOrder = 1;
  const rellenoC = malla(new THREE.CapsuleGeometry(CI.radio * 0.95, CI.largo, 8, 28), M.llenoH2, pci.x, pci.y, pci.z); rellenoC.rotation.z = Math.PI / 2; rellenoC.renderOrder = 1;
  const curvaUnion = curva(datos.tuberias.union); tuberia(curvaUnion, 0.09, 20);
  // moléculas H2 en flujo y almacenadas
  const molH2flujo = new Moleculas('H2', H.moleculasFlujo);
  const semH2f = Array.from({ length: H.moleculasFlujo }, () => [rnd() * 6, rnd() * 6, rnd()]);
  const molEsfera = new Moleculas('H2', ES.moleculas), molCil = new Moleculas('H2', CI.moleculas);
  const posEsfera = Array.from({ length: ES.moleculas }, () => [aleatorioEnEsfera(ES.radio * 0.82).add(pes), rnd() * 6, rnd() * 6]);
  const posCil = Array.from({ length: CI.moleculas }, () => {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * CI.radio * 0.78; const x = (rnd() - 0.5) * (CI.largo + CI.radio * 0.8);
    return [new THREE.Vector3(pci.x + x, pci.y + Math.cos(a) * r, pci.z + Math.sin(a) * r), rnd() * 6, rnd() * 6];
  });

  // ======================= 4. FERTILIZANTE =======================
  const F = datos.fertilizante; const R = F.reactor; const prx = v3(R.pos);
  {
    malla(new THREE.CylinderGeometry(R.radio, R.radio, R.alto, 48, 1, true), M.vidrio, prx.x, prx.y + R.alto / 2, prx.z).renderOrder = 3;
    malla(new THREE.CylinderGeometry(R.radio * 1.06, R.radio * 1.06, 0.34, 48), M.cromo, prx.x, prx.y + 0.17, prx.z);
    malla(new THREE.CylinderGeometry(R.radio * 0.45, R.radio * 1.06, 0.4, 48), M.cromo, prx.x, prx.y + R.alto + 0.1, prx.z);
    malla(new THREE.CylinderGeometry(R.radio * 1.15, R.radio * 1.15, prx.y, 48), M.negro, prx.x, prx.y / 2, prx.z);
    for (const y of [0.9, 1.5]) malla(new THREE.TorusGeometry(R.radio * 1.01, 0.022, 8, 48), M.cromoMate, prx.x, prx.y + y, prx.z).rotation.x = Math.PI / 2;
    // serpentín técnico interior (línea fina)
    const hel = []; for (let i = 0; i <= 200; i++) { const a = i * 0.25; hel.push(new THREE.Vector3(prx.x + Math.cos(a) * R.radio * 0.9, prx.y + 0.4 + i * (R.alto - 0.8) / 200, prx.z + Math.sin(a) * R.radio * 0.9)); }
    escena.add(new THREE.Line(reg(new THREE.BufferGeometry().setFromPoints(hel)), M.lineaCobalto));
    sombra(prx.x, prx.z, R.radio * 3.4, R.radio * 3.4);
    // toma de N2 del aire
    const n0 = v3(datos.tuberias.nitrogeno[0]);
    const toma = malla(new THREE.CylinderGeometry(0.3, 0.16, 0.4, 32, 1, true), M.cromo, n0.x, n0.y, n0.z - 0.1); toma.rotation.x = Math.PI / 2;
    malla(new THREE.CylinderGeometry(0.035, 0.035, n0.y, 10), M.cromo, n0.x, n0.y / 2, n0.z + 0.3);
  }
  const curvaRx = curva(datos.tuberias.aReactor); tuberia(curvaRx, 0.1, 20);
  const curvaN2 = curva(datos.tuberias.nitrogeno); tuberia(curvaN2, 0.12, 30);
  const curvaNH3 = curva(datos.tuberias.amoniaco); tuberia(curvaNH3, 0.12, 120);
  const nRx = F.reaccionesMax;
  const molRxN2 = new Moleculas('N2', nRx), molRxH2 = new Moleculas('H2', nRx * 3), molRxNH3 = new Moleculas('NH3', nRx * 2);
  const nFl = 10;
  const molN2f = new Moleculas('N2', nFl), molH2r = new Moleculas('H2', nFl), molNH3f = new Moleculas('NH3', 12);
  // campo de cultivo
  const CA = F.campo; const pca = v3(CA.centro);
  malla(new THREE.BoxGeometry(CA.largo, 0.12, CA.ancho), M.losa, pca.x, 0.06, pca.z);
  aristas(new THREE.BoxGeometry(CA.largo, 0.12, CA.ancho), M.lineaFina, pca.x, 0.06, pca.z);
  sombra(pca.x, pca.z, CA.largo * 1.35, CA.ancho * 1.45, 0.5);
  const yCresta = 0.12 + 0.17;
  for (const z of CA.surcos) {
    const s = malla(new THREE.CylinderGeometry(0.22, 0.22, CA.largo - 0.4, 20, 1, false, 0, Math.PI), M.suelo, pca.x, 0.12, pca.z + z);
    s.rotation.z = Math.PI / 2; s.scale.set(0.78, 1, 1); // media caña con la cara curva hacia arriba
  }
  // botalón de riego/fertirriego sobre el campo
  const boomY = datos.tuberias.amoniaco[4][1];
  { const xf = datos.tuberias.amoniaco[5][0]; malla(new THREE.CylinderGeometry(0.04, 0.04, boomY, 10), M.cromo, xf, boomY / 2, 0); malla(new THREE.SphereGeometry(0.15, 20, 14), M.cromo, xf, boomY, 0); }
  const nPlantas = CA.surcos.length * CA.plantasPorSurco;
  const geoTallo = reg(new THREE.CylinderGeometry(0.018, 0.026, 1, 8)); geoTallo.translate(0, 0.5, 0);
  const geoHoja = reg(new THREE.SphereGeometry(1, 12, 8));
  const tallos = instancias(geoTallo, M.cobalto, nPlantas), hojas = instancias(geoHoja, M.cobalto2, nPlantas * 4);
  const plantas = [];
  CA.surcos.forEach((z) => { for (let i = 0; i < CA.plantasPorSurco; i++) plantas.push({ x: pca.x - CA.largo / 2 + 0.55 + i * (CA.largo - 1.1) / (CA.plantasPorSurco - 1) + (rnd() - 0.5) * 0.12, z: pca.z + z, h: 0.55 + rnd() * 0.3, d: rnd(), giro: rnd() * 6 }); });
  const granulos = instancias(geoAtomo, M.cobalto, F.granulos);
  const semGr = Array.from({ length: F.granulos }, () => [pca.x - CA.largo / 2 + 0.5 + rnd() * (CA.largo - 1), CA.surcos[Math.floor(rnd() * CA.surcos.length)], rnd()]);
  const asentados = instancias(geoAtomo, M.cobalto, F.granulosAsentados);
  const semAs = Array.from({ length: F.granulosAsentados }, () => [pca.x - CA.largo / 2 + 0.4 + rnd() * (CA.largo - 0.8), CA.surcos[Math.floor(rnd() * CA.surcos.length)] + (rnd() - 0.5) * 0.25, rnd()]);

  // ======================= cámara =======================
  const claves = datos.etapas.map((e) => ({ p: e.camara.p, mira: v3(e.camara.mira), dir: v3(e.camara.dir).normalize(), radio: e.camara.radio }));
  let ancho = 1, alto = 1;
  const mira = new THREE.Vector3(), dir = new THREE.Vector3();
  function colocarCamara(p, t) {
    let i = 0; while (i < claves.length - 2 && p > claves[i + 1].p) i++;
    const a = claves[i], b = claves[i + 1];
    const u = sm(0.12, 0.88, (p - a.p) / (b.p - a.p));
    mira.lerpVectors(a.mira, b.mira, u);
    dir.lerpVectors(a.dir, b.dir, u).normalize();
    const radio = mix(a.radio, b.radio, u) * (1 + 0.12 * Math.sin(Math.PI * u)); // se abre un poco en el tránsito
    if (!reducido) { dir.x += Math.sin(t * 0.18) * 0.025; dir.y += Math.sin(t * 0.13) * 0.012; dir.normalize(); }
    const asp = ancho / alto; const vertical = asp < 1;
    const fw = vertical ? 1 : datos.camara.encuadreEscritorio.anchoUtil;
    const fh = vertical ? datos.camara.encuadreVertical.altoUtil : 1;
    const tv = Math.tan(THREE.MathUtils.degToRad(camara.fov / 2));
    const medio = Math.min(Math.atan(tv * fh), Math.atan(tv * asp * fw));
    const d = radio / Math.sin(medio);
    camara.position.copy(mira).addScaledVector(dir, d);
    camara.lookAt(mira);
    // desplaza el encuadre: objetos al 60 % derecho (escritorio) o arriba (vertical)
    if (vertical) camara.setViewOffset(ancho, alto, 0, alto * (0.5 - fh / 2), ancho, alto);
    else camara.setViewOffset(ancho, alto, -ancho * (0.5 - fw / 2), 0, ancho, alto);
    camara.near = Math.max(0.1, d * 0.05); camara.far = d * 6; camara.updateProjectionMatrix();
  }

  // ======================= actualización por p y tiempo =======================
  const pos = new THREE.Vector3(), pos2 = new THREE.Vector3();
  function actualizar(p, t) {
    colocarCamara(p, t);
    // --- 1. agua: las moléculas salen de la gota y viajan por la tubería
    const sA = sm(A.salida[0], A.salida[1], p);
    agua0.forEach((m, i) => {
      const d = (i / A.moleculas) * 0.65; const u = clamp((sA - d) / 0.35, 0, 1);
      const jig = 0.05 * Math.sin(t * 1.3 + m.f);
      if (u <= 0) { pos.copy(m.pos); pos.y += jig; molAgua.poner(i, pos, m.r[0] + t * 0.3, m.r[1] + t * 0.2, m.r[2], A.escalaMolecula); }
      else if (u >= 1) molAgua.ocultar(i);
      else {
        const k = sm(0, 0.18, u); curvaAgua.getPointAt(clamp((u - 0.12) / 0.88, 0, 1), pos2);
        pos.copy(m.pos).lerp(pos2, k);
        molAgua.poner(i, pos, m.r[0] + u * 8, m.r[1], m.r[2], mix(A.escalaMolecula, 0.21, k));
      }
    });
    molAgua.listo();
    celda0.forEach((m, i) => { pos.copy(m.pos); pos.y += 0.06 * Math.sin(t * 0.9 + m.f); pos.x += 0.05 * Math.cos(t * 0.7 + m.f); molCelda.poner(i, pos, m.r[0] + t * 0.25, m.r[1], m.r[2] + t * 0.2, 0.24); });
    molCelda.listo();

    // --- 2. electrólisis
    const energia = sm(0.2, 0.3, p);
    const fill = sm(E.llenado[0], E.llenado[1], p);
    const gasH = T.gasMaxH2 * fill, gasO = (T.gasMaxH2 / E.relacionH2O2) * fill; // V(H2) = 2 · V(O2)
    [[tubosGas[0], gasH], [tubosGas[1], gasO]].forEach(([tg, g]) => {
      const top = T.base + T.alto - 0.01; const gH = Math.max(g, 0.001); const aH = Math.max(T.alto - 0.02 - g, 0.001);
      tg.gas.scale.y = gH; tg.gas.position.y = top - gH / 2; tg.gas.visible = g > 0.002;
      tg.aguaT.scale.y = aH; tg.aguaT.position.y = T.base + aH / 2;
    });
    const hB = yAgua - ce.base - 0.2;
    const burbujear = (im, sem, x0, n) => {
      for (let i = 0; i < n; i++) {
        const [a, b, c, v] = sem[i]; const f = (c + t * 0.32 * v) % 1;
        const s = energia * 0.055 * (0.75 + 0.5 * a) * sm(0, 0.1, f) * (1 - sm(0.92, 1, f));
        ponerInst(im, i, x0 + 0.1 * (a - 0.5) + 0.03 * Math.sin(f * 12 + b * 6), ce.base + 0.25 + f * hB, (b - 0.5) * (ce.fondo - 0.5), s);
      }
      im.instanceMatrix.needsUpdate = true;
    };
    burbujear(burH2, semH2, E.catodoX + (E.membranaX - E.catodoX) * 0.32, nH2);
    burbujear(burO2, semO2, E.anodoX - (E.anodoX - E.membranaX) * 0.32, nO2);
    // corriente por los cables
    cables.forEach((cv, c) => {
      for (let i = 0; i < nPul; i++) {
        const u = (i / nPul + t * 0.22) % 1; cv.getPointAt(u, pos);
        ponerInst(pulsos, c * nPul + i, pos.x, pos.y, pos.z, energia * 0.05 * (0.6 + 0.4 * Math.sin(u * Math.PI)));
      }
    });
    pulsos.instanceMatrix.needsUpdate = true;
    // ola y columna oscilante
    const osc = reducido ? 0 : Math.sin(t * 1.4);
    const arr = gOla.attributes.position.array;
    for (let i = 0; i < arr.length; i += 3) arr[i + 1] = olaBase[i + 1] + 0.05 * Math.sin(olaBase[i] * 4 - t * 2.2) + 0.02 * Math.sin(olaBase[i + 2] * 6 + t);
    gOla.attributes.position.needsUpdate = true;
    const yO = ph * 0.72; cuerpoPis.scale.y = yO - 0.02; cuerpoPis.position.y = (yO - 0.02) / 2 + 0.01;
    const hCol = 0.15 + ph * 0.72 + 0.35 + 0.28 * osc; aguaCol.scale.y = hCol - 0.15; aguaCol.position.y = 0.15 + (hCol - 0.15) / 2;
    turbina.rotation.y = reducido ? 0.4 : t * 3.2;

    // --- 3. hidrógeno: flujo por la tubería (más denso tras el compresor) y tanques que se llenan
    const flujo = sm(0.36, 0.48, p) * (1 - sm(0.9, 1, p) * 0.6);
    for (let i = 0; i < H.moleculasFlujo; i++) {
      const [r1, r2, r3] = semH2f[i];
      const u = (i / H.moleculasFlujo + t * 0.035 + r3 * 0.01) % 1;
      const c = u < 0.4 ? (u / 0.4) * 0.78 : 0.78 + ((u - 0.4) / 0.6) * 0.22; // compresor ≈ 0.78 de la curva
      curvaH2.getPointAt(c, pos);
      molH2flujo.poner(i, pos, r1 + t, r2, 0, flujo * (c > 0.8 ? 0.16 : 0.22));
    }
    molH2flujo.listo();
    const lleno = sm(H.llenado[0], H.llenado[1], p);
    M.llenoH2.opacity = 0.2 * lleno;
    const kE = Math.round(clamp(lleno * 1.6, 0, 1) * ES.moleculas), kC = Math.round(clamp(lleno * 1.6 - 0.6, 0, 1) * CI.moleculas);
    for (let i = 0; i < ES.moleculas; i++) {
      if (i >= kE) { molEsfera.ocultar(i); continue; }
      const [q, a, b] = posEsfera[i]; pos.copy(q); pos.y += 0.02 * Math.sin(t * 2 + a);
      molEsfera.poner(i, pos, a + t * 0.5, b, 0, 0.15);
    }
    for (let i = 0; i < CI.moleculas; i++) {
      if (i >= kC) { molCil.ocultar(i); continue; }
      const [q, a, b] = posCil[i]; pos.copy(q); pos.y += 0.02 * Math.sin(t * 2 + a);
      molCil.poner(i, pos, a + t * 0.5, b, 0, 0.15);
    }
    molEsfera.listo(); molCil.listo();

    // --- 4. fertilizante: N2 + 3 H2 → 2 NH3
    const alim = sm(0.68, 0.78, p);
    for (let i = 0; i < nFl; i++) {
      const u = (i / nFl + t * 0.06) % 1;
      curvaN2.getPointAt(u, pos); molN2f.poner(i, pos, t + i, i, 0, alim * 0.18);
      curvaRx.getPointAt(u, pos); molH2r.poner(i, pos, t + i, i, 0, alim * 0.18);
    }
    molN2f.listo(); molH2r.listo();
    const reac = sm(F.reaccion[0], F.reaccion[1], p);
    const hechas = Math.round(reac * nRx);
    const yC = prx.y + R.alto / 2;
    const orbita = (i, n, rad, fase, vel) => { const a = (i / n) * 6.283 + t * vel + fase; return pos.set(prx.x + Math.cos(a) * rad, yC + Math.sin(a * 1.7 + i) * 0.55, prx.z + Math.sin(a) * rad); };
    for (let i = 0; i < nRx; i++) { if (i < hechas) molRxN2.ocultar(i); else molRxN2.poner(i, orbita(i, nRx, 0.32, 0, 0.5), t + i, i, 0, 0.24); }
    for (let i = 0; i < nRx * 3; i++) { if (i < hechas * 3) molRxH2.ocultar(i); else molRxH2.poner(i, orbita(i, nRx * 3, 0.52, 1, -0.4), t + i, i, 0, 0.22); }
    for (let i = 0; i < nRx * 2; i++) { if (i >= hechas * 2) molRxNH3.ocultar(i); else molRxNH3.poner(i, orbita(i, nRx * 2, 0.45, 2, 0.35), t * 0.8 + i, i, 0, 0.27); }
    molRxN2.listo(); molRxH2.listo(); molRxNH3.listo();
    const salida = sm(0.8, 0.86, p);
    for (let i = 0; i < 12; i++) { const u = (i / 12 + t * 0.05) % 1; curvaNH3.getPointAt(u, pos); molNH3f.poner(i, pos, t + i, i, 0, salida * 0.2); }
    molNH3f.listo();
    // gránulos cayendo del botalón a los surcos
    const lluvia = sm(F.lluvia[0], F.lluvia[0] + 0.04, p) * (1 - sm(F.lluvia[1], 1.0, p) * 0.7);
    for (let i = 0; i < F.granulos; i++) {
      const [x, z, f0] = semGr[i]; const f = (f0 + t * 0.45) % 1;
      const y = mix(boomY - 0.1, yCresta + 0.03, f * f);
      ponerInst(granulos, i, x, y, mix(0, pca.z + z, f), lluvia * 0.045 * (1 - sm(0.9, 1, f)));
    }
    granulos.instanceMatrix.needsUpdate = true;
    const kAs = sm(F.lluvia[0], F.lluvia[1], p);
    for (let i = 0; i < F.granulosAsentados; i++) { const [x, z, a] = semAs[i]; ponerInst(asentados, i, x, yCresta - 0.01 + a * 0.02, pca.z + z, (a < kAs ? 1 : 0) * 0.035); }
    asentados.instanceMatrix.needsUpdate = true;
    // plantas que crecen
    plantas.forEach((pl, i) => {
      const g = sm(F.crecimiento[0] + pl.d * 0.07, F.crecimiento[1] - 0.02 + pl.d * 0.02, p);
      const h = pl.h * g; const sway = reducido ? 0 : 0.04 * Math.sin(t * 1.2 + pl.giro);
      ponerInst(tallos, i, pl.x, yCresta - 0.03, pl.z, g, h, g, 0, 0, sway);
      for (let k = 0; k < 4; k++) {
        const a = pl.giro + k * 1.7; const yy = yCresta + h * (0.35 + 0.2 * k); const ls = g * (0.17 - 0.025 * k);
        ponerInst(hojas, i * 4 + k, pl.x + Math.cos(a) * ls * 0.8 + sway * h, yy, pl.z + Math.sin(a) * ls * 0.8, ls, ls * 0.28, ls * 0.5, 0, -a, 0.5);
      }
    });
    tallos.instanceMatrix.needsUpdate = true; hojas.instanceMatrix.needsUpdate = true;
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
  if (reducido) tiempo = 2.0; // instante fijo y legible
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
      escena.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
      for (const x of desechables) x.dispose?.();
      envTex.dispose(); renderer.dispose(); renderer.forceContextLoss?.(); canvas.remove();
    },
    // solo para pruebas: salta sin suavizado
    _saltar(p) { pObj = pAct = clamp(+p || 0, 0, 1); dibujar(); },
  };
}
