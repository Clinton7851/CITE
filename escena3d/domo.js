// =============================================================================
// CITE Agroindustrial · Hidrógeno verde — escena 3D del domo (Three.js, módulo ES)
// «El agua como motor»: la planta es un engranaje, el eje es el domo y el domo es agua.
//
// API:
//   const escena = await crearEscena(contenedor, { reducido, movil });
//   escena.progreso(p)      // p 0..1 (scroll). Transiciones suaves y reversibles.
//   escena.redimensionar()  // llamar al cambiar el tamaño del contenedor
//   escena.activa(bool)     // pausa / reanuda el render
//   escena.destruir()
//
// Guion: 0–.25 planta-engranaje (cenital) · .25–.55 extrusión + esqueleto del domo
//        .55–.80 el agua es el motor · .80–1 la esfera de agua (piel de agua/vidrio)
// Datos geométricos: volumetria.json (trazado desde el plano y la lámina 34).
// =============================================================================
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

// ---------- modelos reales (GLB + Draco, convertidos desde los FBX de Revit) ----------
// Origen = centro de la base del domo; y arriba; norte = -z (igual que la escena).
// opciones.rutaModelos / opciones.rutaDraco permiten cambiar las rutas en la web publicada.
async function cargarModelos(opciones) {
  let rutaDraco = opciones.rutaDraco;
  if (!rutaDraco) {
    try { rutaDraco = import.meta.resolve('three/addons/libs/draco/gltf/'); }
    catch { rutaDraco = new URL('../../../01_librerias/three/vendor/three/addons/libs/draco/gltf/', import.meta.url).href; }
  }
  const base = opciones.rutaModelos || new URL('../media/modelos/', import.meta.url).href;
  const draco = new DRACOLoader(); draco.setDecoderPath(rutaDraco);
  const cargador = new GLTFLoader(); cargador.setDRACOLoader(draco);
  const nombres = { cupula: 'domo-cupula.glb', brazos: 'domo-brazos.glb', corona: 'domo-corona.glb', volumen: 'volumen.glb' };
  const claves = Object.keys(nombres);
  const res = await Promise.allSettled(claves.map((k) => cargador.loadAsync(new URL(nombres[k], base).href)));
  const out = {};
  res.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      const sc = r.value.scene; sc.updateMatrixWorld(true);
      sc.traverse((o) => { if (o.isMesh && !o.geometry.attributes.normal) o.geometry.computeVertexNormals(); });
      out[claves[i]] = sc;
    } else console.warn('[domo] sin modelo ' + claves[i] + ' (se usa la versión procedural)');
  });
  draco.dispose();
  return out;
}
// Malla por nombre dentro de un GLB
const malla = (sc, nombre) => { let m = null; sc?.traverse((o) => { if (!m && o.isMesh && (o.name === nombre || o.parent?.name === nombre)) m = o; }); return m; };

// Paleta NEUTRA
const C = {
  navy: new THREE.Color(0x070b24),
  cobalto: new THREE.Color(0x0038ff),
  cobalto2: new THREE.Color(0x1c58ff),
  agua: new THREE.Color(0x4f86ff),
  plata: new THREE.Color(0xd2d4d8),
  blanco: new THREE.Color(0xffffff),
};

// ---------- utilidades ----------
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const rad = (d) => (d * Math.PI) / 180;
// Planta (x este, n norte) -> mundo (x, altura y, z = -norte)
const P = (x, n, y = 0) => new THREE.Vector3(x, y, -n);
const polar = (r, aDeg, y = 0) => P(r * Math.cos(rad(aDeg)), r * Math.sin(rad(aDeg)), y);
const arco = (r, a0, a1, y = 0, paso = 2) => {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / paso));
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(polar(r, mix(a0, a1, i / n), y));
  return pts;
};
const circulo = (cx, cn, r, y = 0, n = 96) => {
  const pts = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; pts.push(P(cx + r * Math.cos(a), cn + r * Math.sin(a), y)); }
  return pts;
};

// ---------- material de línea luminosa ----------
// aU: 0..1 a lo largo de la línea (dibujo progresivo con uDraw)
// aD: distancia en metros (pulsos de agua que viajan con uTime)
const VS_LINEA = /* glsl */`
  attribute float aU; attribute float aD;
  varying float vU; varying float vD;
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
    vec3 col = mix(uColor, uPulseColor, clamp(pulso + cabeza, 0.0, 1.0));
    gl_FragColor = vec4(col, a);
  }`;

function materialLinea({ color = C.cobalto2, pulso = C.blanco, opacity = 0.6, flow = 0, speed = 0.6, gap = 14, head = 0.9 } = {}) {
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

// Geometría de polilínea con aU / aD. offsetD desplaza los pulsos (continuidad entre tramos).
function geoPolilinea(pts, offsetD = 0) {
  const pos = new Float32Array(pts.length * 3), aU = new Float32Array(pts.length), aD = new Float32Array(pts.length);
  let d = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) d += pts[i].distanceTo(pts[i - 1]);
    pts[i].toArray(pos, i * 3); aD[i] = d + offsetD;
  }
  for (let i = 0; i < pts.length; i++) aU[i] = d > 0 ? (aD[i] - offsetD) / d : 0;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
  g.setAttribute('aD', new THREE.BufferAttribute(aD, 1));
  return g;
}

