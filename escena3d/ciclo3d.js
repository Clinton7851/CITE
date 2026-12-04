// ciclo3d.js — «Un sistema que se alimenta solo» como maqueta isométrica 3D.
// Lee nodos, flujos, tipos y colores de ciclo.json (las posiciones salen de "disposiciones":
// "ancha" en escritorio y "alta" en vertical). Etiquetas en HTML proyectadas desde 3D.
// Uso: const c = await crearCiclo3d(div, { reducido, movil }); c.activa(true); c.redimensionar(); c.destruir();
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function azar(semilla = 5) { let s = semilla >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const COL = { cobalto: '#0038ff', cobalto2: '#1c58ff', cromo: '#d2d4d8', negro: '#030408', noche: '#0a1236', calido: '#ffd9a3' };

export async function crearCiclo3d(contenedor, opciones = {}) {
  const { reducido = false, movil = false } = opciones;
  const datos = await (await fetch(new URL('./ciclo.json', import.meta.url))).json();
  const rnd = azar(9);

  // ---------- DOM: canvas + capa de etiquetas ----------
  if (getComputedStyle(contenedor).position === 'static') contenedor.style.position = 'relative';
  const raiz = document.createElement('div');
  raiz.className = 'c3d';
  raiz.setAttribute('role', 'group');
  raiz.setAttribute('aria-label', 'Maqueta 3D de los flujos de energía, agua, datos e hidrógeno del proyecto');
  const estilo = document.createElement('style');
  estilo.textContent = `
  .c3d{position:absolute;inset:0;overflow:hidden;font:inherit}
  .c3d canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:pan-y}
  .c3d-capa{position:absolute;inset:0;pointer-events:none}
  .c3d-et{position:absolute;left:0;top:0;pointer-events:auto;cursor:pointer;padding:7px 11px 8px;border:1px solid rgba(210,212,216,.32);
    background:rgba(5,8,26,.74);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);color:#f4f6fa;border-radius:3px;
    text-align:center;white-space:nowrap;transition:opacity .25s,border-color .25s,background .25s;will-change:transform;outline:none}
  .c3d-et b{display:block;font-weight:600;font-size:13px;letter-spacing:-.01em;line-height:1.2}
  .c3d-et span{display:block;font-size:11.5px;line-height:1.3;color:rgba(210,212,216,.82);margin-top:2px}
  .c3d-et.centro{background:rgba(0,56,255,.88);border-color:#9ab4ff}
  .c3d-et.centro span{color:#dbe5ff}
  .c3d-et.activa,.c3d-et:focus-visible{border-color:#fff;box-shadow:0 0 0 1px #fff}
  .c3d.foco .c3d-et:not(.activa):not(.vecina){opacity:.3}
  @media (max-width:760px){.c3d-et{padding:5px 8px 6px}.c3d-et b{font-size:12px}.c3d-et span{font-size:10.5px}}
  `;
  raiz.appendChild(estilo);
  contenedor.appendChild(raiz);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, movil ? 1.5 : 2));
  raiz.appendChild(renderer.domElement);
  const capa = document.createElement('div'); capa.className = 'c3d-capa'; raiz.appendChild(capa);

  const escena = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  escena.environment = envTex; escena.environmentIntensity = 0.55; pmrem.dispose();
  escena.add(new THREE.HemisphereLight(0x9ab4ff, 0x030408, 0.7));
  const clave = new THREE.DirectionalLight(0xffe7c2, 1.6); clave.position.set(-4, 9, 5); escena.add(clave);
  const contra = new THREE.DirectionalLight(0x1c58ff, 1.2); contra.position.set(5, 3, -6); escena.add(contra);
  const camara = new THREE.PerspectiveCamera(26, 1, 0.1, 200);

  // ---------- materiales y utilidades ----------
  const desechables = [];
  const reg = (x) => { desechables.push(x); return x; };
  const M = {
    cromo: reg(new THREE.MeshPhysicalMaterial({ color: COL.cromo, metalness: 1, roughness: 0.18 })),
    negro: reg(new THREE.MeshPhysicalMaterial({ color: '#0b0f1f', metalness: 0.5, roughness: 0.35, clearcoat: 1 })),
    peana: reg(new THREE.MeshPhysicalMaterial({ color: '#0b1338', metalness: 0.6, roughness: 0.3, clearcoat: 1 })),
    cobalto: reg(new THREE.MeshPhysicalMaterial({ color: COL.cobalto, metalness: 0.2, roughness: 0.25, clearcoat: 1 })),
    panel: reg(new THREE.MeshPhysicalMaterial({ color: COL.cobalto2, metalness: 0.4, roughness: 0.2, clearcoat: 1, emissive: COL.cobalto, emissiveIntensity: 0.25 })),
    vidrio: reg(new THREE.MeshPhysicalMaterial({ color: '#cfdcff', roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })),
    agua: reg(new THREE.MeshPhysicalMaterial({ color: '#3f73ff', roughness: 0.04, clearcoat: 1, metalness: 0.2, transparent: true, opacity: 0.6, depthWrite: false })),
    brilloIA: reg(new THREE.MeshBasicMaterial({ color: '#5c86ff' })),
    led: reg(new THREE.MeshBasicMaterial({ color: '#a8d4ff' })),
    calido: reg(new THREE.MeshBasicMaterial({ color: COL.calido })),
    burbuja: reg(new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.1, transparent: true, opacity: 0.85 })),
    suelo: reg(new THREE.MeshPhysicalMaterial({ color: '#1a2140', roughness: 0.7 })),
    hoja: reg(new THREE.MeshPhysicalMaterial({ color: '#3f73ff', roughness: 0.35, clearcoat: 0.6, emissive: '#0038ff', emissiveIntensity: 0.25 })),
  };
  const texHalo = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return reg(t);
  })();
  const halo = (color, s, op = 0.7) => { const sp = new THREE.Sprite(reg(new THREE.SpriteMaterial({ map: texHalo, color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending }))); sp.scale.setScalar(s); return sp; };
  const malla = (geo, mat, padre, x = 0, y = 0, z = 0) => { reg(geo); const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); padre.add(m); return m; };
  const mTmp = new THREE.Matrix4(), qTmp = new THREE.Quaternion(), eTmp = new THREE.Euler(), sTmp = new THREE.Vector3(), pTmp = new THREE.Vector3();
  function ponerInst(im, i, x, y, z, s, sy = s, sz = s, rx = 0, ry = 0, rz = 0) {
    eTmp.set(rx, ry, rz); qTmp.setFromEuler(eTmp); sTmp.set(Math.max(s, 1e-5), Math.max(sy, 1e-5), Math.max(sz, 1e-5));
    mTmp.compose(pTmp.set(x, y, z), qTmp, sTmp); im.setMatrixAt(i, mTmp);
  }
  const geoEsfera = reg(new THREE.SphereGeometry(1, 14, 10));
  const animadores = []; // funciones (t) por nodo

  // ---------- objetos de cada nodo ----------
  const constructores = {
    sol(g) {
      // parche de paneles triangulares del domo
      const tri = new THREE.Shape(); tri.moveTo(0, 0.36); tri.lineTo(-0.31, -0.18); tri.lineTo(0.31, -0.18); tri.closePath();
      const geo = reg(new THREE.ExtrudeGeometry(tri, { depth: 0.03, bevelEnabled: false }));
      const parche = new THREE.Group(); parche.position.y = 0.32; parche.rotation.x = -1.0; g.add(parche);
      const P = [[0, 0, 0], [0.31, 0.18, Math.PI], [-0.31, 0.18, Math.PI], [0.62, 0, 0], [-0.62, 0, 0], [0, 0.54, 0]];
      for (const [x, y, r] of P) {
        const m = new THREE.Mesh(geo, M.panel); m.position.set(x, y + (r ? 0.18 - 0.18 : 0) - 0.1, 0); m.rotation.z = r; m.scale.setScalar(0.94); parche.add(m);
        const borde = new THREE.LineSegments(reg(new THREE.EdgesGeometry(geo)), reg(new THREE.LineBasicMaterial({ color: COL.cromo, transparent: true, opacity: 0.6 })));
        borde.position.copy(m.position); borde.rotation.copy(m.rotation); borde.scale.copy(m.scale); parche.add(borde);
      }
      malla(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 8), M.cromo, g, 0, 0.18, 0);
      const sol = malla(new THREE.SphereGeometry(0.2, 24, 16), M.calido, g, 0.45, 1.25, -0.25);
      const h = halo(COL.calido, 1.3, 0.8); h.position.copy(sol.position); g.add(h);
      animadores.push((t) => { h.scale.setScalar(1.25 + 0.08 * Math.sin(t * 1.6)); });
    },
    mar(g) {
      const piscina = malla(new THREE.BoxGeometry(1.1, 0.3, 0.8), M.vidrio, g, 0, 0.2, 0); piscina.renderOrder = 2;
      const geoOla = reg(new THREE.PlaneGeometry(1.06, 0.76, 24, 4)); geoOla.rotateX(-Math.PI / 2);
      const base = geoOla.attributes.position.array.slice();
      malla(geoOla, M.agua, g, 0, 0.3, 0);
      malla(new THREE.CylinderGeometry(0.2, 0.2, 1.1, 24, 1, true), M.vidrio, g, 0.25, 0.6, 0).renderOrder = 2;
      const col = malla(new THREE.CylinderGeometry(0.18, 0.18, 1, 20), M.agua, g, 0.25, 0, 0);
      malla(new THREE.CylinderGeometry(0.14, 0.2, 0.14, 20), M.cromo, g, 0.25, 1.2, 0);
      const turb = new THREE.Group(); turb.position.set(0.25, 1.32, 0); g.add(turb);
      for (let i = 0; i < 4; i++) { const a = malla(new THREE.BoxGeometry(0.34, 0.02, 0.07), M.cobalto, turb); a.rotation.y = i * Math.PI / 4; }
      animadores.push((t) => {
        const arr = geoOla.attributes.position.array;
        for (let i = 0; i < arr.length; i += 3) arr[i + 1] = base[i + 1] + 0.04 * Math.sin(base[i] * 6 - t * 2.4);
        geoOla.attributes.position.needsUpdate = true;
        const h = 0.55 + 0.15 * Math.sin(t * 1.4); col.scale.y = h; col.position.y = 0.1 + h / 2;
        turb.rotation.y = t * 3;
      });
    },
    red(g) {
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * 0.36;
        malla(new THREE.BoxGeometry(0.3, 0.62, 0.5), M.negro, g, x, 0.37, 0);
        malla(new THREE.BoxGeometry(0.31, 0.05, 0.51), M.cromo, g, x, 0.7, 0);
        malla(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 12), M.cromo, g, x - 0.07, 0.75, 0.1);
        malla(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 12), M.cobalto, g, x + 0.07, 0.75, 0.1);
        for (let k = 0; k < 4; k++) malla(new THREE.BoxGeometry(0.2, 0.06, 0.01), k < 3 ? M.calido : M.led, g, x, 0.18 + k * 0.1, 0.255);
      }
    },
    agua(g) {
      const espejo = malla(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 48), M.agua, g, 0, 0.12, 0);
      espejo.renderOrder = 1;
      malla(new THREE.SphereGeometry(0.3, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.vidrio, g, 0, 0.15, 0).renderOrder = 2;
      malla(new THREE.TorusGeometry(0.3, 0.012, 6, 48), M.cromo, g, 0, 0.15, 0).rotation.x = Math.PI / 2;
      // cascada anular: gotas que caen alrededor de la cúpula
      const n = 28; const gotas = new THREE.InstancedMesh(geoEsfera, M.agua, n); gotas.frustumCulled = false; g.add(gotas);
      const sem = Array.from({ length: n }, () => [rnd() * 6.283, rnd()]);
      animadores.push((t) => {
        for (let i = 0; i < n; i++) { const [a, f0] = sem[i]; const f = (f0 + t * 0.5) % 1; ponerInst(gotas, i, Math.cos(a) * 0.32, 0.5 - f * 0.35, Math.sin(a) * 0.32, 0.025); }
        gotas.instanceMatrix.needsUpdate = true;
      });
      malla(new THREE.CylinderGeometry(0.012, 0.012, 0.35, 6), M.cromo, g, 0, 0.6, 0);
    },
    ia(g) {
      // anillo de racks bajo una lámina de agua, núcleo con brillo cobalto
      const nR = 12; const racks = new THREE.InstancedMesh(reg(new THREE.BoxGeometry(0.2, 0.5, 0.26)), M.negro, nR);
      const leds = new THREE.InstancedMesh(reg(new THREE.BoxGeometry(0.16, 0.025, 0.01)), M.led, nR * 4);
      for (let i = 0; i < nR; i++) {
        const a = (i / nR) * Math.PI * 2; const x = Math.cos(a) * 0.62, z = Math.sin(a) * 0.62;
        ponerInst(racks, i, x, 0.33, z, 1, 1, 1, 0, -a + Math.PI / 2, 0);
        for (let k = 0; k < 4; k++) ponerInst(leds, i * 4 + k, Math.cos(a) * 0.755, 0.18 + k * 0.1, Math.sin(a) * 0.755, 1, 1, 1, 0, -a + Math.PI / 2, 0);
      }
      g.add(racks, leds);
      const nucleo = malla(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 32), M.brilloIA, g, 0, 0.33, 0);
      malla(new THREE.TorusGeometry(0.62, 0.015, 8, 64), M.cromo, g, 0, 0.6, 0).rotation.x = Math.PI / 2;
      const lamina = malla(new THREE.CylinderGeometry(0.92, 0.92, 0.04, 64), reg(new THREE.MeshPhysicalMaterial({ color: '#3f73ff', roughness: 0.03, clearcoat: 1, metalness: 0.3, transparent: true, opacity: 0.28, depthWrite: false })), g, 0, 0.72, 0); lamina.renderOrder = 2;
      const h = halo('#1c58ff', 2.3, 0.6); h.position.y = 0.4; g.add(h);
      animadores.push((t) => { h.material.opacity = 0.5 + 0.12 * Math.sin(t * 2); nucleo.scale.y = 1 + 0.04 * Math.sin(t * 3); });
    },
    electrolisis(g) {
      const caja = malla(new THREE.BoxGeometry(0.9, 0.7, 0.6), M.vidrio, g, 0, 0.45, 0); caja.renderOrder = 2;
      malla(new THREE.BoxGeometry(0.86, 0.5, 0.56), M.agua, g, 0, 0.36, 0).renderOrder = 1;
      malla(new THREE.BoxGeometry(0.04, 0.62, 0.45), M.negro, g, -0.22, 0.45, 0);
      malla(new THREE.BoxGeometry(0.04, 0.62, 0.45), M.cromo, g, 0.22, 0.45, 0);
      malla(new THREE.BoxGeometry(0.01, 0.48, 0.5), M.cobalto, g, 0, 0.36, 0);
      const nb = 30; const bur = new THREE.InstancedMesh(geoEsfera, M.burbuja, nb); bur.frustumCulled = false; g.add(bur);
      const sem = Array.from({ length: nb }, (_, i) => [i < 20 ? -0.13 : 0.13, rnd(), (rnd() - 0.5) * 0.4]); // 2:1 H2/O2
      animadores.push((t) => {
        for (let i = 0; i < nb; i++) { const [x, f0, z] = sem[i]; const f = (f0 + t * 0.35) % 1; ponerInst(bur, i, x + 0.02 * Math.sin(f * 9 + i), 0.14 + f * 0.46, z, 0.022 * (f < 0.95 ? 1 : 0)); }
        bur.instanceMatrix.needsUpdate = true;
      });
    },
    h2(g) {
      malla(new THREE.SphereGeometry(0.45, 40, 28), M.cromo, g, 0, 0.72, 0);
      malla(new THREE.TorusGeometry(0.455, 0.02, 8, 48), M.cobalto, g, 0, 0.72, 0).rotation.x = Math.PI / 2;
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; malla(new THREE.CylinderGeometry(0.025, 0.025, 0.6, 8), M.cromo, g, Math.cos(a) * 0.36, 0.38, Math.sin(a) * 0.36); }
      malla(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 12), M.negro, g, 0, 1.2, 0);
    },
    campo(g) {
      malla(new THREE.BoxGeometry(1.2, 0.06, 0.9), M.suelo, g, 0, 0.1, 0);
      const zs = [-0.3, -0.1, 0.1, 0.3];
      for (const z of zs) { const s = malla(new THREE.CylinderGeometry(0.07, 0.07, 1.1, 12, 1, false, 0, Math.PI), M.negro, g, 0, 0.13, z); s.rotation.z = Math.PI / 2; }
      const nP = zs.length * 6; const tallos = new THREE.InstancedMesh(reg(new THREE.CylinderGeometry(0.008, 0.012, 1, 6)), M.hoja, nP);
      const hojas = new THREE.InstancedMesh(geoEsfera, M.hoja, nP * 2); tallos.frustumCulled = hojas.frustumCulled = false; g.add(tallos, hojas);
      let k = 0;
      for (const z of zs) for (let i = 0; i < 6; i++) {
        const x = -0.45 + i * 0.18, h = 0.16 + rnd() * 0.1, a = rnd() * 6;
        ponerInst(tallos, k, x, 0.2 + h / 2, z, 1, h, 1);
        ponerInst(hojas, k * 2, x + 0.04 * Math.cos(a), 0.2 + h * 0.7, z + 0.04 * Math.sin(a), 0.055, 0.016, 0.03, 0, -a, 0.5);
        ponerInst(hojas, k * 2 + 1, x - 0.04 * Math.cos(a), 0.2 + h, z - 0.04 * Math.sin(a), 0.05, 0.015, 0.028, 0, -a + Math.PI, 0.5);
        k++;
      }
    },
  };

  // ---------- nodos ----------
  const nodos = new Map();
  for (const n of datos.nodos) {
    const g = new THREE.Group(); escena.add(g);
    const r = n.centro ? 1.05 : 0.7;
    malla(new THREE.CylinderGeometry(r, r * 1.04, 0.06, 64), M.peana, g, 0, 0.03, 0);
    const anilloMat = reg(new THREE.MeshBasicMaterial({ color: n.centro ? '#5c86ff' : '#9ab4ff', transparent: true, opacity: 0.45 }));
    const anillo = malla(new THREE.TorusGeometry(r * 1.04, 0.008, 6, 96), anilloMat, g, 0, 0.06, 0); anillo.rotation.x = Math.PI / 2;
    const cuerpo = new THREE.Group(); g.add(cuerpo);
    (constructores[n.id] || constructores.red)(cuerpo);
    // volumen invisible para el puntero
    const hit = new THREE.Mesh(reg(new THREE.CylinderGeometry(r, r, 1.6, 12)), reg(new THREE.MeshBasicMaterial({ visible: false })));
    hit.position.y = 0.8; hit.userData.id = n.id; g.add(hit);
    // etiqueta
    const et = document.createElement('button');
    et.type = 'button'; et.className = 'c3d-et' + (n.centro ? ' centro' : '');
    et.innerHTML = `<b></b><span></span>`; et.querySelector('b').textContent = n.titulo; et.querySelector('span').textContent = n.detalle;
    et.setAttribute('aria-label', `${n.titulo}: ${n.detalle}`);
    capa.appendChild(et);
    nodos.set(n.id, { n, g, cuerpo, anilloMat, hit, et, radio: r, ancho: 0, alto: 0, sx: 0, sy: 0 });
  }
  const hits = [...nodos.values()].map((v) => v.hit);

  // ---------- flujos ----------
  const geoPunta = reg(new THREE.ConeGeometry(0.05, 0.14, 12)); geoPunta.rotateX(Math.PI / 2);
  let flujos = [];
  const nPulsos = 4;
  const pulsosPorTipo = {};
  for (const [tipo, def] of Object.entries(datos.tipos)) {
    const mat = reg(new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending }));
    const cuenta = datos.flujos.filter((f) => f.tipo === tipo).length * nPulsos;
    const im = new THREE.InstancedMesh(geoEsfera, mat, Math.max(1, cuenta)); im.frustumCulled = false; im.renderOrder = 5; escena.add(im);
    pulsosPorTipo[tipo] = { im, i: 0 };
  }
  function construirFlujos(escala) {
    for (const f of flujos) { escena.remove(f.obj); f.obj.traverse((o) => { o.geometry?.dispose(); }); f.mat.dispose(); }
    flujos = datos.flujos.map((f) => {
      const A = nodos.get(f.de), B = nodos.get(f.a);
      const pa = A.g.position.clone(), pb = B.g.position.clone();
      const dir = pb.clone().sub(pa); const largo = dir.length(); dir.normalize();
      const lado = new THREE.Vector3(-dir.z, 0, dir.x);
      const hayInverso = datos.flujos.some((o) => o.de === f.a && o.a === f.de);
      const ini = pa.clone().addScaledVector(dir, A.radio * escala * 0.95).add(new THREE.Vector3(0, 0.12, 0));
      const fin = pb.clone().addScaledVector(dir, -B.radio * escala * 1.0).add(new THREE.Vector3(0, 0.12, 0));
      if (hayInverso) { ini.addScaledVector(lado, 0.16 * escala); fin.addScaledVector(lado, 0.16 * escala); }
      const medio = ini.clone().lerp(fin, 0.5); medio.y += 0.5 + largo * 0.12; if (hayInverso) medio.addScaledVector(lado, 0.25 * escala);
      const curva = new THREE.QuadraticBezierCurve3(ini, medio, fin);
      const color = datos.tipos[f.tipo].color;
      // Sin mapeo de tonos: los colores de cada flujo coinciden con la leyenda
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
      const obj = new THREE.Group();
      if (f.tipo === 'datos') {
        // punteado: segmentos cortos a lo largo de la curva
        const n = Math.round(curva.getLength() / 0.12); const pts = curva.getSpacedPoints(n);
        const geo = new THREE.CylinderGeometry(0.011, 0.011, 1, 6); geo.rotateX(Math.PI / 2);
        const im = new THREE.InstancedMesh(geo, mat, Math.floor(n / 2));
        for (let i = 0; i + 1 < pts.length && i / 2 < im.count; i += 2) {
          const a = pts[i], b = pts[i + 1]; mTmp.lookAt(a, b, THREE.Object3D.DEFAULT_UP); qTmp.setFromRotationMatrix(mTmp);
          sTmp.set(1, 1, a.distanceTo(b) * 0.9); mTmp.compose(pTmp.copy(a).lerp(b, 0.5), qTmp, sTmp); im.setMatrixAt(i / 2, mTmp);
        }
        obj.add(im);
      } else {
        obj.add(new THREE.Mesh(new THREE.TubeGeometry(curva, 48, f.tipo === 'agua' ? 0.022 : 0.016, 6, false), mat));
      }
      const punta = new THREE.Mesh(geoPunta.clone(), mat); punta.position.copy(curva.getPointAt(0.985));
      punta.lookAt(punta.position.clone().add(curva.getTangentAt(0.985))); obj.add(punta);
      escena.add(obj);
      return { ...f, curva, mat, obj, fase: rnd() };
    });
  }

  // ---------- disposición (ancha / alta) ----------
  let modo = '', ancho = 1, alto = 1, escalaNodo = 1;
  const mira = new THREE.Vector3(); let distancia = 10; const dirBase = new THREE.Vector3();
  function disponer() {
    const vertical = ancho / alto < 0.8;
    const nuevo = vertical ? 'alta' : 'ancha';
    if (nuevo === modo) return; modo = nuevo;
    const d = datos.disposiciones[modo];
    const k = vertical ? 1 / 100 : 1 / 108;
    escalaNodo = vertical ? 0.78 : 1;
    for (const v of nodos.values()) {
      const [px, py] = d.posiciones[v.n.id];
      v.g.position.set((px - d.lienzo[0] / 2) * k * (vertical ? 1 : 1.3), 0, (py - d.lienzo[1] / 2) * k * (vertical ? 1.08 : 1.6));
      v.g.scale.setScalar(escalaNodo);
    }
    construirFlujos(escalaNodo);
    // dirección isométrica: elevación ~50° (escritorio) / 60° (vertical)
    const elev = THREE.MathUtils.degToRad(vertical ? 58 : 48), az = THREE.MathUtils.degToRad(vertical ? 0 : 0);
    dirBase.set(Math.sin(az) * Math.cos(elev), Math.sin(elev), Math.cos(az) * Math.cos(elev));
  }
  // ajusta la distancia para que nodos + etiquetas quepan en el contenedor
  const caja = new THREE.Box3();
  function encuadrar() {
    caja.makeEmpty();
    for (const v of nodos.values()) { const r = v.radio * escalaNodo * 1.1; caja.expandByPoint(v.g.position.clone().add(new THREE.Vector3(-r, 0, -r))); caja.expandByPoint(v.g.position.clone().add(new THREE.Vector3(r, 1.3, r))); }
    caja.getCenter(mira);
    const vertical = modo === 'alta';
    const margenX = vertical ? 0.9 : 0.86, margenArriba = 0.9, margenAbajo = vertical ? 0.86 : 0.8; // deja aire para etiquetas
    distancia = 12;
    const esquinas = []; for (let i = 0; i < 8; i++) esquinas.push(new THREE.Vector3(i & 1 ? caja.max.x : caja.min.x, i & 2 ? caja.max.y : caja.min.y, i & 4 ? caja.max.z : caja.min.z));
    for (let it = 0; it < 6; it++) {
      camara.position.copy(mira).addScaledVector(dirBase, distancia); camara.lookAt(mira); camara.updateMatrixWorld(); camara.updateProjectionMatrix();
      let mx = 0, arriba = 0, abajo = 0;
      for (const e of esquinas) { const p = e.clone().project(camara); mx = Math.max(mx, Math.abs(p.x)); arriba = Math.max(arriba, p.y); abajo = Math.max(abajo, -p.y); }
      const f = Math.max(mx / margenX, arriba / margenArriba, abajo / margenAbajo);
      distancia *= 0.35 + 0.65 * f;
    }
  }

  // ---------- etiquetas: proyección y separación ----------
  const v3 = new THREE.Vector3();
  function medirEtiquetas() { for (const v of nodos.values()) { v.ancho = v.et.offsetWidth; v.alto = v.et.offsetHeight; } }
  function colocarEtiquetas() {
    const lista = [...nodos.values()];
    for (const v of lista) {
      // ancla: borde frontal de la peana
      v3.copy(v.g.position); v3.z += v.radio * v.g.scale.x * 1.02; v3.project(camara);
      v.sx = (v3.x * 0.5 + 0.5) * ancho - v.ancho / 2;
      v.sy = (-v3.y * 0.5 + 0.5) * alto + 6;
    }
    // separa etiquetas solapadas (empuja en vertical y un poco en horizontal)
    for (let it = 0; it < 12; it++) {
      let mov = false;
      for (let i = 0; i < lista.length; i++) for (let j = i + 1; j < lista.length; j++) {
        const a = lista[i], b = lista[j]; const pad = 6;
        const ox = Math.min(a.sx + a.ancho, b.sx + b.ancho) - Math.max(a.sx, b.sx) + pad;
        const oy = Math.min(a.sy + a.alto, b.sy + b.alto) - Math.max(a.sy, b.sy) + pad;
        if (ox > 0 && oy > 0) {
          mov = true;
          if (oy < ox) { const s = (a.sy < b.sy ? -1 : 1) * oy / 2; a.sy += s; b.sy -= s; }
          else { const s = (a.sx < b.sx ? -1 : 1) * ox / 2; a.sx += s; b.sx -= s; }
        }
      }
      for (const v of lista) { v.sx = clamp(v.sx, 4, ancho - v.ancho - 4); v.sy = clamp(v.sy, 4, alto - v.alto - 4); }
      if (!mov) break;
    }
    for (const v of lista) v.et.style.transform = `translate(${Math.round(v.sx)}px, ${Math.round(v.sy)}px)`;
  }

  // ---------- resaltado ----------
  let foco = null;
  function resaltar(id) {
    if (id === foco) return; foco = id;
    raiz.classList.toggle('foco', !!id);
    const vecinos = new Set();
    for (const f of flujos) {
      const toca = !id || f.de === id || f.a === id;
      if (id && toca) { vecinos.add(f.de); vecinos.add(f.a); }
      f.mat.opacity = !id ? 0.85 : toca ? 1 : 0.08;
      f.activo = toca;
    }
    for (const v of nodos.values()) {
      const esta = v.n.id === id, vec = vecinos.has(v.n.id);
      v.et.classList.toggle('activa', esta); v.et.classList.toggle('vecina', vec && !esta);
      v.anilloMat.opacity = !id ? 0.45 : esta ? 1 : vec ? 0.7 : 0.12;
      v.cuerpo.position.y = esta ? 0.08 : 0;
    }
    pedirDibujo();
  }

  // ---------- interacción ----------
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  const parallax = { x: 0, y: 0, tx: 0, ty: 0 };
  const canvas = renderer.domElement;
  function idBajo(e) {
    const r = canvas.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camara); const h = ray.intersectObjects(hits, false)[0];
    return h ? h.object.userData.id : null;
  }
  const alMover = (e) => {
    if (e.pointerType === 'mouse') {
      const id = idBajo(e); canvas.style.cursor = id ? 'pointer' : ''; resaltar(id);
      const r = raiz.getBoundingClientRect(); parallax.tx = ((e.clientX - r.left) / r.width) * 2 - 1; parallax.ty = ((e.clientY - r.top) / r.height) * 2 - 1;
    }
  };
  const alSalir = () => { resaltar(null); parallax.tx = parallax.ty = 0; };
  const alTocar = (e) => { if (e.pointerType !== 'mouse') { const id = idBajo(e); resaltar(id === foco ? null : id); } };
  canvas.addEventListener('pointermove', alMover);
  canvas.addEventListener('pointerleave', alSalir);
  canvas.addEventListener('pointerup', alTocar);
  for (const v of nodos.values()) {
    const id = v.n.id;
    v.et.addEventListener('mouseenter', () => resaltar(id));
    v.et.addEventListener('mouseleave', () => resaltar(null));
    v.et.addEventListener('focus', () => resaltar(id));
    v.et.addEventListener('blur', () => resaltar(null));
    v.et.addEventListener('click', (e) => { if (e.pointerType && e.pointerType !== 'mouse') resaltar(foco === id ? null : id); });
  }

  // ---------- bucle ----------
  let activo = false, raf = 0, t = reducido ? 1.2 : 0, ultimo = 0, vivo = true, pendiente = false;
  const dirCam = new THREE.Vector3();
  function actualizar() {
    for (const a of animadores) a(t);
    // pulsos que viajan en el sentido del flujo
    for (const k in pulsosPorTipo) pulsosPorTipo[k].i = 0;
    for (const f of flujos) {
      const P = pulsosPorTipo[f.tipo];
      for (let j = 0; j < nPulsos; j++) {
        const u = (j / nPulsos + f.fase + t * 0.22) % 1; f.curva.getPointAt(u, v3);
        const s = (f.activo === false ? 0.012 : 0.034) * escalaNodo * Math.sin(Math.PI * u) + 0.004;
        ponerInst(P.im, P.i++, v3.x, v3.y, v3.z, s);
      }
    }
    for (const k in pulsosPorTipo) pulsosPorTipo[k].im.instanceMatrix.needsUpdate = true;
    // cámara: deriva muy leve + paralaje
    parallax.x += (parallax.tx - parallax.x) * 0.06; parallax.y += (parallax.ty - parallax.y) * 0.06;
    const deriva = reducido ? 0 : Math.sin(t * 0.15) * 0.03;
    dirCam.copy(dirBase).applyAxisAngle(THREE.Object3D.DEFAULT_UP, deriva + (reducido ? 0 : parallax.x * 0.05));
    dirCam.y += reducido ? 0 : -parallax.y * 0.03; dirCam.normalize();
    camara.position.copy(mira).addScaledVector(dirCam, distancia); camara.lookAt(mira);
    camara.updateMatrixWorld();
    colocarEtiquetas();
    renderer.render(escena, camara);
  }
  function bucle(ms) {
    if (!activo || !vivo) return;
    const dt = Math.min(0.05, ultimo ? (ms - ultimo) / 1000 : 0.016); ultimo = ms;
    if (!reducido) t += dt;
    actualizar(); raf = requestAnimationFrame(bucle);
  }
  function pedirDibujo() {
    if (activo && !reducido) return;
    if (pendiente || !vivo) return; pendiente = true;
    requestAnimationFrame(() => { pendiente = false; if (vivo) actualizar(); });
  }
  function redimensionar() {
    const r = raiz.getBoundingClientRect();
    ancho = Math.max(1, Math.round(r.width)); alto = Math.max(1, Math.round(r.height));
    renderer.setSize(ancho, alto, false); camara.aspect = ancho / alto; camara.updateProjectionMatrix();
    disponer(); encuadrar(); medirEtiquetas(); actualizar();
  }
  const ro = new ResizeObserver(() => redimensionar()); ro.observe(raiz);
  redimensionar();
  document.fonts?.ready.then(() => { if (vivo) { medirEtiquetas(); actualizar(); } });

  return {
    activa(on) {
      on = !!on && vivo;
      if (on === activo) return; activo = on; cancelAnimationFrame(raf); ultimo = 0;
      if (on && !reducido) raf = requestAnimationFrame(bucle); else if (on) actualizar();
    },
    redimensionar,
    destruir() {
      vivo = false; activo = false; cancelAnimationFrame(raf); ro.disconnect();
      canvas.removeEventListener('pointermove', alMover); canvas.removeEventListener('pointerleave', alSalir); canvas.removeEventListener('pointerup', alTocar);
      escena.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && !desechables.includes(o.geometry)) o.geometry.dispose(); });
      for (const f of flujos) f.mat.dispose();
      for (const x of desechables) x.dispose?.();
      envTex.dispose(); renderer.dispose(); renderer.forceContextLoss?.(); raiz.remove();
    },
    _resaltar: resaltar, // solo pruebas
  };
}
