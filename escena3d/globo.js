// globo.js — «El problema»: el campo peruano depende de la urea importada.
// Globo transparente de líneas (fondo CLARO) con rutas de importación hacia el Perú.
// Datos en globo.json (generado por herramientas/geodatos.mjs).
// Uso: const esc = await crearGlobo(div, { reducido, movil });
//      esc.progreso(p); esc.redimensionar(); esc.activa(true|false); esc.destruir();
// Tiempos: p 0–0.33 rutas que convergen en el Perú · 0.33–0.66 Rusia y China ·
//          0.66–1 acercamiento al Perú.
import * as THREE from 'three';

// ---------- utilidades ----------
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const RAD = Math.PI / 180;
// lon/lat → punto de la esfera (lon 0 mira a +z, este a la derecha, norte arriba)
const esfera = (lon, lat, r = 1, v = new THREE.Vector3()) => v.set(Math.cos(lat * RAD) * Math.sin(lon * RAD) * r, Math.sin(lat * RAD) * r, Math.cos(lat * RAD) * Math.cos(lon * RAD) * r);

const COL = {
  tinta: new THREE.Color('#1a1d26'),
  plata: new THREE.Color('#8e939e'),
  cobalto: new THREE.Color('#0038ff'),
  cobalto2: new THREE.Color('#1c58ff'),
  blanco: new THREE.Color('#ffffff'),
};

// ---------- oclusión por la esfera (globo transparente: lo de atrás se ve tenue) ----------
// uCentro y uRadio en espacio de vista; devuelve 1 delante, 0 detrás del globo.
const GLSL_OCULTA = /* glsl */`
  uniform vec3 uCentro; uniform float uRadio;
  float delante(vec3 p){
    float L = length(p); vec3 d = p / L;
    float tc = dot(uCentro, d);
    float d2 = dot(uCentro, uCentro) - tc * tc;
    float r2 = uRadio * uRadio;
    if (d2 >= r2 || tc < 0.0) return 1.0;
    float t1 = tc - sqrt(r2 - d2);
    return 1.0 - smoothstep(0.0, 0.06 * uRadio, L - t1);
  }`;

