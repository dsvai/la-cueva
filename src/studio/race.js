import * as T from 'three';

/* ============================================================
   Simulador de carreras · vista 3D
   Escena propia (no comparte materiales con la oficina para poder
   liberarla entera al cerrar). Un circuito y un modelo de coche en dos
   colores. Cámara de persecución por jugador y pantalla partida.
   Solo dibuja: la física y las reglas están en RaceEngine.
   ============================================================ */
function softwareGL(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch (e) { return false; }
}

export function createRace3D(canvas, track, opts = {}) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  if (softwareGL(gl) && !/[?&]3d=1\b/.test(location.search)) return null;
  const renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: true });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.setScissorTest(true);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const scene = new T.Scene();
  const owned = [];   // todo lo que hay que liberar al cerrar
  const keep = x => { owned.push(x); return x; };

  /* ---------- texturas dibujadas en lienzo ---------- */
  function tex(w, h, draw, rx = 1, ry = 1) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = keep(new T.CanvasTexture(c)); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = aniso; return t;
  }
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const noise = (x, w, h, base, spread, n, size = 2) => { x.fillStyle = base; x.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { const v = (rnd() - .5) * spread; x.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; x.fillRect(rnd() * w, rnd() * h, size, size); } };
  const sky = tex(4, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#5f8fb8'); g.addColorStop(.55, '#a9c8dd'); g.addColorStop(1, '#e8e0cf'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  sky.wrapS = sky.wrapT = T.ClampToEdgeWrapping;
  scene.background = sky;
  scene.fog = new T.Fog('#cfd8d6', 180, 620);
  const grassTex = tex(256, 256, (x, w, h) => { noise(x, w, h, '#5f8a45', .16, 5000); x.fillStyle = 'rgba(255,255,255,.045)'; x.fillRect(0, 0, w / 2, h); }, 60, 60);
  const vergeTex = tex(128, 128, (x, w, h) => noise(x, w, h, '#7a9c5a', .18, 1800), 1, 1);
  const asphaltTex = tex(256, 256, (x, w, h) => { noise(x, w, h, '#4a4f55', .22, 9000, 1.5); for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(rnd() * w, rnd() * h, 6 + rnd() * 20, 2); } }, 1, 1);
  const kerbTex = tex(64, 16, (x, w, h) => { x.fillStyle = '#d63a2c'; x.fillRect(0, 0, w / 2, h); x.fillStyle = '#f3efe6'; x.fillRect(w / 2, 0, w / 2, h); }, 1, 1);
  const wallTex = tex(128, 32, (x, w, h) => { x.fillStyle = '#efe5d5'; x.fillRect(0, 0, w, h); x.fillStyle = '#c94f3a'; x.fillRect(0, 0, w / 2, h); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, h - 5, w, 5); x.fillStyle = 'rgba(255,255,255,.25)'; x.fillRect(0, 2, w, 2); }, 1, 1);
  const checkTex = tex(64, 16, (x, w, h) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#f5f5f5' : '#141414'; x.fillRect(i * 4, j * 4, 4, 4); } });
  const crowdTex = tex(256, 64, (x, w, h) => { x.fillStyle = '#2f3438'; x.fillRect(0, 0, w, h); const cols = ['#c94f3a', '#efe5d5', '#344c3d', '#e6c76a', '#5b7fa6', '#b29a7d', '#d98b5f']; for (let i = 0; i < 1400; i++) { x.fillStyle = cols[Math.floor(rnd() * cols.length)]; x.fillRect(rnd() * w, rnd() * h, 2, 3); } }, 8, 1);
  function signTex(text, bg, fg) { return tex(512, 128, (x, w, h) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = fg; x.lineWidth = 6; x.strokeRect(8, 8, w - 16, h - 16); x.fillStyle = fg; x.font = '800 64px "Instrument Sans",system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 4); }); }
  const shadowTex = tex(128, 64, (x, w, h) => { const g = x.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(.6, 'rgba(0,0,0,.3)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  shadowTex.wrapS = shadowTex.wrapT = T.ClampToEdgeWrapping;

  const mat = (o, kind = 'lambert') => keep(kind === 'std' ? new T.MeshStandardMaterial(o) : kind === 'basic' ? new T.MeshBasicMaterial(o) : new T.MeshLambertMaterial(o));
  const geo = g => keep(g);
  const add = (g, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); scene.add(o); return o; };

  /* ---------- luz ---------- */
  scene.add(new T.HemisphereLight('#e6f0f6', '#4d6a35', 1.35));
  const sun = new T.DirectionalLight('#fff0d6', 2.1); sun.position.set(-140, 220, -60); scene.add(sun); scene.add(sun.target);

  /* ---------- suelo y circuito ---------- */
  const B = track.bounds, cx = (B.minX + B.maxX) / 2, cz = (B.minY + B.maxY) / 2;
  sun.target.position.set(cx, 0, cz);
  const ground = add(geo(new T.PlaneGeometry(1600, 1600)), mat({ map: grassTex }), cx, 0, cz); ground.rotation.x = -Math.PI / 2;
  const P = track.pts, N = track.N;
  /* cinta a lo largo del circuito entre dos desplazamientos laterales */
  function ribbon(d0, d1, y, material, uPer, filter) {
    const pos = [], uv = [], nor = [], idx = [];
    let v = 0;
    for (let i = 0; i < N; i++) {
      if (filter && !filter(i)) continue;
      const a = P[i], b = P[(i + 1) % N], u0 = a.s / uPer, u1 = (i + 1 === N ? track.L : b.s) / uPer;
      for (const [p, u] of [[a, u0], [b, u1]]) { pos.push(p.x + p.nx * d0, y, p.y + p.ny * d0, p.x + p.nx * d1, y, p.y + p.ny * d1); uv.push(u, 0, u, 1); nor.push(0, 1, 0, 0, 1, 0); }
      idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); v += 4;   // caras hacia arriba
    }
    const g = geo(new T.BufferGeometry());
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    const m = new T.Mesh(g, material); scene.add(m); return m;
  }
  const two = {};
  ribbon(-track.wall, track.wall, .012, mat(Object.assign({ map: vergeTex, polygonOffset: true, polygonOffsetFactor: -1 }, two)), 10);
  ribbon(-track.half, track.half, .03, mat(Object.assign({ map: asphaltTex, polygonOffset: true, polygonOffsetFactor: -2 }, two)), 14);
  const lineMat = mat(Object.assign({ color: '#f4f1ea', polygonOffset: true, polygonOffsetFactor: -3 }, two));
  ribbon(-track.half + .35, -track.half + .6, .04, lineMat, 10); ribbon(track.half - .6, track.half - .35, .04, lineMat, 10);
  const curvy = i => Math.abs(P[i].k) > .012;
  const kerbMat = mat(Object.assign({ map: kerbTex, polygonOffset: true, polygonOffsetFactor: -3 }, two));
  ribbon(track.half, track.half + 1.25, .05, kerbMat, 4, curvy); ribbon(-track.half - 1.25, -track.half, .05, kerbMat, 4, curvy);
  // muros de neumáticos
  function wall(d) {
    const pos = [], uv = [], idx = []; let v = 0;
    for (let i = 0; i < N; i++) {
      const a = P[i], b = P[(i + 1) % N], u0 = a.s / 6, u1 = (i + 1 === N ? track.L : b.s) / 6;
      for (const [p, u] of [[a, u0], [b, u1]]) { const x = p.x + p.nx * d, z = p.y + p.ny * d; pos.push(x, 0, z, x, 1.05, z); uv.push(u, 1, u, 0); }
      idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); v += 4;
    }
    const g = geo(new T.BufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    scene.add(new T.Mesh(g, wallMat));
  }
  const wallMat = mat({ map: wallTex, side: T.DoubleSide });
  wall(-track.wall - .4); wall(track.wall + .4);
  // línea de meta y pórtico con semáforo
  const s0 = P[0], heading0 = Math.atan2(s0.ty, s0.tx);
  const finish = add(geo(new T.PlaneGeometry(2.4, track.width)), mat({ map: checkTex, polygonOffset: true, polygonOffsetFactor: -4 }), s0.x, .055, s0.y);
  finish.rotation.set(-Math.PI / 2, 0, -heading0); checkTex.repeat.set(1, 1);
  const gantry = new T.Group(); gantry.position.set(s0.x, 0, s0.y); gantry.rotation.y = -heading0; scene.add(gantry);
  const steel = mat({ color: '#3a3f45' }, 'lambert'), dark = mat({ color: '#1a1a1a' });
  for (const sgn of [-1, 1]) { const post = new T.Mesh(geo(new T.BoxGeometry(.5, 6.6, .5)), steel); post.position.set(0, 3.3, sgn * (track.half + 1.6)); gantry.add(post); }
  const beam = new T.Mesh(geo(new T.BoxGeometry(.7, 1.6, track.width + 3.7)), steel); beam.position.set(0, 6.2, 0); gantry.add(beam);
  const banner = new T.Mesh(geo(new T.PlaneGeometry(track.width - 1, 1.3)), mat({ map: signTex('LA CUEVA RING', '#344c3d', '#efe5d5') }, 'basic'));
  banner.position.set(-.36, 6.2, 0); banner.rotation.y = -Math.PI / 2; gantry.add(banner);
  const lamps = [];
  for (let i = 0; i < 3; i++) {
    const box = new T.Mesh(geo(new T.BoxGeometry(.3, 1.25, .9)), dark); box.position.set(-.5, 4.6, (i - 1) * 1.2); gantry.add(box);
    const lm = mat({ color: '#3a1210' }, 'basic'); const l = new T.Mesh(geo(new T.CircleGeometry(.3, 18)), lm); l.position.set(-.66, 4.6, (i - 1) * 1.2); l.rotation.y = -Math.PI / 2; gantry.add(l); lamps.push(lm);
  }
  // tribuna junto a la recta de meta (lado exterior)
  function along(s, d) { const f = ((s % track.L) + track.L) % track.L / track.step, i = Math.floor(f) % N, u = f - Math.floor(f), a = P[i], b = P[(i + 1) % N]; return { x: a.x + (b.x - a.x) * u + a.nx * d, z: a.y + (b.y - a.y) * u + a.ny * d, h: Math.atan2(b.y - a.y, b.x - a.x) }; }
  {
    const g = new T.Group(), at = along(0, -track.wall - 9); g.position.set(at.x, 0, at.z); g.rotation.y = -at.h; scene.add(g);
    const conc = mat({ color: '#8f9396' });
    for (let k = 0; k < 6; k++) { const st = new T.Mesh(geo(new T.BoxGeometry(84, .7, 2.2)), conc); st.position.set(0, .35 + k * .75, 4 - k * 1.6 + 1.6 * 2.5 - 4); g.add(st); }
    const crowd = new T.Mesh(geo(new T.PlaneGeometry(84, 9.4)), mat({ map: crowdTex, side: T.DoubleSide })); crowd.position.set(0, 2.8, 2.5 - 4 * 1.6 + 2.5); crowd.rotation.x = -Math.PI / 2 + .44; g.add(crowd);
    const roof = new T.Mesh(geo(new T.BoxGeometry(88, .35, 11)), mat({ color: '#efe5d5' })); roof.position.set(0, 9.2, -1.5); roof.rotation.x = .06; g.add(roof);
    for (let k = -2; k <= 2; k++) { const post = new T.Mesh(geo(new T.BoxGeometry(.4, 9.2, .4)), steel); post.position.set(k * 20, 4.6, -6.2); g.add(post); }
  }
  // vallas publicitarias con la marca de la casa
  const ads = [signTex('THE CAVE', '#3d3028', '#efe5d5'), signTex('LA CUEVA', '#efe5d5', '#344c3d'), signTex('THE CAVE', '#c94f3a', '#efe5d5')];
  for (let k = 0; k < 9; k++) {
    const s = (k + .5) * track.L / 9, side = k % 2 ? 1 : -1, at = along(s, side * (track.wall + 1.6));
    const g = new T.Group(); g.position.set(at.x, 0, at.z); g.rotation.y = -at.h; scene.add(g);
    const board = new T.Mesh(geo(new T.PlaneGeometry(10, 2.5)), mat({ map: ads[k % 3], side: T.DoubleSide })); board.position.set(0, 1.9, 0); g.add(board);
    for (const x of [-4.6, 4.6]) { const leg = new T.Mesh(geo(new T.BoxGeometry(.2, 1.9, .2)), steel); leg.position.set(x, .95, .05); g.add(leg); }
  }
  // árboles (instanciados) y colinas lejanas
  const treesAt = [];
  for (let i = 0; i < N; i += 4) for (const sgn of [-1, 1]) {
    if (rnd() < .4) continue;
    const p = P[i], d = sgn * (track.wall + 6 + rnd() * 45), x = p.x + p.nx * d, z = p.y + p.ny * d;
    let ok = true; for (let j = 0; j < N; j += 2) { const q = P[j]; if ((q.x - x) * (q.x - x) + (q.y - z) * (q.y - z) < (track.wall + 4) * (track.wall + 4)) { ok = false; break; } }
    if (ok) treesAt.push([x, z, .8 + rnd() * .7]);
  }
  for (let k = 0; k < 140; k++) { const a = rnd() * Math.PI * 2, r = 330 + rnd() * 200; treesAt.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, 1 + rnd() * .9]); }
  {
    const trunkG = geo(new T.CylinderGeometry(.25, .35, 2.4, 6)), crownG = geo(new T.ConeGeometry(2.4, 6.5, 8)), crown2 = geo(new T.IcosahedronGeometry(2.6, 0));
    const trunks = new T.InstancedMesh(trunkG, mat({ color: '#5a4030' }), treesAt.length), crowns = new T.InstancedMesh(crownG, mat({ color: '#2f5a2a' }), treesAt.length), round = new T.InstancedMesh(crown2, mat({ color: '#3f7338' }), treesAt.length);
    const m4 = new T.Matrix4(), q = new T.Quaternion(), sc = new T.Vector3(), ps = new T.Vector3();
    treesAt.forEach(([x, z, s], i) => {
      sc.set(s, s, s); ps.set(x, 1.2 * s, z); m4.compose(ps, q, sc); trunks.setMatrixAt(i, m4);
      const cone = i % 3 !== 0;
      ps.set(x, (cone ? 5.2 : 4.4) * s, z); sc.setScalar(cone ? s : 0.0001); m4.compose(ps, q, sc); crowns.setMatrixAt(i, m4);
      sc.setScalar(cone ? 0.0001 : s * 1.05); m4.compose(ps, q, sc); round.setMatrixAt(i, m4);
    });
    scene.add(trunks, crowns, round);
  }
  {
    const hillM = mat({ color: '#6f8a6a' });
    for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2 + rnd() * .2, r = 640 + rnd() * 80, h = 40 + rnd() * 70; const hill = new T.Mesh(geo(new T.ConeGeometry(110 + rnd() * 80, h, 7)), hillM); hill.position.set(cx + Math.cos(a) * r, h / 2 - 2, cz + Math.sin(a) * r); scene.add(hill); }
  }

  /* ---------- el coche (un único modelo) ---------- */
  const glass = mat({ color: '#1c2830', metalness: .4, roughness: .18 }, 'std');
  const tyre = mat({ color: '#141414', roughness: .9 }, 'std'), rimM = mat({ color: '#b9bcbf', metalness: .7, roughness: .3 }, 'std');
  const blackM = mat({ color: '#1b1b1b', roughness: .6 }, 'std'), stripeM = mat({ color: '#efe5d5', roughness: .5 }, 'std');
  const headM = mat({ color: '#fff6c8' }, 'basic');
  // carrocería: perfil lateral con curvas, extruido y estrechado por arriba (forma de coche, no de caja)
  function taper(g, y0, y1, k) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), t = Math.min(1, Math.max(0, (y - y0) / (y1 - y0))); p.setZ(i, p.getZ(i) * (1 - k * t)); }
    p.needsUpdate = true; g.computeVertexNormals(); return g;
  }
  const bodyShape = new T.Shape();
  bodyShape.moveTo(-2.18, .26); bodyShape.lineTo(2.0, .26);
  bodyShape.quadraticCurveTo(2.26, .28, 2.24, .44);
  bodyShape.quadraticCurveTo(2.15, .58, 1.55, .64);
  bodyShape.quadraticCurveTo(.9, .7, .5, .76);
  bodyShape.lineTo(-1.5, .8);
  bodyShape.quadraticCurveTo(-2.12, .8, -2.2, .66);
  bodyShape.lineTo(-2.18, .26);
  const bodyG = geo(new T.ExtrudeGeometry(bodyShape, { depth: 1.7, bevelEnabled: true, bevelThickness: .1, bevelSize: .08, bevelSegments: 4, steps: 1, curveSegments: 8 }));
  bodyG.translate(0, 0, -.85); taper(bodyG, .45, .85, .12);
  const cabShape = new T.Shape();
  cabShape.moveTo(-1.3, .74); cabShape.lineTo(.62, .72);
  cabShape.quadraticCurveTo(.25, 1.08, -.1, 1.16);
  cabShape.lineTo(-.85, 1.18);
  cabShape.quadraticCurveTo(-1.3, 1.1, -1.45, .84);
  cabShape.lineTo(-1.3, .74);
  const cabG = geo(new T.ExtrudeGeometry(cabShape, { depth: 1.3, bevelEnabled: true, bevelThickness: .05, bevelSize: .05, bevelSegments: 2, curveSegments: 8 }));
  cabG.translate(0, 0, -.65); taper(cabG, .74, 1.2, .22);
  const roofG = geo(new T.BoxGeometry(.78, .045, 1.02)); 
  const wheelG = geo(new T.CylinderGeometry(.36, .36, .3, 22)); wheelG.rotateX(Math.PI / 2);
  const rimG = geo(new T.CylinderGeometry(.23, .23, .32, 12)); rimG.rotateX(Math.PI / 2);
  const wingG = geo(new T.BoxGeometry(.42, .06, 1.95)), strutG = geo(new T.BoxGeometry(.12, .32, .08)), stripeG = geo(new T.BoxGeometry(4.0, .02, .3));
  const splitG = geo(new T.BoxGeometry(.3, .05, 1.85)), skirtG = geo(new T.BoxGeometry(2.6, .1, .06));
  const lightG = geo(new T.BoxGeometry(.06, .12, .34)), shadowG = geo(new T.PlaneGeometry(5.4, 2.7)), numG = geo(new T.CircleGeometry(.3, 20));
  const numTex = [1, 2].map(n => { const t = tex(64, 64, (x, w, h) => { x.fillStyle = '#efe5d5'; x.beginPath(); x.arc(w / 2, h / 2, w / 2 - 1, 0, 7); x.fill(); x.fillStyle = '#1b1b1b'; x.font = '800 40px "Instrument Sans",system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), w / 2, h / 2 + 2); }); t.wrapS = t.wrapT = T.ClampToEdgeWrapping; return t; });
  let built = 0;
  function carModel(color) {
    const root = new T.Group(), tilt = new T.Group(); root.add(tilt);
    const bodyM = mat({ color, metalness: .12, roughness: .4 }, 'std');
    tilt.add(new T.Mesh(bodyG, bodyM));
    tilt.add(new T.Mesh(cabG, glass));
    const roof = new T.Mesh(roofG, bodyM); roof.position.set(-.48, 1.2, 0); tilt.add(roof);
    const stripe = new T.Mesh(stripeG, stripeM); stripe.position.set(-.1, .885, 0); tilt.add(stripe);
    const wing = new T.Mesh(wingG, blackM); wing.position.set(-2.05, 1.12, 0); tilt.add(wing);
    for (const z of [-.6, .6]) { const s = new T.Mesh(strutG, blackM); s.position.set(-2.0, .94, z); tilt.add(s); }
    const split = new T.Mesh(splitG, blackM); split.position.set(2.12, .22, 0); tilt.add(split);
    const numM = mat({ map: numTex[built++ % 2], transparent: true }, 'basic');
    for (const z of [-.97, .97]) { const sk = new T.Mesh(skirtG, blackM); sk.position.set(0, .24, z * .93); tilt.add(sk); const n = new T.Mesh(numG, numM); n.position.set(.05, .52, z); n.rotation.y = z > 0 ? 0 : Math.PI; tilt.add(n); }
    const heads = [], tails = [];
    for (const z of [-.62, .62]) {
      const h = new T.Mesh(lightG, headM); h.position.set(2.27, .46, z * .95); tilt.add(h); heads.push(h);
      const tm = mat({ color: '#6a1610' }, 'basic'); const t = new T.Mesh(lightG, tm); t.position.set(-2.29, .6, z); tilt.add(t); tails.push(tm);
    }
    const wheels = [];
    for (const [x, z, front] of [[1.38, -.86, true], [1.38, .86, true], [-1.36, -.86, false], [-1.36, .86, false]]) {
      const hub = new T.Group(); hub.position.set(x, .36, z); root.add(hub);
      const spin = new T.Group(); hub.add(spin);
      spin.add(new T.Mesh(wheelG, tyre)); spin.add(new T.Mesh(rimG, rimM));
      wheels.push({ hub, spin, front });
    }
    const shadow = new T.Mesh(shadowG, keep(new T.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = .07; scene.add(shadow);
    scene.add(root);
    return { root, tilt, wheels, tails, shadow, roll: 0, pitch: 0, rot: 0 };
  }
  const models = new Map();
  const colors = opts.colors || ['#c94f3a', '#344c3d'];

  /* ---------- cámaras ---------- */
  const cams = [];
  function camFor(n) {
    if (!cams[n]) cams[n] = { cam: new T.PerspectiveCamera(62, 1, .3, 1200), h: null, pos: new T.Vector3(), look: new T.Vector3(), t: 0 };
    return cams[n];
  }
  let W = 1, H = 1;
  function resize(w, h, dpr) { W = w; H = h; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); }
  const tmp = new T.Vector3();
  function render(R, views, dt, o = {}) {
    dt = Math.min(.1, dt || .016);
    // coches
    R.cars.forEach((c, i) => {
      let m = models.get(c.id); if (!m) { m = carModel(c.color || colors[i % 2]); models.set(c.id, m); }
      m.root.position.set(c.x, 0, c.y); m.root.rotation.y = -c.h;
      m.shadow.position.set(c.x, .07, c.y); m.shadow.rotation.z = -c.h;
      const accel = (c.throttle || 0) - (c.brakeOn ? 1 : 0);
      m.roll += ((-(c.slip || 0) * .02) - m.roll) * Math.min(1, dt * 6); m.pitch += ((-accel * .018) - m.pitch) * Math.min(1, dt * 5);
      m.tilt.rotation.x = m.roll; m.tilt.rotation.z = m.pitch;
      m.rot -= (c.vF || 0) * dt / .36;
      for (const w of m.wheels) { w.spin.rotation.z = m.rot; if (w.front) w.hub.rotation.y = -(c.steer || 0) * .42; }
      for (const t of m.tails) t.color.set(c.brakeOn ? '#ff3b2b' : '#6a1610');
    });
    renderer.setScissorTest(true);
    views.forEach((v, n) => {
      const c = R.cars[v.car], k = camFor(n), cam = k.cam;
      if (k.h == null || Math.abs(c.x - k.pos.x) > 80 + 0 * c.speed) { k.h = c.h; k.pos.set(c.x - Math.cos(c.h) * 8, 3, c.y - Math.sin(c.h) * 8); }
      let da = c.h - k.h; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      k.h += da * Math.min(1, dt * 4.2);
      k.t += dt;
      const fx = Math.cos(k.h), fz = Math.sin(k.h), spd = Math.abs(c.vF || 0);
      if (o.demo) {
        // cámara de retransmisión que gira despacio alrededor del coche
        const a = k.h + 2.2 + Math.sin(k.t * .15) * 1.2;
        tmp.set(c.x + Math.cos(a) * 11, 3.4, c.y + Math.sin(a) * 11);
        k.pos.lerp(tmp, Math.min(1, dt * 2.5));
        cam.position.copy(k.pos); cam.lookAt(c.x, .9, c.y); cam.fov = 50;
      } else {
        const back = 7.4 + spd * .03, up = 2.7 + spd * .008;
        tmp.set(c.x - fx * back, up, c.y - fz * back);
        k.pos.lerp(tmp, 1 - Math.exp(-dt * 9));
        cam.position.copy(k.pos);
        if (c.hit > 0) cam.position.add(tmp.set((Math.random() - .5) * c.hit * .5, (Math.random() - .5) * c.hit * .4, (Math.random() - .5) * c.hit * .5));
        k.look.set(c.x + fx * 6, 1.05, c.y + fz * 6); cam.lookAt(k.look);
        cam.fov = 60 + Math.min(14, spd * .2);
      }
      cam.aspect = v.w / Math.max(1, v.h); cam.updateProjectionMatrix();
      const y = H - v.y - v.h;
      renderer.setViewport(v.x, y, v.w, v.h); renderer.setScissor(v.x, y, v.w, v.h);
      renderer.render(scene, cam);
    });
    if (views.length > 1) {
      // separador entre las dos mitades
      renderer.setClearColor('#14100d');
      const a = views[0], b = views[1];
      if (b.x > 0) { renderer.setScissor(a.x + a.w, 0, Math.max(1, b.x - a.w), H); } else { renderer.setScissor(0, H - b.y, W, Math.max(1, b.y - a.h)); }
      renderer.setViewport(0, 0, W, H); renderer.clear();
    }
  }
  function lights(n, go) { lamps.forEach((m, i) => m.color.set(go ? '#3fe05a' : i < n ? '#ff2a1a' : '#3a1210')); }
  function dispose() {
    for (const x of owned) { try { x.dispose(); } catch (e) { } }
    scene.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
    renderer.dispose(); try { renderer.forceContextLoss(); } catch (e) { }
    models.clear(); cams.length = 0;
  }
  canvas.dataset.renderer = '3d';
  return { kind: '3d', resize, render, lights, dispose };
}