// Textura radial para brillos (sprites aditivos)
function texturaBrillo() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(120,160,255,0.55)');
  gr.addColorStop(0.6, 'rgba(28,88,255,0.15)');
  gr.addColorStop(1, 'rgba(0,56,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// =============================================================================
export async function crearEscena(contenedor, opciones = {}) {
  const reducido = !!opciones.reducido;
  const movil = !!opciones.movil;

  const [datos, modelos] = await Promise.all([
    fetch(new URL('./volumetria.json', import.meta.url)).then((r) => r.json()),
    cargarModelos(opciones),
  ]);
  const D = datos.domo;
  const R = D.radio, H = D.altura;
  const th0 = Math.asin(D.coronaRadio / R);          // ángulo polar del óculo
  const yCorona = H * Math.cos(th0);                  // ≈ 15.7 m

  // ---------- renderer / escena / cámara ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, movil ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  if (getComputedStyle(contenedor).position === 'static') contenedor.style.position = 'relative';
  contenedor.appendChild(canvas);

  renderer.localClippingEnabled = true;
  const escena = new THREE.Scene();
  const camara = new THREE.PerspectiveCamera(32, 1, 0.5, 2000);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const entorno = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  escena.environment = entorno;
  pmrem.dispose();
  const luz = new THREE.DirectionalLight(0x9db4ff, 1.2); luz.position.set(-60, 90, 40); escena.add(luz);
  escena.add(new THREE.HemisphereLight(0x3a5cff, 0x02030a, 0.6));

  const raiz = new THREE.Group(); escena.add(raiz);
  const tiempo = { valor: 0 };
  const matsTiempo = [];                       // materiales con uTime
  const conTiempo = (m) => { matsTiempo.push(m); return m; };

  // ---------- suelo: retícula polar técnica ----------
  const matSuelo = conTiempo(new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 }, uColor: { value: C.cobalto2.clone() } },
    vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uOpacity; uniform vec3 uColor; varying vec2 vP;
      void main(){
        float r = length(vP); float a = atan(vP.y, vP.x);
        float dr = abs(fract(r/10.0 + 0.5) - 0.5) * 10.0;
        float ring = 1.0 - smoothstep(0.0, fwidth(r)*1.3, dr);
        float sec = 6.28318/72.0;
        float da = abs(fract(a/sec + 0.5) - 0.5) * sec * r;
        float rayo = (1.0 - smoothstep(0.0, fwidth(r)*1.3 + 0.02, da)) * step(30.0, r);
        float barrido = smoothstep(0.985, 1.0, cos(a - uTime*0.15)) * 0.6;
        float fade = 1.0 - smoothstep(55.0, 150.0, r);
        float al = (ring*0.22 + rayo*0.10 + barrido*0.08) * fade * uOpacity;
        gl_FragColor = vec4(uColor, al);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  const suelo = new THREE.Mesh(new THREE.PlaneGeometry(340, 340), matSuelo);
  suelo.rotation.x = -Math.PI / 2; suelo.position.set(15, -0.05, -20);
  raiz.add(suelo);

  // ---------- planta: contornos luminosos ----------
  const planta = new THREE.Group(); raiz.add(planta);
  const matPlanta = conTiempo(materialLinea({ color: C.agua, opacity: 0.9, gap: 30, speed: 0.4, flow: 0 }));
  const matPlantaSec = conTiempo(materialLinea({ color: C.plata, opacity: 0.32, head: 0.6 }));
  const addLinea = (pts, mat, grupo = planta, off = 0) => { const l = new THREE.Line(geoPolilinea(pts, off), mat); grupo.add(l); return l; };
  const contornoSector = (b, y = 0.05) => {
    const pts = [...arco(b.rExt, b.a0, b.a1, y), ...arco(b.rInt, b.a1, b.a0, y)];
    pts.push(pts[0].clone()); return pts;
  };
  const poli = (lista, y = 0.05, cerrar = true) => { const pts = lista.map(([x, n]) => P(x, n, y)); if (cerrar) pts.push(pts[0].clone()); return pts; };

  if (!modelos.volumen) {
    datos.bloques.forEach((b) => addLinea(contornoSector(b), matPlanta));
    addLinea(poli(datos.residencia.barra), matPlanta);
    addLinea(circulo(datos.residencia.circulo.x, datos.residencia.circulo.n, datos.residencia.circulo.r, 0.05), matPlanta);
  }
  addLinea(circulo(datos.circuloPublico.x, datos.circuloPublico.n, datos.circuloPublico.r, 0.05), matPlanta);
  addLinea(poli(datos.exportacion.patio), matPlantaSec);
  addLinea(poli(datos.exportacion.almacen), matPlanta);
  datos.estacionamientos.forEach((e) => addLinea(poli(e.poligono), matPlantaSec));
  datos.vialidad.forEach((v) => addLinea(poli(v, 0.05, false), matPlantaSec));
  // anillos del centro: domo, espejo de agua, circulación, cuenca central
  addLinea(circulo(0, 0, R, 0.08, 128), matPlanta);
  addLinea(circulo(0, 0, datos.espejoAgua.radio, 0.08, 160), matPlanta);
  addLinea(circulo(0, 0, datos.anilloCirculacion.rExt, 0.06, 160), matPlantaSec);
  addLinea(circulo(0, 0, D.cuencaCentralRadio, 0.1, 64), matPlanta);
  datos.puentes.forEach((pt) => {
    for (const s of [-1.2, 1.2]) {
      const a = rad(pt.ang), px = -Math.sin(a) * s, pn = Math.cos(a) * s;
      addLinea([P(Math.cos(a) * pt.r0 + px, Math.sin(a) * pt.r0 + pn, 0.12), P(Math.cos(a) * pt.r1 + px, Math.sin(a) * pt.r1 + pn, 0.12)], matPlantaSec);
    }
  });

  // ---------- engranajes (dientes) ----------
  const engranajes = new THREE.Group(); raiz.add(engranajes);
  const matEngranaje = conTiempo(materialLinea({ color: C.cobalto2, pulso: C.blanco, opacity: 0.7, gap: 9, speed: 1.2, flow: 0 }));
  const dentado = (r1, r2, dientes, y) => {
    const pts = [], paso = 360 / dientes;
    for (let i = 0; i < dientes; i++) {
      const a = i * paso;
      pts.push(polar(r1, a, y), polar(r2, a + paso * 0.12, y), polar(r2, a + paso * 0.5, y), polar(r1, a + paso * 0.62, y));
    }
    pts.push(pts[0].clone()); return pts;
  };
  const engInt = new THREE.Group(), engExt = new THREE.Group();
  engInt.add(new THREE.Line(geoPolilinea(dentado(26.2, 27.6, 64, 0.15)), matEngranaje));
  engExt.add(new THREE.Line(geoPolilinea(dentado(61.5, 63.0, 120, 0.1)), matEngranaje));
  // marcas tipo dial en el anillo exterior
  const marcas = [];
  for (let i = 0; i < 180; i++) { const a = i * 2, l = i % 15 === 0 ? 3.2 : 1.2; marcas.push(polar(63.6, a, 0.1), polar(63.6 + l, a, 0.1)); }
  const geoMarcas = new THREE.BufferGeometry().setFromPoints(marcas);
  const matMarcas = new THREE.LineBasicMaterial({ color: C.plata, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
  engExt.add(new THREE.LineSegments(geoMarcas, matMarcas));
  engranajes.add(engInt, engExt);

  // ---------- espejo de agua (estanque) ----------
  const matEstanque = conTiempo(new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAgua: { value: 0 }, uOpacity: { value: 0 }, uR: { value: datos.espejoAgua.radio }, uBorde: { value: 1 } },
    vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uAgua, uOpacity, uR, uBorde; varying vec2 vP;
      void main(){
        float r = length(vP); float a = atan(vP.y, vP.x);
        float ondas = sin(r*1.6 - uTime*2.2 + sin(a*6.0 + uTime*0.4)*0.8);
        float ondas2 = sin(r*0.7 - uTime*1.1);
        float brillo = smoothstep(0.75, 1.0, ondas) * (0.25 + 0.75*uAgua) * (0.4 + 0.6*smoothstep(0.0,1.0,ondas2));
        float borde = smoothstep(uR-1.2, uR, r) * 0.8 * uBorde;
        vec3 base = mix(vec3(0.010, 0.020, 0.09), vec3(0.02, 0.07, 0.32), smoothstep(5.0, uR, r));
        vec3 col = base + vec3(0.10, 0.30, 1.0) * (brillo*0.55 + borde) ;
        gl_FragColor = vec4(col, uOpacity * (0.88 + 0.1*brillo));
      }`,
    transparent: true, depthWrite: false,
  }));
  const estanque = new THREE.Mesh(new THREE.CircleGeometry(datos.espejoAgua.radio, 128), matEstanque);
  estanque.rotation.x = -Math.PI / 2; estanque.position.y = 0.02; estanque.renderOrder = -1;
  raiz.add(estanque);

  // ---------- bloques extruidos ----------
  const bloques = [];
  const matBloque = new THREE.MeshStandardMaterial({
    color: 0x0b1238, metalness: 0.35, roughness: 0.45, envMapIntensity: 0.28,
    transparent: true, opacity: 0.62, depthWrite: false, emissive: 0x030a3a,
  });
  const matArista = new THREE.LineBasicMaterial({ color: C.plata, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const matTecho = conTiempo(materialLinea({ color: C.cobalto2, pulso: C.blanco, opacity: 0.0, gap: 16, speed: 0.9, flow: 0, head: 0 }));
  const crearBloque = (forma, altura, contornoTecho, orden) => {
    const geo = new THREE.ExtrudeGeometry(forma, { depth: altura, bevelEnabled: false, curveSegments: 48 });
    geo.rotateX(-Math.PI / 2);
    const g = new THREE.Group();
    const m = new THREE.Mesh(geo, matBloque);
    const aristas = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), matArista);
    g.add(m, aristas);
    if (contornoTecho) g.add(new THREE.Line(geoPolilinea(contornoTecho.map((v) => v.setY(altura + 0.05))), matTecho));
    g.scale.y = 0.002;
    raiz.add(g);
    bloques.push({ g, orden });
  };
  const formaSector = (b) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, b.rExt, rad(b.a0), rad(b.a1), false);
    s.absarc(0, 0, b.rInt, rad(b.a1), rad(b.a0), true);
    s.closePath(); return s;
  };
  const formaPoli = (lista) => new THREE.Shape(lista.map(([x, n]) => new THREE.Vector2(x, n)));
  const formaCirc = (x, n, r) => { const s = new THREE.Shape(); s.absarc(x, n, r, 0, Math.PI * 2, false); return s; };
  // radios reales de la franja de agua producción / laboratorios
  const EP = datos.espejoProduccion;
  let rLab = EP.rInt, rProd = EP.rExt;
  if (modelos.volumen) {
    // Volumetría real (VOLUMEN.fbx): masas de producción, laboratorios, público, aulas+administración y residencia
    const orden = { laboratorios: 0, produccion: 1, publico: 2, 'aulas-admin': 3, residencia: 5 };
    const radios = (m, fn) => { const p = m.geometry.attributes.position, v = new THREE.Vector3(); let r = fn === Math.min ? Infinity : 0;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const a = Math.atan2(-v.z, v.x) * 180 / Math.PI; if (a > 60 && a < 120) r = fn(r, Math.hypot(v.x, v.z)); } return r; };
    const mLab = malla(modelos.volumen, 'laboratorios'), mProd = malla(modelos.volumen, 'produccion');
    if (mLab) rLab = radios(mLab, Math.max);
    if (mProd) rProd = radios(mProd, Math.min);
    modelos.volumen.traverse((o) => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
      const g = new THREE.Group();
      g.add(new THREE.Mesh(geo, matBloque), new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), matArista));
      g.scale.y = 0.002; raiz.add(g);
      bloques.push({ g, orden: orden[o.name] ?? orden[o.parent?.name] ?? 4 });
    });
  } else {
    datos.bloques.forEach((b, i) => crearBloque(formaSector(b), b.altura, contornoSector(b), i));
    const res = datos.residencia;
    crearBloque(formaPoli(res.barra), res.altura, null, 5);
    crearBloque(formaCirc(res.circulo.x, res.circulo.n, res.circulo.r), res.altura * 0.7, null, 5.5);
  }

  // ---------- franja de agua entre laboratorios y producción (~10 m) con puente central ----------
  const matFranja = conTiempo(matEstanque.clone());
  matFranja.uniforms = THREE.UniformsUtils.clone(matEstanque.uniforms); matFranja.uniforms.uR.value = 30; matFranja.uniforms.uBorde.value = 0.22;
  {
    const s = new THREE.Shape();
    s.absarc(0, 0, rProd - 0.3, rad(EP.a0), rad(EP.a1), false);
    s.absarc(0, 0, rLab + 0.3, rad(EP.a1), rad(EP.a0), true);
    const franja = new THREE.Mesh(new THREE.ShapeGeometry(s, 64), matFranja);
    franja.rotation.x = -Math.PI / 2; franja.position.y = 0.03; franja.renderOrder = -1;
    raiz.add(franja);
    addLinea([...arco(rProd - 0.3, EP.a0, EP.a1, 0.06), ...arco(rLab + 0.3, EP.a1, EP.a0, 0.06), polar(rProd - 0.3, EP.a0, 0.06)], matPlanta);
    // puente / corredor central (eje norte)
    const ancho = EP.puente, largo = rProd - rLab;
    const geoP = new THREE.BoxGeometry(ancho, 0.5, largo); geoP.translate(0, 0.25, -(rLab + largo / 2));
    const puente = new THREE.Group();
    puente.add(new THREE.Mesh(geoP, matBloque), new THREE.LineSegments(new THREE.EdgesGeometry(geoP), matArista));
    raiz.add(puente);
  }
  crearBloque(formaCirc(datos.circuloPublico.x, datos.circuloPublico.n, datos.circuloPublico.r), datos.circuloPublico.altura, null, 6);
  crearBloque(formaPoli(datos.exportacion.almacen), datos.exportacion.alturaAlmacen, null, 6.5);

  // ---------- domo: esqueleto triangulado ----------
  const domo = new THREE.Group(); raiz.add(domo);
  const ptoDomo = (th, ph, k = 1) => new THREE.Vector3(k * R * Math.sin(th) * Math.cos(ph), k * H * Math.cos(th), -k * R * Math.sin(th) * Math.sin(ph));
  {
    const anillos = 15, N = 54, seg = [];
    const th = (i) => mix(Math.PI / 2, th0, i / anillos);
    const v = (i, j) => ptoDomo(th(i), ((j + (i % 2) * 0.5) / N) * Math.PI * 2);
    for (let i = 0; i <= anillos; i++) {
      for (let j = 0; j < N; j++) {
        seg.push(v(i, j), v(i, j + 1));
        if (i < anillos) {
          seg.push(v(i, j), v(i + 1, j));
          seg.push(v(i, j), v(i + 1, i % 2 === 0 ? j - 1 : j + 1));
        }
      }
    }
    const pos = new Float32Array(seg.length * 3), aU = new Float32Array(seg.length), aD = new Float32Array(seg.length);
    seg.forEach((p, k) => { p.toArray(pos, k * 3); aU[k] = p.y / H; aD[k] = H - p.y; });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
    g.setAttribute('aD', new THREE.BufferAttribute(aD, 1));
    var matReticula = conTiempo(materialLinea({ color: C.plata, pulso: C.agua, opacity: 0.32, gap: 4.5, speed: 0.5, flow: 0, head: 1.2 }));
    const reticula = new THREE.LineSegments(g, matReticula);
    reticula.visible = !modelos.cupula;   // con la cúpula real, la retícula procedural se oculta
    domo.add(reticula);
  }

  // Brazos reticulados (6) con giro helicoidal: tubo cromado + cordón interior + celosía
  const curvaBrazo = (ph0, k0 = 0.92, giro = 0) => {
    const pts = [];
    for (let i = 0; i <= 48; i++) {
      const s = i / 48, th = mix(Math.PI / 2, th0, s), e = s * s * s;
      const k = mix(k0, 1.0, e);
      pts.push(ptoDomo(th, ph0 + giro * s, 1).multiply(new THREE.Vector3(k, k, k)));
    }
    return new THREE.CatmullRomCurve3(pts);
  };
  const matBrazo = new THREE.MeshStandardMaterial({ color: 0x8a90a0, metalness: 1.0, roughness: 0.3, envMapIntensity: 0.9, transparent: true });
  const brazos = [], trazosTubos = [];
  const matCelosia = conTiempo(materialLinea({ color: C.plata, opacity: 0.45, head: 1.0 }));
  const matTuberia = conTiempo(materialLinea({ color: C.cobalto2, pulso: C.blanco, opacity: 0.0, gap: 3.2, speed: 1.4, flow: 0, head: 0 }));
  for (let b = 0; b < D.brazos; b++) {
    const ph = rad(D.anguloPrimerBrazo + b * (360 / D.brazos));
    const c1 = curvaBrazo(ph, 0.93), c2 = curvaBrazo(ph, 0.86);
    const tubo = new THREE.TubeGeometry(c1, 96, 0.17, 8, false);
    tubo.setDrawRange(0, 0);
    const mt = new THREE.Mesh(tubo, matBrazo); domo.add(mt); mt.visible = !modelos.brazos;
    const tubo2 = new THREE.TubeGeometry(c2, 96, 0.09, 6, false);
    tubo2.setDrawRange(0, 0);
    const mt2 = new THREE.Mesh(tubo2, matBrazo); domo.add(mt2); mt2.visible = !modelos.brazos;
    // celosía en zigzag entre ambos cordones
    const zz = [];
    for (let i = 0; i <= 40; i++) zz.push((i % 2 ? c1 : c2).getPoint(i / 40));
    if (!modelos.brazos) domo.add(new THREE.Line(geoPolilinea(zz), matCelosia));
    // tubería de agua Ø200 (sube por el brazo): pulsos ascendentes
    const tub = c2.getPoints(80).map((p) => p.multiplyScalar(0.995));
    domo.add(new THREE.Line(geoPolilinea(tub), matTuberia));
    trazosTubos.push({ pts: tub, off: 0 });
    brazos.push({ tubo, tubo2 });
  }

  // Corona del óculo (Ø 6.3 m) + labio inferior
  const matCorona = new THREE.MeshStandardMaterial({ color: 0xdfe2ea, metalness: 1.0, roughness: 0.18, envMapIntensity: 1.5, emissive: 0x0a2cff, emissiveIntensity: 0 });
  const corona = new THREE.Group(); domo.add(corona);
  const t1 = new THREE.Mesh(new THREE.TorusGeometry(D.coronaRadio, 0.32, 10, 96), matCorona);
  const t2 = new THREE.Mesh(new THREE.TorusGeometry(D.coronaRadio * 0.97, 0.14, 8, 96), matCorona);
  t1.rotation.x = t2.rotation.x = Math.PI / 2; t1.position.y = yCorona; t2.position.y = yCorona - 0.75;
  corona.add(t1, t2); corona.scale.setScalar(0.001);

  // ---------- piezas reales del domo: cúpula (se arma de la base al óculo), brazos y corona ----------
  const planoArma = new THREE.Plane(new THREE.Vector3(0, -1, 0), -1);
  const matCupula = new THREE.MeshStandardMaterial({
    color: 0xaeb6c8, metalness: 1.0, roughness: 0.3, envMapIntensity: 1.0,
    emissive: 0x0a1f7a, emissiveIntensity: 0.35, side: THREE.DoubleSide, clippingPlanes: [planoArma],
    transparent: true,
  });
  // En el último tramo la retícula de cromo se vuelve agua: más azul y translúcida
  const colorCromo = matCupula.color.clone();
  const colorAguaCupula = new THREE.Color(0x3f6dff);
  const brazosReales = [];
  if (modelos.cupula) {
    modelos.cupula.traverse((o) => { if (o.isMesh) o.material = matCupula; });
    domo.add(modelos.cupula);
  }
  if (modelos.brazos) {
    const piezas = []; modelos.brazos.traverse((o) => { if (o.isMesh) piezas.push(o); });
    piezas.forEach((o) => {
      o.material = matBrazo;
      o.geometry.computeBoundingBox();
      const c = o.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld);
      const ang = Math.atan2(c.z, c.x);
      const g = new THREE.Group(); g.add(o); domo.add(g); g.visible = false;
      brazosReales.push({ g, dir: new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang)), ang });
    });
    // entran en orden de giro (antihorario en planta)
    brazosReales.sort((a, b) => ((-a.ang + 2 * Math.PI) % (2 * Math.PI)) - ((-b.ang + 2 * Math.PI) % (2 * Math.PI)));
  }
  if (modelos.corona) {
    t1.visible = t2.visible = false;
    modelos.corona.traverse((o) => { if (o.isMesh) o.material = matCorona; });
    corona.add(modelos.corona);
  }

  // Nervios de agua sobre la piel (bajan del óculo hacia la base)
  const matNervios = conTiempo(materialLinea({ color: C.cobalto2, pulso: C.agua, opacity: 0.0, gap: 5, speed: 0.9, flow: 0, head: 0 }));
  for (let b = 0; b < 12; b++) {
    const ph = rad(b * 30 + 15), pts = [];
    for (let i = 0; i <= 40; i++) pts.push(ptoDomo(mix(th0, Math.PI / 2, i / 40), ph, 1.008));
    domo.add(new THREE.Line(geoPolilinea(pts), matNervios));
  }

  // ---------- agua: cascada desde la corona (partículas en GPU) ----------
  const porBoquilla = movil ? 9 : 22;
  const nCascada = D.boquillas * porBoquilla;
  const semillas = new Float32Array(nCascada * 3);
  for (let i = 0; i < nCascada; i++) {
    const boq = i % D.boquillas;
    semillas[i * 3] = (boq / D.boquillas) * Math.PI * 2 + (Math.random() - 0.5) * 0.02;
    semillas[i * 3 + 1] = Math.random();
    semillas[i * 3 + 2] = Math.random();
  }
  const geoCascada = new THREE.BufferGeometry();
  geoCascada.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nCascada * 3), 3));
  geoCascada.setAttribute('aSeed', new THREE.BufferAttribute(semillas, 3));
  const matCascada = conTiempo(new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uAgua: { value: 0 }, uPix: { value: 1 },
      uTop: { value: yCorona - 0.9 }, uBot: { value: 0.25 }, uR: { value: D.coronaRadio * 0.95 },
    },
    vertexShader: /* glsl */`
      attribute vec3 aSeed; uniform float uTime, uAgua, uPix, uTop, uBot, uR; varying float vA;
      void main(){
        float t = fract(aSeed.y + uTime * (0.32 + 0.22 * aSeed.z));
        float r = uR * (1.0 - 0.22 * t) + (aSeed.z - 0.5) * 0.28;
        float y = mix(uTop, uBot, t * t);
        vec3 p = vec3(cos(aSeed.x) * r, y, -sin(aSeed.x) * r);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uPix * (0.55 + 0.6 * aSeed.z) * 240.0 / -mv.z, 1.5, 10.0);
        vA = uAgua * (0.35 + 0.65 * (1.0 - t)) * smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.93, 1.0, t));
      }`,
    fragmentShader: /* glsl */`
      varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * vA;
        gl_FragColor = vec4(mix(vec3(0.25, 0.48, 1.0), vec3(0.92, 0.95, 1.0), smoothstep(0.25, 0.0, d)), a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  const cascada = new THREE.Points(geoCascada, matCascada);
  cascada.frustumCulled = false;
  domo.add(cascada);

  // Anillos de salpicadura en la cuenca central
  const matSalpica = conTiempo(materialLinea({ color: C.agua, opacity: 0.0, head: 0 }));
  const salpicas = [0, 1, 2].map(() => {
    const l = new THREE.Line(geoPolilinea(circulo(0, 0, 1, 0.2, 64)), matSalpica);
    domo.add(l); return l;
  });

  // ---------- rutas del agua hacia los bloques ----------
  const rutas = new THREE.Group(); raiz.add(rutas);
  const matRutas = conTiempo(materialLinea({ color: new THREE.Color(0x2f6bff), pulso: C.blanco, opacity: 0.0, gap: 11, speed: 1.0, flow: 0, head: 1.2 }));
  const trazosRutas = [];
  const addRuta = (pts, off) => { addLinea(pts, matRutas, rutas, off); trazosRutas.push({ pts, off }); };
  datos.rutasAgua.radiales.forEach((r) => addRuta([polar(R, r.ang, 0.35), polar(r.r1, r.ang, 0.35)], R));
  datos.rutasAgua.arcos.forEach((a) => {
    const medio = (a.a0 + a.a1) / 2;
    // dos ramas desde el centro del arco hacia los extremos (el agua se reparte)
    addRuta(arco(a.r, medio, a.a0, 0.35), a.r);
    addRuta(arco(a.r, medio, a.a1, 0.35), a.r);
  });
  // el agua llega a la franja entre laboratorios y producción y se reparte por ella
  { const rm = (rLab + rProd) / 2; addRuta(arco(rm, 90, EP.a0 + 2, 0.35), rm); addRuta(arco(rm, 90, EP.a1 - 2, 0.35), rm); }

  // Pulsos gruesos (puntos aditivos) sobre las rutas y las tuberías de los brazos:
  // las líneas WebGL miden 1 px; los puntos dan cuerpo luminoso al agua en movimiento.
  const matsPix = [];
  const pulsosPuntos = (trazos, paso, gap, speed, tam, col = new THREE.Color(0.18, 0.42, 1.0), padre = raiz) => {
    const P3 = [], U = [], Dd = [];
    for (const { pts, off } of trazos) {
      let total = 0; for (let i = 1; i < pts.length; i++) total += pts[i].distanceTo(pts[i - 1]);
      let d = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], l = a.distanceTo(b);
        for (let s = 0; s < l; s += paso) {
          const q = a.clone().lerp(b, s / l); P3.push(q.x, q.y, q.z); U.push((d + s) / total); Dd.push(d + s + off);
        }
        d += l;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P3, 3));
    g.setAttribute('aU', new THREE.Float32BufferAttribute(U, 1));
    g.setAttribute('aD', new THREE.Float32BufferAttribute(Dd, 1));
    const m = conTiempo(new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uDraw: { value: 0 }, uFlow: { value: 0 }, uGap: { value: gap }, uSpeed: { value: speed }, uTam: { value: tam }, uPix: { value: 1 }, uCol: { value: col } },
      vertexShader: /* glsl */`
        attribute float aU; attribute float aD; uniform float uTime, uDraw, uFlow, uGap, uSpeed, uTam, uPix; varying float vA;
        void main(){
          float f = fract(aD / uGap - uTime * uSpeed);
          vA = smoothstep(0.80, 1.0, f) * uFlow * step(aU, uDraw);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = vA > 0.001 ? clamp(uTam * uPix * 900.0 / -mv.z, 2.0, 18.0) : 0.0;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uCol; varying float vA;
        void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d) * vA;
          gl_FragColor = vec4(mix(uCol, vec3(1.0), smoothstep(0.3, 0.0, d) * 0.85), a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; padre.add(pts);
    matsPix.push(m);
    return m;
  };
  const matPulsosRutas = pulsosPuntos(trazosRutas, movil ? 0.8 : 0.45, 11, 1.0, 2.4);
  const matPulsosTubos = pulsosPuntos(trazosTubos, movil ? 0.4 : 0.22, 3.2, 1.4, 0.9);

  // ---------- piel de agua / vidrio ----------
  const geoPiel = new THREE.SphereGeometry(1, 128, 48, 0, Math.PI * 2, th0, Math.PI / 2 - th0);
  const matPiel = conTiempo(new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPiel: { value: 0 } },
    vertexShader: /* glsl */`
      uniform float uTime; varying vec3 vN; varying vec3 vW; varying vec3 vL;
      void main(){
        vL = position;
        float ph = atan(position.z, position.x);
        vec3 p = position + normal * 0.004 * sin(ph * 24.0 + position.y * 30.0 - uTime * 2.0);
        vec4 w = modelMatrix * vec4(p, 1.0);
        vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uPiel; varying vec3 vN; varying vec3 vW; varying vec3 vL;
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
        float fr = pow(1.0 - abs(dot(N, V)), 2.4);
        float ph = atan(vL.z, vL.x); float h = vL.y;
        // hilos de agua que bajan por la piel
        float hilo = smoothstep(0.86, 1.0, sin(ph * 72.0 + sin(h * 9.0 + uTime * 0.7) * 0.9));
        float baja = smoothstep(0.0, 0.25, fract(h * 3.0 + uTime * 0.55)) * (1.0 - smoothstep(0.25, 1.0, fract(h * 3.0 + uTime * 0.55)));
        float caus = sin(ph * 14.0 + uTime * 1.1 + h * 22.0) * sin(h * 26.0 - uTime * 1.7 + ph * 5.0);
        caus = smoothstep(0.45, 1.0, caus);
        vec3 col = mix(vec3(0.0, 0.12, 0.65), vec3(0.80, 0.86, 1.0), fr);
        float a = uPiel * (0.2 + 0.72 * fr + 0.3 * caus + 0.4 * hilo * baja);
        gl_FragColor = vec4(col + vec3(0.3, 0.45, 1.0) * caus * 0.25, a * (gl_FrontFacing ? 1.0 : 0.45));
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  }));
  const piel = new THREE.Mesh(geoPiel, matPiel);
  piel.scale.set(R * 1.012, H * 1.012, R * 1.012); piel.visible = false;
  domo.add(piel);

  const texBrillo = texturaBrillo();
  const brillo = (escala, color) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texBrillo, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.setScalar(escala); return s;
  };
  // =====================================================================
  // E · La piel produce energía: paneles FV triangulares (lámina 37) + sol + corriente
  // =====================================================================
  const COL_ENERGIA = new THREE.Color(0xffe7c2), COL_DATOS = new THREE.Color(0xa8d4ff);
  const capaE = new THREE.Group(); raiz.add(capaE);
  const anillosFV = 14, NFV = movil ? 36 : 48;
  const matFV = conTiempo(new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFV: { value: 0 }, uSol: { value: 0 }, uAlfa: { value: 1 } },
    vertexShader: /* glsl */`
      attribute vec3 aCentro; attribute float aAnillo; attribute vec3 aBari;
      uniform float uFV; varying vec3 vB; varying float vE; varying vec3 vN; varying vec3 vW; varying float vA;
      void main(){
        float e = clamp((uFV * 1.25 - aAnillo) * 4.0, 0.0, 1.0);   // se encienden por anillos desde la corona
        vE = e; vB = aBari; vA = aAnillo;
        vec3 p = aCentro + (position - aCentro) * (0.9 * e);         // el panel «se voltea» y crece desde su centro
        vN = normalize(aCentro);
        vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uSol, uAlfa; varying vec3 vB; varying float vE; varying vec3 vN; varying vec3 vW; varying float vA;
      void main(){
        if (vE < 0.01) discard;
        float borde = 1.0 - smoothstep(0.0, 0.06, min(vB.x, min(vB.y, vB.z)));
        float rejilla = smoothstep(0.92, 1.0, abs(sin((vB.x - vB.y) * 28.0))) * 0.35;  // celdas finas
        vec3 V = normalize(cameraPosition - vW);
        float fr = pow(1.0 - abs(dot(normalize(vN), V)), 2.0);
        float barrido = smoothstep(0.96, 1.0, sin(vW.y * 0.5 - uTime * 1.6 + atan(vW.z, vW.x) * 2.0));
        vec3 col = vec3(0.02, 0.055, 0.24) + vec3(0.07, 0.2, 0.72) * (rejilla * 1.4 + fr * 0.6)
                 + vec3(1.0, 0.86, 0.62) * (barrido * 0.55 * uSol + borde * 0.42);
        float flash = (1.0 - smoothstep(0.6, 1.0, vE)) * vE * 2.0;   // destello al encenderse
        col += vec3(1.0, 0.92, 0.8) * flash;
        gl_FragColor = vec4(col, vE * 0.94 * uAlfa);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  {
    const pos = [], cen = [], ani = [], bar = [];
    const th = (i) => mix(Math.PI / 2, th0, i / anillosFV);
    const v = (i, j) => ptoDomo(th(i), ((j + (i % 2) * 0.5) / NFV) * Math.PI * 2, 1.025);
    const tri = (a, b, c, i) => {
      const ce = a.clone().add(b).add(c).multiplyScalar(1 / 3);
      [a, b, c].forEach((q, k) => { pos.push(q.x, q.y, q.z); cen.push(ce.x, ce.y, ce.z); ani.push(1 - i / anillosFV); bar.push(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0); });
    };
    for (let i = 0; i < anillosFV; i++) for (let j = 0; j < NFV; j++) {
      const o = i % 2 === 0 ? 0 : 1;
      tri(v(i, j), v(i, j + 1), v(i + 1, j - 1 + o), i + 0.5);
      tri(v(i, j + 1), v(i + 1, j + o), v(i + 1, j - 1 + o), i + 0.5);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aCentro', new THREE.Float32BufferAttribute(cen, 3));
    g.setAttribute('aAnillo', new THREE.Float32BufferAttribute(ani, 1));
    g.setAttribute('aBari', new THREE.Float32BufferAttribute(bar, 3));
    const fv = new THREE.Mesh(g, matFV); fv.renderOrder = 3; fv.frustumCulled = false; capaE.add(fv);
  }
  // Sol: halo cálido arriba y rayos que bajan hasta la piel
  const matSol = conTiempo(materialLinea({ color: COL_ENERGIA, pulso: C.blanco, opacity: 0, gap: 9, speed: 1.1, flow: 0, head: 0 }));
  for (let i = 0; i < 14; i++) {
    const ph = (i / 14) * Math.PI * 2 + 0.2, th = mix(0.25, 1.15, (i * 0.37) % 1);
    const fin = ptoDomo(th, ph, 1.03);
    capaE.add(new THREE.Line(geoPolilinea([fin.clone().add(new THREE.Vector3(-8, 60, 6)), fin]), matSol));
  }
  // Corriente: baja por la cúpula (meridianos) y sale hacia todo el conjunto (distinta del agua)
  const matEnergia = conTiempo(materialLinea({ color: COL_ENERGIA, pulso: C.blanco, opacity: 0, gap: 7, speed: 1.6, flow: 0, head: 1.0 }));
  const trazosEnergia = [];
  const addEnergia = (pts, off) => { capaE.add(new THREE.Line(geoPolilinea(pts, off), matEnergia)); trazosEnergia.push({ pts, off }); };
  for (let b = 0; b < 6; b++) {
    const ph = rad(b * 60 + 30), pts = [];
    for (let i = 0; i <= 30; i++) pts.push(ptoDomo(mix(th0, Math.PI / 2, i / 30), ph, 1.04));
    addEnergia(pts, 0);
  }
  const hDom = H * 1.2;
  const destinosE = [[75, 46, 7.5], [105, 46, 7.5], [80, 86, 13], [100, 86, 13], [133 - 4, 86, 13], [47 + 4, 86, 13], [165, 44, 6.5], [205, 44, 6.5], [255, 45, 7], [315, 45, 7], [10, 50, 7.5], [350, 50, 7.5]];
  destinosE.forEach(([a, r, h]) => addEnergia([polar(R + 0.5, a, 0.7), polar(r * 0.7, a, 0.9), polar(r, a, h * 0.6 + 0.9)], hDom));
  // bombas del estanque (anillo de 6 bombas en el borde del espejo de agua)
  for (let b = 0; b < 6; b++) addEnergia([polar(R + 0.5, b * 60 + 30, 0.6), polar(datos.espejoAgua.radio - 0.5, b * 60 + 30, 0.6)], hDom);
  // Mar: columna de agua oscilante junto a producción (conceptual, lámina 39)
  const OWC = datos.energiaMar;
  const owc = new THREE.Group(); owc.position.copy(P(OWC.x, OWC.n, 0)); capaE.add(owc);
  const matOWC = new THREE.LineBasicMaterial({ color: COL_ENERGIA, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const camaraOWC = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CylinderGeometry(4, 4, 10, 24, 1, true), 1), matOWC);
  camaraOWC.position.y = 3; owc.add(camaraOWC);
  const turbina = new THREE.Group(); turbina.position.y = 9.2; owc.add(turbina);
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; turbina.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(Math.cos(a) * 3, 0.4, Math.sin(a) * 3)]), matOWC)); }
  const nivelOWC = new THREE.Mesh(new THREE.CircleGeometry(3.8, 32), new THREE.MeshBasicMaterial({ color: 0x1c58ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  nivelOWC.rotation.x = -Math.PI / 2; owc.add(nivelOWC);
  const rutaMar = OWC.ruta.map(([x, n, y]) => P(x, n, y));
  addEnergia(rutaMar, 0);
  const matPulsosE = pulsosPuntos(trazosEnergia, movil ? 0.9 : 0.5, 7, 1.6, 1.6, COL_ENERGIA.clone().multiplyScalar(0.9), capaE);
  const brilloSol = brillo(70, 0xffe0b0); brilloSol.position.set(-8, 62, 6); capaE.add(brilloSol);

  // =====================================================================
  // F · Un cerebro bajo el agua: centro de datos de IA bajo el domo (lámina 36, paso 7)
  // =====================================================================
  const capaF = new THREE.Group(); raiz.add(capaF); capaF.visible = false;
  const yS = -9.5, rSala = 11;      // sala circular bajo el espejo de agua (esquemática)
  const matCorte = new THREE.MeshBasicMaterial({ color: 0x050a26, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const matCorteLin = new THREE.LineBasicMaterial({ color: C.plata, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  // terreno cortado: anillo de tierra de 270° (el sector abierto mira a la cámara)
  const abertura = rad(110);
  const muro = new THREE.CylinderGeometry(datos.espejoAgua.radio, datos.espejoAgua.radio, 15, 64, 1, true, 2.9 + abertura / 2, Math.PI * 2 - abertura);
  const sueloT = new THREE.CircleGeometry(datos.espejoAgua.radio, 64); sueloT.rotateX(-Math.PI / 2);
  const tierra = new THREE.Group(); tierra.position.y = -7.5; capaF.add(tierra);
  tierra.add(new THREE.Mesh(muro, matCorte), new THREE.LineSegments(new THREE.EdgesGeometry(muro, 30), matCorteLin));
  const fondo = new THREE.Mesh(sueloT, matCorte); fondo.position.y = -7.5; tierra.add(fondo);
  // sala
  const sala = new THREE.Group(); sala.position.y = yS; capaF.add(sala);
  sala.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CylinderGeometry(rSala, rSala, 5, 72, 1, true), 1), matCorteLin));
  const piso = new THREE.Mesh(new THREE.CircleGeometry(rSala, 72), new THREE.MeshBasicMaterial({ color: 0x0a1a5a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  piso.rotation.x = -Math.PI / 2; piso.position.y = -2.5; sala.add(piso);
  const nRacks = movil ? 28 : 40, rRack = 7.8;
  const geoRack = new THREE.BoxGeometry(0.7, 2.6, 1.2); geoRack.translate(0, -1.2, 0);
  const matRack = new THREE.MeshStandardMaterial({ color: 0x10162e, metalness: 0.7, roughness: 0.35, envMapIntensity: 0.6, transparent: true, opacity: 0 });
  const racks = new THREE.InstancedMesh(geoRack, matRack, nRacks);
  const geoLed = new THREE.PlaneGeometry(0.55, 2.3); geoLed.translate(0, -1.2, 0);
  const fases = new Float32Array(nRacks);
  const matLed = conTiempo(new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uF: { value: 0 } },
    vertexShader: `attribute float aFase; varying vec2 vUv; varying float vF;
      void main(){ vUv = uv; vF = aFase; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform float uTime, uF; varying vec2 vUv; varying float vF;
      float h(float n){ return fract(sin(n) * 43758.5453); }
      void main(){
        vec2 g = vec2(vUv.x * 3.0, vUv.y * 14.0); vec2 c = floor(g); vec2 f = fract(g) - 0.5;
        float led = 1.0 - smoothstep(0.12, 0.3, length(f));
        float on = step(0.45, h(c.x * 7.1 + c.y * 13.3 + vF * 91.0 + floor(uTime * (2.0 + 3.0 * h(c.y + vF)))));
        vec3 col = mix(vec3(0.66, 0.83, 1.0), vec3(0.2, 0.45, 1.0), h(c.y * 3.1 + vF));
        gl_FragColor = vec4(col * led * on * 1.6, led * on * uF);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  const leds = new THREE.InstancedMesh(geoLed, matLed, nRacks);
  const mtx = new THREE.Matrix4(), q4 = new THREE.Quaternion();
  for (let i = 0; i < nRacks; i++) {
    const a = (i / nRacks) * Math.PI * 2;
    q4.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a + Math.PI / 2);
    mtx.compose(new THREE.Vector3(Math.cos(a) * rRack, 0, Math.sin(a) * rRack), q4, new THREE.Vector3(1, 1, 1)); racks.setMatrixAt(i, mtx);
    mtx.compose(new THREE.Vector3(Math.cos(a) * (rRack - 0.62), 0, Math.sin(a) * (rRack - 0.62)), q4, new THREE.Vector3(1, 1, 1)); leds.setMatrixAt(i, mtx);
    fases[i] = Math.random();
  }
  geoLed.setAttribute('aFase', new THREE.InstancedBufferAttribute(fases, 1));
  sala.add(racks, leds);
  const brilloCerebro = brillo(26, 0x5f9cff); brilloCerebro.position.y = -1; sala.add(brilloCerebro);
  // Refrigeración: el agua fría baja de la cuenca, rodea los servidores y retorna (cobalto)
  const matFrio = conTiempo(materialLinea({ color: new THREE.Color(0x2f6bff), pulso: C.blanco, opacity: 0, gap: 3, speed: 1.3, flow: 0, head: 1.2 }));
  const circuito = [P(0, D.cuencaCentralRadio - 1, 0.2), P(0, D.cuencaCentralRadio - 1, yS - 1.5)];
  for (let i = 0; i <= 64; i++) { const a = 90 + i / 64 * 352; circuito.push(polar(rRack - 1.6, a, yS - 1.5)); }
  for (let i = 0; i <= 64; i++) { const a = 442 - i / 64 * 352; circuito.push(polar(rRack + 1.5, a, yS - 0.4)); }
  circuito.push(polar(rRack + 1.5, 90, 0.2), polar(D.cuencaCentralRadio + 3, 90, 0.2));
  capaF.add(new THREE.Line(geoPolilinea(circuito), matFrio));
  const matPulsosFrio = pulsosPuntos([{ pts: circuito, off: 0 }], movil ? 0.35 : 0.2, 3, 1.3, 1.1, new THREE.Color(0.18, 0.42, 1.0), capaF);
  // Control y datos (azul hielo): suben desde la sala y gobiernan bloques, bombas, paneles y electrólisis
  const matDatos = conTiempo(materialLinea({ color: COL_DATOS, pulso: C.blanco, opacity: 0, gap: 5, speed: 2.4, flow: 0, head: 1.4 }));
  const trazosDatos = [];
  const addDato = (pts) => { capaF.add(new THREE.Line(geoPolilinea(pts), matDatos)); trazosDatos.push({ pts, off: 0 }); };
  const destinosD = [[90, 46, 7.5], [62, 86, 13], [118, 86, 13], [185, 44, 6.5], [270, 45, 7], [300, 45, 7], [0, 50, 7.5], [140, 98, 13]];
  destinosD.forEach(([a, r, h], k) => {
    const sub = polar(3.2, a, yS + 2);  // fuste de datos junto al núcleo
    addDato([sub, polar(3.2, a, 0.9), polar(R + 1.2, a, 1.2), polar(r, a, 1.2), polar(r, a, h + 1)]);
  });
  for (let b = 0; b < 6; b++) addDato([polar(2.4, b * 60, yS + 2), polar(2.4, b * 60, 0.8), polar(datos.espejoAgua.radio - 0.5, b * 60 + 30, 0.8)]);            // bombas
  for (let b = 0; b < 4; b++) addDato([polar(2.0, b * 90 + 45, yS + 2), polar(2.0, b * 90 + 45, 1), ptoDomo(1.0, rad(b * 90 + 45), 1.05)]);                      // paneles
  const matPulsosDatos = pulsosPuntos(trazosDatos, movil ? 0.7 : 0.4, 5, 2.4, 0.9, COL_DATOS.clone(), capaF);

  // ---------- brillos (sprites aditivos) ----------
  const brilloOculo = brillo(16, 0x6f95ff); brilloOculo.position.y = yCorona + 0.5; domo.add(brilloOculo);
  const brilloCuenca = brillo(22, 0x2f63ff); brilloCuenca.position.y = 1.0; domo.add(brilloCuenca);
  const brilloCentro = brillo(80, 0x0038ff); brilloCentro.position.y = 0.5; raiz.add(brilloCentro);

  // ---------- cámara guionada ----------
  // pol: ángulo desde la vertical (rad) · az: azimut (rad) · t: objetivo · w/h: encuadre en metros
  const CLAVES = [
    { p: 0.000, pol: 0.001, az: -0.22, t: [18, 0, -25], w: 285, h: 218 },   // A planta
    { p: 0.141, pol: 0.10,  az: 0.06,  t: [16, 0, -22], w: 275, h: 212 },
    // B domo: la cámara se acerca mientras se arma (bloques, retícula, brazos y corona) y se aleja al terminar
    { p: 0.250, pol: 0.95,  az: 0.45,  t: [0, 8, 0],    w: 88,  h: 62 },
    { p: 0.355, pol: 1.00,  az: 0.85,  t: [0, 8, 0],    w: 80,  h: 58 },
    { p: 0.462, pol: 0.92,  az: 0.95,  t: [0, 5, -8],   w: 150, h: 96 },    // C agua
    { p: 0.600, pol: 1.24,  az: 1.55,  t: [0, 7.5, 0],  w: 50,  h: 36 },    // D esfera
    { p: 0.700, pol: 0.80,  az: 2.05,  t: [-4, 6, -12], w: 175, h: 112 },   // E energía
    { p: 0.790, pol: 0.86,  az: 2.30,  t: [-4, 5, -10], w: 165, h: 106 },
    { p: 0.900, pol: 1.08,  az: 2.80,  t: [0, -5, 0],   w: 84,  h: 58 },    // F cerebro
    { p: 1.000, pol: 1.16,  az: 3.00,  t: [0, -6.5, 0], w: 62,  h: 44 },
  ];
  const objetivo = new THREE.Vector3();
  const vista = { w: 1, h: 1 };
  function ubicarCamara(p, t) {
    let i = 0;
    while (i < CLAVES.length - 2 && p > CLAVES[i + 1].p) i++;
    const a = CLAVES[i], b = CLAVES[i + 1];
    const k = ss(a.p, b.p, p);
    const pol = mix(a.pol, b.pol, k);
    let az = mix(a.az, b.az, k);
    if (!reducido) az += Math.sin(t * 0.12) * 0.06 * ss(0.5, 0.62, p) + Math.sin(t * 0.07) * 0.02;
    // en vertical se recorta un poco la periferia (vialidad, patios) para ganar tamaño
    const w = mix(a.w, b.w, k) * (camara.aspect < 0.8 ? 0.82 : 1), h = mix(a.h, b.h, k);
    objetivo.set(mix(a.t[0], b.t[0], k), mix(a.t[1], b.t[1], k), mix(a.t[2], b.t[2], k));
    const tanV = Math.tan(rad(camara.fov) / 2);
    const d = Math.max((h / 2) / tanV, (w / 2) / (tanV * camara.aspect));
    camara.position.set(
      objetivo.x + d * Math.sin(pol) * Math.sin(az),
      objetivo.y + d * Math.cos(pol),
      objetivo.z + d * Math.sin(pol) * Math.cos(az),
    );
    camara.lookAt(objetivo);
    const k2 = ss(0.46, 0.62, p);
    if (k2 > 0.001 && vista.w > 1) {
      const vert = camara.aspect < 0.8;
      camara.setViewOffset(vista.w, vista.h, vert ? 0 : -vista.w * 0.12 * k2, vert ? vista.h * 0.2 * k2 : vista.h * 0.05 * k2, vista.w, vista.h);
    } else camara.clearViewOffset();
  }

  // ---------- estado y bucle ----------
  let pObjetivo = 0, p = 0, activo = false, raf = 0, ultimo = performance.now();
  let anguloEng = 0, introT = 0;

  function actualizar(dt) {
    const escalaT = reducido ? 0.25 : 1;
    tiempo.valor += dt * escalaT;
    introT = Math.min(1, introT + dt / (reducido ? 0.01 : 1.8));
    p += (pObjetivo - p) * (1 - Math.exp(-dt * (reducido ? 10 : 4.5)));
    if (Math.abs(pObjetivo - p) < 1e-4) p = pObjetivo;
    const t = tiempo.valor;
    for (const m of matsTiempo) m.uniforms.uTime.value = t;

    // Remapeo: la animación original (0..1) ocupa ahora A–D (0..0.62)
    const q = p < 0.16 ? p / 0.16 * 0.25 : p < 0.34 ? 0.25 + (p - 0.16) / 0.18 * 0.30 : p < 0.50 ? 0.55 + (p - 0.34) / 0.16 * 0.25 : Math.min(1, 0.80 + (p - 0.50) / 0.12 * 0.20);
    // Tramo 1 — planta
    const dibujo = introT * mix(0.82, 1, ss(0.0, 0.2, q));
    const fase2 = ss(0.25, 0.5, q);
    matPlanta.uniforms.uDraw.value = dibujo;
    matPlantaSec.uniforms.uDraw.value = dibujo;
    matPlanta.uniforms.uOpacity.value = mix(0.95, 0.45, fase2);
    matBloque.opacity = mix(0.35, 0.62, fase2);
    matEngranaje.uniforms.uDraw.value = introT * ss(-0.1, 0.15, q);
    matSuelo.uniforms.uOpacity.value = introT * mix(1, 0.7, fase2);
    matEstanque.uniforms.uOpacity.value = introT * mix(0.55, 0.95, ss(0.1, 0.4, q));

    // Tramo 2 — extrusión y esqueleto
    for (const b of bloques) {
      const e = ss(0.26 + b.orden * 0.022, 0.42 + b.orden * 0.022, q);
      b.g.scale.y = Math.max(0.002, e); // a escala mínima queda como mancha de planta
    }
    const arma = ss(0.30, 0.55, q);
    matReticula.uniforms.uDraw.value = arma * 1.02;
    matReticula.uniforms.uOpacity.value = mix(0.32, 0.22, ss(0.8, 1, q));
    const armaBrazo = ss(0.34, 0.54, q);
    for (const b of brazos) {
      b.tubo.setDrawRange(0, Math.floor(b.tubo.index.count * armaBrazo / 6) * 6);
      b.tubo2.setDrawRange(0, Math.floor(b.tubo2.index.count * armaBrazo / 6) * 6);
    }
    matCelosia.uniforms.uDraw.value = armaBrazo;
    matCelosia.uniforms.uOpacity.value = 0.45 * ss(0.33, 0.4, q);
    if (modelos.cupula) planoArma.constant = mix(-0.2, H + 0.6, ss(0.30, 0.45, q));
    brazosReales.forEach((b, i) => {
      const e = ss(0.40 + i * 0.016, 0.47 + i * 0.016, q);
      b.g.visible = e > 0.001;
      b.g.position.copy(b.dir).multiplyScalar((1 - e) * 22).setY((1 - e) * 14);
    });
    if (modelos.corona) {
      const e = ss(0.51, 0.56, q);
      corona.scale.setScalar(1); corona.visible = e > 0.001; corona.position.y = (1 - e) * 12;
    } else corona.scale.setScalar(Math.max(0.001, ss(0.5, 0.56, q)));

    // Tramo 3 — el agua es el motor
    const agua = ss(0.55, 0.66, q);
    const rutas = ss(0.6, 0.76, q);
    matCascada.uniforms.uAgua.value = agua;
    matEstanque.uniforms.uAgua.value = agua;
    matFranja.uniforms.uAgua.value = mix(0.35, 1, agua);
    matFranja.uniforms.uOpacity.value = introT * 0.92;
    matTuberia.uniforms.uOpacity.value = 0.25 * agua; matTuberia.uniforms.uFlow.value = 1.4 * agua;
    matNervios.uniforms.uOpacity.value = 0.18 * agua; matNervios.uniforms.uFlow.value = 1.2 * agua;
    matReticula.uniforms.uFlow.value = 0.25 * agua;
    matRutas.uniforms.uDraw.value = rutas;
    matRutas.uniforms.uOpacity.value = 0.95 * ss(0.6, 0.64, q);
    matRutas.uniforms.uFlow.value = 1.8 * agua;
    matPulsosRutas.uniforms.uDraw.value = rutas; matPulsosRutas.uniforms.uFlow.value = agua;
    matPulsosTubos.uniforms.uDraw.value = 1; matPulsosTubos.uniforms.uFlow.value = agua;
    matTecho.uniforms.uOpacity.value = 0.35 * agua; matTecho.uniforms.uFlow.value = 1.2 * agua;
    matPlanta.uniforms.uFlow.value = 0.6 * agua;
    matEngranaje.uniforms.uFlow.value = 1.0 * agua;
    matEngranaje.uniforms.uOpacity.value = mix(0.7, 0.85, agua);
    matCorona.emissiveIntensity = 1.5 * agua;
    matSalpica.uniforms.uOpacity.value = 0.5 * agua;
    salpicas.forEach((s, i) => {
      const f = (t * 0.45 + i / 3) % 1;
      s.scale.set(mix(2.2, D.cuencaCentralRadio, f), 1, mix(2.2, D.cuencaCentralRadio, f));
      s.material = matSalpica;
    });
    // el engranaje gira impulsado por el agua (un leve giro desde el inicio)
    anguloEng += dt * escalaT * (0.04 + 0.32 * agua);
    engInt.rotation.y = anguloEng;
    engExt.rotation.y = -anguloEng * (27 / 63);
    brilloOculo.material.opacity = 0.9 * agua;
    brilloCuenca.material.opacity = 0.55 * agua;
    brilloCentro.material.opacity = 0.18 * introT + 0.25 * agua;

    // Tramo 4 — la esfera de agua
    const pielV = ss(0.8, 0.95, q);
    matPiel.uniforms.uPiel.value = pielV; piel.visible = pielV > 0.002;
    matCupula.color.copy(colorCromo).lerp(colorAguaCupula, pielV * 0.85);
    matCupula.opacity = mix(1, 0.4, pielV);
    matCupula.emissiveIntensity = mix(0.35, 0.8, pielV);
    matCupula.depthWrite = pielV < 0.5;


    // Tramo E — la piel produce energía (0.62–0.81)
    const fv = ss(0.62, 0.74, p), ener = ss(0.68, 0.76, p), eVis = ss(0.62, 0.66, p) * (1 - 0.86 * ss(0.82, 0.9, p));
    capaE.visible = fv > 0.001;
    matFV.uniforms.uFV.value = fv; matFV.uniforms.uSol.value = ener;
    matSol.uniforms.uOpacity.value = 0.25 * ener * (1 - ss(0.81, 0.86, p)); matSol.uniforms.uFlow.value = 1.2 * ener * (1 - ss(0.81, 0.86, p));
    brilloSol.material.opacity = 0.55 * ener * (1 - ss(0.81, 0.88, p));
    matEnergia.uniforms.uDraw.value = ss(0.66, 0.78, p); matEnergia.uniforms.uOpacity.value = 0.95 * ener * eVis; matEnergia.uniforms.uFlow.value = 1.8 * ener * eVis;
    matPulsosE.uniforms.uDraw.value = ss(0.66, 0.78, p); matPulsosE.uniforms.uFlow.value = 1.5 * ener * eVis;
    // mientras manda la energía, el agua baja de tono para que se distingan
    const calmaE = 1 - 0.7 * ener;
    matRutas.uniforms.uOpacity.value *= calmaE; matPulsosRutas.uniforms.uFlow.value *= calmaE; matPulsosTubos.uniforms.uFlow.value *= calmaE;
    matFranja.uniforms.uOpacity.value *= 1 - 0.45 * ener;
    matOWC.opacity = 0.7 * ener * eVis; nivelOWC.material.opacity = 0.5 * ener * eVis;
    nivelOWC.position.y = 3 + Math.sin(t * 1.4) * 1.6;            // la columna de agua oscila
    turbina.rotation.y += dt * escalaT * 3.0 * ener;
    // con paneles, la cúpula pasa a segundo plano y la piel de agua se atenúa
    matPiel.uniforms.uPiel.value *= 1 - 0.65 * fv;

    // Tramo F — un cerebro bajo el agua (0.81–1)
    const fF = ss(0.81, 0.88, p), fD = ss(0.86, 0.95, p);
    capaF.visible = fF > 0.001;
    matCorte.opacity = 0.75 * fF; matCorteLin.opacity = 0.6 * fF;
    piso.material.opacity = 0.35 * fF; matRack.opacity = fF; matLed.uniforms.uF.value = fF;
    brilloCerebro.material.opacity = 0.7 * fF;
    matFrio.uniforms.uDraw.value = ss(0.82, 0.9, p); matFrio.uniforms.uOpacity.value = 0.7 * fF; matFrio.uniforms.uFlow.value = 1.5 * fF;
    matPulsosFrio.uniforms.uDraw.value = ss(0.82, 0.9, p); matPulsosFrio.uniforms.uFlow.value = fF;
    matDatos.uniforms.uDraw.value = fD; matDatos.uniforms.uOpacity.value = 0.5 * fD; matDatos.uniforms.uFlow.value = 1.4 * fD;
    matPulsosDatos.uniforms.uDraw.value = fD; matPulsosDatos.uniforms.uFlow.value = fD;
    matEstanque.uniforms.uOpacity.value *= 1 - 0.55 * fF;       // el espejo se vuelve translúcido: se ve debajo
    matSuelo.uniforms.uOpacity.value *= 1 - 0.5 * fF;
    matBloque.opacity *= 1 - 0.8 * fF; matArista.opacity = 0.55 * (1 - 0.6 * fF);   // los bloques se apartan para ver debajo
    // Para leer el cerebro de un vistazo: el domo queda fantasma y el agua y la energía se calman
    const calma = 1 - 0.82 * fF;
    matRutas.uniforms.uOpacity.value *= calma; matRutas.uniforms.uFlow.value *= calma;
    matPulsosRutas.uniforms.uFlow.value *= calma; matPulsosTubos.uniforms.uFlow.value *= calma;
    matEngranaje.uniforms.uOpacity.value *= 1 - 0.6 * fF;
    matCupula.opacity *= 1 - 0.75 * fF; matBrazo.opacity = 1 - 0.75 * fF; matFV.uniforms.uAlfa.value = 1 - 0.82 * fF;
    matCascada.uniforms.uAgua.value *= 1 - 0.7 * fF; brilloCuenca.material.opacity *= 1 - 0.8 * fF;
    matDatos.uniforms.uOpacity.value = 0.92 * fD; matPulsosDatos.uniforms.uFlow.value = 1.3 * fD;
    ubicarCamara(p, t);
  }

  function cuadro() {
    raf = requestAnimationFrame(cuadro);
    const ahora = performance.now();
    const dt = Math.min(0.05, (ahora - ultimo) / 1000); ultimo = ahora;
    actualizar(dt);
    renderer.render(escena, camara);
  }

  function redimensionar() {
    const w = Math.max(1, contenedor.clientWidth), h = Math.max(1, contenedor.clientHeight);
    renderer.setSize(w, h, false);
    camara.aspect = w / h; camara.updateProjectionMatrix();
    matCascada.uniforms.uPix.value = renderer.getPixelRatio() * h / 800;
    for (const m of matsPix) m.uniforms.uPix.value = renderer.getPixelRatio() * h / 800;
    vista.w = w; vista.h = h;
    if (!activo) { actualizar(0); renderer.render(escena, camara); }
  }

  function activa(v) {
    if (v && !activo) { activo = true; ultimo = performance.now(); raf = requestAnimationFrame(cuadro); }
    else if (!v && activo) { activo = false; cancelAnimationFrame(raf); }
  }

  function destruir() {
    activa(false);
    escena.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.map?.dispose?.(); m.dispose(); });
    });
    texBrillo.dispose(); entorno.dispose();
    renderer.dispose();
    canvas.remove();
  }

  redimensionar();
  activa(true);

  return {
    progreso(v) { pObjetivo = Math.min(1, Math.max(0, +v || 0)); },
    redimensionar,
    activa,
    destruir,
    // solo para pruebas: salta sin interpolación
    _escena: escena,
    _saltar(v) { pObjetivo = p = Math.min(1, Math.max(0, v)); introT = 1; },
  };
}