export async function crearGlobo(contenedor, opciones = {}) {
  const { reducido = false, movil = false } = opciones;
  const datos = await (await fetch(new URL('./globo.json', import.meta.url))).json();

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
  const camara = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
  const globo = new THREE.Group(); escena.add(globo);

  const desechables = [];
  const reg = (x) => { desechables.push(x); return x; };
  // uniformes compartidos por todos los materiales (los objetos se comparten por referencia)
  const comun = { uCentro: { value: new THREE.Vector3() }, uRadio: { value: 1 }, uAparece: { value: 0 }, uPix: { value: 1 }, uElev: { value: 1 } };

  // ---------- material de líneas sobre la esfera ----------
  function matLinea(color, opacidad, atras = 0.18) {
    return reg(new THREE.ShaderMaterial({
      uniforms: { ...comun, uColor: { value: color.clone() }, uOpacidad: { value: opacidad }, uAtras: { value: atras } },
      vertexShader: GLSL_OCULTA + /* glsl */`
        varying float vVis;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vVis = delante(mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uOpacidad, uAtras, uAparece; varying float vVis;
        void main(){ gl_FragColor = vec4(uColor, uOpacidad * uAparece * mix(uAtras, 1.0, vVis)); }`,
      transparent: true, depthWrite: false, depthTest: false,
    }));
  }
  // polilíneas [lon,lat,...] → segmentos sobre la esfera, subdivididos para seguir la curvatura
  function segmentosLonLat(lineas, r = 1.002, cerrar = false) {
    const pts = []; const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (const l of lineas) {
      const n = l.length / 2; const m = cerrar ? n : n - 1;
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % n;
        let lo0 = l[i * 2], la0 = l[i * 2 + 1], lo1 = l[j * 2], la1 = l[j * 2 + 1];
        if (Math.abs(lo1 - lo0) > 180) continue;                      // corte del antimeridiano
        const pasos = Math.max(1, Math.ceil(Math.hypot(lo1 - lo0, la1 - la0) / 3));
        for (let k = 0; k < pasos; k++) {
          esfera(mix(lo0, lo1, k / pasos), mix(la0, la1, k / pasos), r, a);
          esfera(mix(lo0, lo1, (k + 1) / pasos), mix(la0, la1, (k + 1) / pasos), r, b);
          pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); return reg(g);
  }

  // ---------- cuerpo del globo: velo blanco con borde plata (fresnel) ----------
  {
    const mat = reg(new THREE.ShaderMaterial({
      uniforms: { ...comun },
      vertexShader: /* glsl */`
        varying vec3 vN; varying vec3 vV;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */`
        uniform float uAparece; varying vec3 vN; varying vec3 vV;
        void main(){
          float f = 1.0 - clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
          vec3 c = mix(vec3(1.0), vec3(0.62, 0.66, 0.74), smoothstep(0.55, 1.0, f));
          float a = 0.34 + 0.22 * smoothstep(0.82, 1.0, f) - 0.2 * smoothstep(0.97, 1.0, f);
          gl_FragColor = vec4(c, a * uAparece);
        }`,
      transparent: true, depthWrite: false, depthTest: false,
    }));
    const cuerpo = new THREE.Mesh(reg(new THREE.SphereGeometry(1, movil ? 48 : 72, movil ? 32 : 48)), mat);
    cuerpo.renderOrder = -2; globo.add(cuerpo);
  }

  // ---------- retícula (meridianos y paralelos cada 20°) y costas ----------
  {
    const ret = [];
    for (let lon = -180; lon < 180; lon += 20) { const l = []; for (let lat = -80; lat <= 80; lat += 4) l.push(lon, lat); ret.push(l); }
    for (let lat = -60; lat <= 60; lat += 20) { const l = []; for (let lon = -180; lon <= 180; lon += 4) l.push(lon, lat); ret.push(l); }
    const r = new THREE.LineSegments(segmentosLonLat(ret, 1.0), matLinea(COL.plata, 0.32, 0.12)); r.renderOrder = -1; globo.add(r);
  }
  const matCosta = matLinea(COL.tinta, 0.62, 0.13);
  globo.add(new THREE.LineSegments(segmentosLonLat(datos.tierra), matCosta));

  // ---------- países resaltados (Rusia, China, Perú): contorno + relleno ----------
  function rellenoPais(anillos, r, mat) {
    const g = new THREE.Group();
    for (const an of anillos) {
      const pts = []; for (let i = 0; i < an.length; i += 2) pts.push(new THREE.Vector2(an[i], an[i + 1]));
      const base = new THREE.ShapeGeometry(new THREE.Shape(pts)).toNonIndexed();
      const b = base.attributes.position.array; base.dispose();
      // subdivide los triángulos (lados ≤ 3°) para que sigan la curvatura de la esfera
      const tris = []; const pila = [];
      for (let i = 0; i < b.length; i += 9) pila.push([b[i], b[i + 1], b[i + 3], b[i + 4], b[i + 6], b[i + 7]]);
      while (pila.length) {
        const [x0, y0, x1, y1, x2, y2] = pila.pop();
        const l = Math.max(Math.hypot(x1 - x0, y1 - y0), Math.hypot(x2 - x1, y2 - y1), Math.hypot(x0 - x2, y0 - y2));
        if (l <= 3) { tris.push(x0, y0, x1, y1, x2, y2); continue; }
        const ax = (x0 + x1) / 2, ay = (y0 + y1) / 2, bx = (x1 + x2) / 2, by = (y1 + y2) / 2, cx = (x2 + x0) / 2, cy = (y2 + y0) / 2;
        pila.push([x0, y0, ax, ay, cx, cy], [ax, ay, x1, y1, bx, by], [cx, cy, bx, by, x2, y2], [ax, ay, bx, by, cx, cy]);
      }
      const arr = new Float32Array(tris.length * 1.5); const v = new THREE.Vector3();
      for (let i = 0, k = 0; i < tris.length; i += 2, k += 3) { esfera(tris[i], tris[i + 1], r, v); arr[k] = v.x; arr[k + 1] = v.y; arr[k + 2] = v.z; }
      const geo = reg(new THREE.BufferGeometry()); geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      g.add(new THREE.Mesh(geo, mat));
    }
    return g;
  }
  const matRelleno = (op) => reg(new THREE.ShaderMaterial({
    uniforms: { ...comun, uColor: { value: COL.cobalto2.clone() }, uOpacidad: { value: op } },
    vertexShader: GLSL_OCULTA + /* glsl */`varying float vVis; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vVis = delante(mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`uniform vec3 uColor; uniform float uOpacidad, uAparece; varying float vVis; void main(){ gl_FragColor = vec4(uColor, uOpacidad * uAparece * mix(0.25, 1.0, vVis)); }`,
    transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
  }));
  // desenvuelve longitudes que cruzan el antimeridiano (Rusia) para que el relleno no dé la vuelta al mundo
  const desenvolver = (an) => { const o = an.slice(); for (let i = 2; i < o.length; i += 2) { while (o[i] - o[i - 2] > 180) o[i] -= 360; while (o[i] - o[i - 2] < -180) o[i] += 360; } return o; };
  for (const id in datos.paises) datos.paises[id] = datos.paises[id].map(desenvolver);
  const resalte = {};
  for (const id of ['rusia', 'china', 'peru']) {
    const linea = matLinea(COL.cobalto, 0, 0.3); const relleno = matRelleno(0);
    globo.add(new THREE.LineSegments(segmentosLonLat(datos.paises[id], 1.004, true), linea));
    globo.add(rellenoPais(datos.paises[id], 1.003, relleno));
    resalte[id] = { linea, relleno };
  }

  // ---------- rutas de importación (arcos de gran círculo elevados) ----------
  const D = datos.destino; const pDest = esfera(D.lon, D.lat);
  const maxValor = Math.max(...datos.origenes.map((o) => o.valor));
  const rutas = datos.origenes.map((o, i) => {
    const a = esfera(o.lon, o.lat), b = pDest.clone();
    const ang = a.angleTo(b); const alto = 0.06 + 0.3 * (ang / Math.PI);
    const n = movil ? 60 : 110; const pts = [];
    const qa = new THREE.Quaternion(), eje = new THREE.Vector3().crossVectors(a, b).normalize();
    for (let k = 0; k <= n; k++) {
      const u = k / n; qa.setFromAxisAngle(eje, ang * u);
      pts.push(a.clone().applyQuaternion(qa).multiplyScalar(1.004 + alto * Math.sin(Math.PI * u)));
    }
    const curva = new THREE.CatmullRomCurve3(pts);
    const peso = o.valor / maxValor;                                  // grosor ∝ valor de importación
    const radio = 0.0007 + 0.0034 * peso; // finas: guía, no protagonista
    const mat = reg(new THREE.ShaderMaterial({
      uniforms: { ...comun, uColor: { value: COL.cobalto2.clone() }, uOpacidad: { value: 0.8 }, uDibujo: { value: 0 }, uExtra: { value: 0 }, uElev: comun.uElev },
      vertexShader: GLSL_OCULTA + /* glsl */`
        uniform float uExtra, uElev; varying float vU; varying float vVis;
        void main(){ vU = uv.x; vec3 q = position + normal * uExtra; float L = length(q); q = q / L * (1.004 + (L - 1.004) * uElev);
          vec4 mv = modelViewMatrix * vec4(q, 1.0); vVis = delante(mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uOpacidad, uAparece, uDibujo; varying float vU; varying float vVis;
        void main(){ if (vU > uDibujo) discard; gl_FragColor = vec4(uColor, uOpacidad * uAparece * mix(0.3, 1.0, vVis)); }`,
      transparent: true, depthWrite: false, depthTest: false,
    }));
    const tubo = new THREE.Mesh(reg(new THREE.TubeGeometry(curva, n, radio, movil ? 5 : 7, false)), mat);
    tubo.renderOrder = 1; globo.add(tubo);
    const nPulsos = Math.max(2, Math.round((movil ? 1.5 : 2.5) + peso * (movil ? 4 : 7)));
    return { o, curva, mat, peso, radio, nPulsos, ini: 0.03 + i * 0.014, fase: i * 0.137 };
  });

  // ---------- puntos: pulsos que viajan al Perú, orígenes y destino ----------
  const nPul = rutas.reduce((s, r) => s + r.nPulsos, 0);
  const nPts = nPul + rutas.length + 1;
  const gPts = reg(new THREE.BufferGeometry());
  const aPos = new Float32Array(nPts * 3), aTam = new Float32Array(nPts), aAlfa = new Float32Array(nPts);
  gPts.setAttribute('position', new THREE.BufferAttribute(aPos, 3).setUsage(THREE.DynamicDrawUsage));
  gPts.setAttribute('aTam', new THREE.BufferAttribute(aTam, 1).setUsage(THREE.DynamicDrawUsage));
  gPts.setAttribute('aAlfa', new THREE.BufferAttribute(aAlfa, 1).setUsage(THREE.DynamicDrawUsage));
  const matPts = reg(new THREE.ShaderMaterial({
    uniforms: { ...comun, uColor: { value: COL.cobalto.clone() } },
    vertexShader: GLSL_OCULTA + /* glsl */`
      attribute float aTam; attribute float aAlfa; uniform float uPix; varying float vA;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vA = aAlfa * mix(0.3, 1.0, delante(mv.xyz)); gl_Position = projectionMatrix * mv; gl_PointSize = aTam * uPix; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uAparece; varying float vA;
      void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.36, d) * vA * uAparece; if (a < 0.01) discard;
        gl_FragColor = vec4(mix(uColor, vec3(1.0), smoothstep(0.2, 0.0, d) * 0.55), a); }`,
    transparent: true, depthWrite: false, depthTest: false,
  }));
  const puntos = new THREE.Points(gPts, matPts); puntos.frustumCulled = false; puntos.renderOrder = 3; globo.add(puntos);

  // ---------- llegada al Perú: anillos que se abren sobre la superficie ----------
  const llegada = new THREE.Group();
  llegada.position.copy(pDest).multiplyScalar(1.004); llegada.lookAt(pDest.clone().multiplyScalar(2)); globo.add(llegada);
  const geoAro = (() => { const p = []; for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2; p.push(Math.cos(a), Math.sin(a), 0); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return reg(g); })();
  const aros = [0, 1, 2].map(() => { const m = matLinea(COL.cobalto, 0, 0.2); const l = new THREE.Line(geoAro, m); llegada.add(l); return l; });
  // halo suave del Perú (tercer tiempo)
  const texHalo = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(28,88,255,0.55)'); gr.addColorStop(0.45, 'rgba(28,88,255,0.18)'); gr.addColorStop(1, 'rgba(28,88,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return reg(t);
  })();
  const matHalo = reg(new THREE.MeshBasicMaterial({ map: texHalo, transparent: true, opacity: 0, depthWrite: false, depthTest: false }));
  const halo = new THREE.Mesh(reg(new THREE.PlaneGeometry(0.62, 0.62)), matHalo); halo.renderOrder = 0; llegada.add(halo);

  // ======================= cámara y orientación =======================
  // Claves: centro de la vista (lat, lon) y radio de encuadre (globo + arcos).
  const CLAVES = [
    { p: 0.0, lat: 24, lon: 18, radio: 1.34 },
    { p: 0.22, lat: 8, lon: -44, radio: 1.34 },
    { p: 0.33, lat: 8, lon: -44, radio: 1.34 },
    { p: 0.44, lat: 32, lon: -2, radio: 1.34 },
    { p: 0.64, lat: 32, lon: -2, radio: 1.34 },
    { p: 0.80, lat: -10, lon: -72, radio: 1.26 },
    { p: 1.0, lat: -11, lon: -75, radio: 1.22 },
  ];
  let ancho = 1, alto = 1;
  const vCentro = new THREE.Vector3();
  function colocar(p, t) {
    let i = 0; while (i < CLAVES.length - 2 && p > CLAVES[i + 1].p) i++;
    const a = CLAVES[i], b = CLAVES[i + 1];
    const u = sm(0.1, 0.9, (p - a.p) / (b.p - a.p));
    let lat = mix(a.lat, b.lat, u), lon = mix(a.lon, b.lon, u); const radio = mix(a.radio, b.radio, u);
    if (!reducido) { lon += Math.sin(t * 0.12) * 2.5; lat += Math.sin(t * 0.09) * 1.2; }
    globo.rotation.set(lat * RAD, -lon * RAD, 0, 'XYZ');
    const ap = sm(0, 0.08, p);
    globo.scale.setScalar(mix(0.92, 1, ap));
    comun.uAparece.value = mix(0.35, 1, ap);
    // encuadre: escritorio → 60 % derecho; vertical (aspecto < 0.8) → franja superior
    const asp = ancho / alto; const vertical = asp < 0.8;
    const fw = vertical ? 1 : 0.6, fh = vertical ? 0.56 : 1;
    const tv = Math.tan(THREE.MathUtils.degToRad(camara.fov / 2));
    const medio = Math.min(Math.atan(tv * fh * 0.94), Math.atan(tv * asp * fw * 0.94));
    const d = radio / Math.sin(medio);
    camara.position.set(0, 0, d); camara.lookAt(0, 0, 0);
    if (vertical) camara.setViewOffset(ancho, alto, 0, alto * (0.5 - fh / 2) - alto * 0.02, ancho, alto);
    else camara.setViewOffset(ancho, alto, -ancho * (0.5 - fw / 2) + ancho * 0.03, 0, ancho, alto);
    camara.near = Math.max(0.05, d - 2); camara.far = d + 2; camara.updateProjectionMatrix();
    camara.updateMatrixWorld(); globo.updateMatrixWorld();
    vCentro.setFromMatrixPosition(globo.matrixWorld).applyMatrix4(camara.matrixWorldInverse);
    comun.uCentro.value.copy(vCentro); comun.uRadio.value = globo.scale.x;
    comun.uPix.value = renderer.getPixelRatio() * Math.min(1.25, Math.max(0.75, Math.min(ancho * fw, alto * fh) / 620)) * (1 / (radio * 0.95));
  }

  // ======================= actualización por p y tiempo =======================
  const v = new THREE.Vector3();
  const elevar = (q) => { const L = q.length(); return q.multiplyScalar((1.004 + (L - 1.004) * comun.uElev.value) / L); };
  function actualizar(p, t) {
    colocar(p, t);
    const k2 = sm(0.34, 0.44, p);           // segundo tiempo: pocos países
    const k3 = sm(0.66, 0.78, p);           // tercer tiempo: el Perú
    comun.uElev.value = mix(1, 0.38, k3);   // al acercarse, los arcos se pegan al globo
    const flujo = sm(0.16, 0.28, p);
    let j = 0;
    rutas.forEach((r) => {
      const dib = sm(r.ini, r.ini + 0.14, p);
      r.mat.uniforms.uDibujo.value = dib >= 0.999 ? 1.01 : dib;
      const fuerte = !!r.o.resalta;
      let op = 0.78, col = COL.cobalto2, extra = 0;
      if (fuerte) { op = mix(0.78, 1.0, k2); extra = 0.0018 * k2 * (r.peso > 0.5 ? 1.25 : 1); }
      else op = mix(0.78, 0.25, k2);
      op = mix(op, fuerte ? 0.34 : 0.2, k3); extra *= 1 - k3 * 0.7;
      r.mat.uniforms.uOpacidad.value = op;
      r.mat.uniforms.uColor.value.copy(col).lerp(COL.cobalto, fuerte ? k2 : 0);
      r.mat.uniforms.uExtra.value = extra;
      // pulsos hacia el Perú
      const tamBase = 2.6 + 4.2 * r.peso + (fuerte ? 1.6 * k2 * (1 - k3) : 0);
      const alfaRuta = flujo * mix(1, fuerte ? 1 : 0.32, k2) * mix(1, 0.6, k3);
      for (let k = 0; k < r.nPulsos; k++) {
        const u = reducido ? (k + 0.5) / r.nPulsos : (k / r.nPulsos + t * 0.11 + r.fase) % 1;
        r.curva.getPointAt(u, v); elevar(v).toArray(aPos, j * 3);
        aTam[j] = tamBase * (0.75 + 0.25 * Math.sin(Math.PI * u));
        aAlfa[j] = alfaRuta * sm(0.0, 0.08, u) * (u < dib ? 1 : 0); j++;
      }
    });
    // orígenes (tamaño ∝ valor) y destino
    rutas.forEach((r) => {
      r.curva.getPointAt(0, v); v.toArray(aPos, j * 3);
      const fuerte = !!r.o.resalta;
      aTam[j] = 4 + 7 * r.peso + (fuerte ? 4 * k2 : 0);
      aAlfa[j] = sm(r.ini - 0.03, r.ini + 0.03, p) * (fuerte ? mix(0.85, 1, k2) : mix(0.85, 0.3, k2)) * mix(1, 0.5, k3); j++;
    });
    esfera(D.lon, D.lat, 1.005, v).toArray(aPos, j * 3); aTam[j] = 9 + 4 * k3; aAlfa[j] = sm(0.02, 0.12, p);
    gPts.attributes.position.needsUpdate = true; gPts.attributes.aTam.needsUpdate = true; gPts.attributes.aAlfa.needsUpdate = true;

    // países
    for (const id of ['rusia', 'china']) {
      resalte[id].linea.uniforms.uOpacidad.value = 0.95 * k2 * (1 - 0.6 * k3);
      resalte[id].relleno.uniforms.uOpacidad.value = 0.2 * k2 * (1 - 0.6 * k3);
    }
    resalte.peru.linea.uniforms.uOpacidad.value = mix(0.35 * sm(0.05, 0.2, p), 1, k3);
    resalte.peru.relleno.uniforms.uOpacidad.value = mix(0.08 * sm(0.05, 0.2, p), 0.26, k3);
    matHalo.opacity = 0.9 * k3 * comun.uAparece.value;
    halo.scale.setScalar(1 + (reducido ? 0 : 0.06 * Math.sin(t * 1.6)));
    // anillos de llegada: se abren mientras llegan los pulsos
    aros.forEach((aro, k) => {
      const f = reducido ? (k + 1) / 3.4 : (t * 0.45 + k / 3) % 1;
      aro.scale.setScalar(0.012 + 0.085 * f);
      aro.material.uniforms.uOpacidad.value = flujo * (1 - f) * 0.9 * mix(1, 0.7, k3);
    });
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
  if (reducido) tiempo = 1.5;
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
