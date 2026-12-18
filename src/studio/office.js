import * as T from 'three';
import { box, sphere, cylinder, group, material, palette as P, textTexture, logoTexture, woodMaterial, mergeStatic } from './primitives.js';

export function buildOffice(scene, world) {
  // dos plantas: la oficina (planta baja) y la sala de juegos (planta 1); solo se ve la planta en la que estás
  const ground = new T.Group(), upper = new T.Group(); upper.visible = false; scene.add(ground, upper);
  let root = ground;
  const GW = world.W0 || world.W, GH = world.H0 || world.H;
  const wood = woodMaterial(), darkWood = material('#694b37'), green = material(P.green);
  const metal = material('#394138', .4), cream = material(P.cream), brass = material(P.brass, .4);
  const screens = [];
  const sizeZ = GH - 2;
  /* losa, juntas, muro norte y muro oeste de una planta que empieza en la columna ox */
  function shell(ox, sz) {
    box(root, ox + GW / 2, -.3, sz / 2, GW - 1, .6, sz - 1, '#b6a58d', .16);
    box(root, ox + GW / 2, -.01, sz / 2, GW - 1.4, .08, sz - 1.4, '#e1d7c6', .02);
    // Quiet stone joints give scale to the continuous, walkable circulation areas.
    for (let x = 2; x < GW - 1; x += 2) box(root, ox + x, .036, sz / 2, .012, .003, sz - 1.5, '#cbbfae', 0);
    for (let z = 3; z < sz; z += 2) box(root, ox + GW / 2, .037, z, GW - 1.5, .003, .012, '#cbbfae', 0);
    box(root, ox + GW / 2, 1.75, .8, GW - 1, 3.5, .2, P.green);
    box(root, ox + .8, 1.75, sz / 2, .2, 3.5, sz - 1, P.green);
    box(root, ox + GW - .8, .12, sz / 2, .18, .24, sz - 1, P.stone);
    box(root, ox + GW / 2, .12, sz - .7, GW - 1, .24, .18, P.stone);
  }
  shell(0, sizeZ);
  // Tall window bays, cream reveals and walnut mullions. Cutaway front remains open.
  const sky = new T.MeshBasicMaterial({ color: '#dfe9de' });
  for (const x of [3.2, 8.2, 22.4, 27.6]) {
    box(root, x, 2.1, .94, 3.7, 2.5, .13, P.cream);
    box(root, x, 2.1, 1.04, 3.48, 2.28, .07, sky);
    for (const dx of [-1.72, 0, 1.72]) box(root, x + dx, 2.1, 1.12, .055, 2.35, .09, P.walnut);
    box(root, x, 1.14, 1.13, 3.6, .055, .1, P.walnut);
    box(root, x, .87, 1.18, 3.9, .12, .42, wood);
  }
  for (let r = 0; r < world.ROWS; r++) {
    const z = world.TOP + r * (world.ZH + world.GAP) + 2.6;
    box(root, .93, 2, z, .13, 2.7, 4.1, P.cream);
    box(root, 1.04, 2, z, .06, 2.5, 3.9, sky);
    for (const dz of [-1.9, 0, 1.9]) box(root, 1.1, 2, z + dz, .09, 2.6, .05, P.walnut);
    box(root, 1.12, .8, z, .35, .1, 4.2, wood);
  }
  const brand = new T.MeshBasicMaterial({ map: logoTexture({ width: 1024, height: 154, pad: .1 }), toneMapped: false });
  const bx = world.brandX;   // rótulo de The Cave sobre el escritorio de Daniel
  box(root, bx, 2.45, 1.04, 6.8, 1.1, .08, brass);
  box(root, bx, 2.45, 1.1, 6.65, .98, .06, brand);
  for (const x of [bx - 2.9, bx + 2.9]) cylinder(root, x, 3.45, 2, .035, 1.2, metal);
  for (const x of [bx - 2.9, bx + 2.9]) {
    cylinder(root, x, 2.85, 2, .24, .12, P.cream);
    cylinder(root, x, 2.78, 2, .2, .025, new T.MeshBasicMaterial({ color: '#fff2d4' }));
  }

  function plant(x, z, tall = true) {
    const h = tall ? .5 : .25, g = group(root, x, .06, z);
    cylinder(g, 0, h / 2, 0, h * .5, h, P.stone, h * .38);
    cylinder(g, 0, h, 0, h * .43, .03, '#493f2b');
    const seed = Math.abs(Math.sin(x * 12 + z * 9));
    for (let i = 0; i < (tall ? 9 : 5); i++) {
      const angle = i * 2.4 + seed, height = h + .2 + (i % 4) * (tall ? .27 : .08);
      const stem = cylinder(g, Math.sin(angle) * .07, height / 2 + h / 2, Math.cos(angle) * .07, .018, height - h, '#647154');
      stem.rotation.z = Math.sin(angle) * .14;
      const leaf = sphere(g, Math.sin(angle) * .22, height, Math.cos(angle) * .22, tall ? .16 : .12, tall ? .33 : .17, .065, i % 2 ? '#647c54' : '#879b6d');
      leaf.rotation.set(.4 * Math.cos(angle), angle, .6 * Math.sin(angle));
    }
  }
  function shelf(x, z, width = 1.7, height = 1.9) {
    const g = group(root, x, .04, z);
    box(g, 0, height / 2, -.21, width, height, .12, darkWood);
    for (const s of [-1, 1]) box(g, s * (width / 2 - .045), height / 2, 0, .09, height, .54, wood);
    for (let i = 0; i < 4; i++) {
      const y = .08 + i * height / 3;
      box(g, 0, y, 0, width, .065, .54, wood);
      if (i === 3) continue;
      for (let j = 0; j < 8; j++) {
        const bh = .26 + (j * 17 % 9) * .015;
        box(g, -width / 2 + .16 + j * (width - .2) / 8, y + bh / 2 + .04, .04, .09 + j % 2 * .03, bh, .25,
          [P.green, P.cream, '#b29a7d', '#77583e', '#8b9b80'][j % 5], .008);
      }
    }
  }
  function board(x, z, kind) {
    const g = group(root, x, 0, z);
    for (const dx of [-.68, .68]) box(g, dx, .75, 0, .045, 1.5, .05, metal);
    box(g, 0, 1.65, 0, 1.7, 1.05, .065, wood);
    box(g, 0, 1.65, .045, 1.56, .91, .015, cream);
    if (kind === 'DIS') {
      for (let i = 0; i < 5; i++) box(g, -.58 + i * .28, 1.78, .06, .22, .3, .01, [P.green, P.sage, P.brass, '#d5bfa4', '#644937'][i]);
    } else {
      for (let i = 0; i < 5; i++) box(g, -.58 + i * .28, 1.45 + i * .045, .06, .16, .18 + i * .09, .01, i % 2 ? P.sage : P.green);
    }
  }
  function chair(x, z, south = false, color = P.green) {
    const g = group(root, x, 0, z); if (south) g.rotation.y = Math.PI;
    cylinder(g, 0, .3, 0, .055, .48, metal);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2, leg = box(g, Math.sin(a) * .17, .09, Math.cos(a) * .17, .06, .04, .38, metal);
      leg.rotation.y = a;
      sphere(g, Math.sin(a) * .32, .065, Math.cos(a) * .32, .055, .06, .04, metal);
    }
    box(g, 0, .57, 0, .63, .16, .6, color, .065);
    box(g, 0, .99, .27, .6, .74, .13, color, .06);
    for (const x of [-.36, .36]) { box(g, x, .79, .02, .06, .07, .46, metal); box(g, x, .65, .15, .045, .24, .045, metal); }
  }
  function desk(st) {
    const x = st.seat.x / 32, z = st.seat.y / 32, south = st.seat.dir === 'S';
    const sign = south ? 1 : -1, dz = z + sign * 1.16;
    const g = group(root, x, 0, dz);
    box(g, 0, .88, 0, 1.84, .105, .94, wood, .04);
    for (const xx of [-.78, .78]) for (const zz of [-.32, .32]) box(g, xx, .43, zz, .055, .82, .055, metal);
    box(g, -.57, .4, .05, .46, .68, .65, P.cream);
    for (let i = 0; i < 3; i++) box(g, -.57, .3 + i * .19, .39, .18, .015, .025, brass);
    box(g, 0, .944, -sign * .06, 1.05, .018, .55, '#52604d', .025);
    const screenGroup = group(g, 0, 0, sign * .19); if (south) screenGroup.rotation.y = Math.PI;
    box(screenGroup, 0, .97, 0, .42, .035, .24, metal);
    box(screenGroup, 0, 1.1, -.04, .045, .26, .05, metal);
    box(screenGroup, 0, 1.39, -.06, .88, .55, .055, metal);
    box(screenGroup, 0, 1.4, -.03, .8, .47, .012, '#1c2b26', .006);
    // pantalla viva: un lienzo que la vista redibuja según el estado real del agente
    const canvas = document.createElement('canvas'); canvas.width = 192; canvas.height = 112;
    const tex = new T.CanvasTexture(canvas); tex.colorSpace = T.SRGBColorSpace;
    const face = new T.Mesh(new T.PlaneGeometry(.78, .45), new T.MeshBasicMaterial({ map: tex, toneMapped: false }));
    face.position.set(0, 1.4, -.017); screenGroup.add(face);
    screens.push({ station: st, canvas, ctx: canvas.getContext('2d'), tex, face, kind: null, key: '', drawn: 0 });
    box(g, 0, .968, -sign * .27, .52, .035, .19, '#c5c6b7', .012);
    box(g, .45, .965, -sign * .23, .11, .035, .17, '#b9bcae', .025);
    cylinder(g, .72, 1.05, 0, .07, .19, P.cream);
    cylinder(g, .72, 1.15, 0, .058, .007, '#695241');
    box(g, -.76, .96, -.1, .19, .04, .3, P.sage, .008);
    chair(x, z, south);
  }
  function sofa(x, z, w = 2.75, rot = 0, color = P.green) {
    const g = group(root, x, 0, z); g.rotation.y = rot;
    for (const xx of [-w / 2 + .2, w / 2 - .2]) for (const zz of [-.28, .28]) cylinder(g, xx, .16, zz, .04, .25, P.walnut);
    box(g, 0, .42, 0, w, .45, .92, color, .1);
    box(g, 0, .83, -.38, w, .75, .24, color, .09);
    for (const xx of [-w / 2 + .1, w / 2 - .1]) box(g, xx, .68, 0, .25, .52, .94, color, .08);
    for (let i = 0; i < 3; i++) box(g, -w / 3 + i * w / 3, .67, .02, w / 3 - .09, .14, .65, P.sage, .065);
    const cushion = box(g, -w / 2 + .48, .96, -.1, .42, .42, .18, P.cream, .07); cushion.rotation.z = .15;
  }
  function armchair(x, z, rot = 0, color = P.green) {
    const g = group(root, x, 0, z); g.rotation.y = rot;
    for (const xx of [-.3, .3]) for (const zz of [-.28, .28]) cylinder(g, xx, .1, zz, .035, .2, P.walnut);
    box(g, 0, .36, 0, .86, .32, .82, color, .09);
    box(g, 0, .56, .04, .62, .12, .64, P.cream, .05);
    box(g, 0, .78, -.33, .86, .62, .2, color, .08);
    for (const xx of [-.38, .38]) box(g, xx, .6, 0, .14, .34, .8, color, .06);
  }
  function rug(x, z, w, d, color, border) { box(root, x, .075, z, w + .14, .02, d + .14, border, .01); box(root, x, .085, z, w, .022, d, color, .01); }
  function lamp(x, z) { cylinder(root, x, .03, z, .2, .05, P.dark); cylinder(root, x, .8, z, .025, 1.55, brass); cylinder(root, x, 1.65, z, .16, .26, P.cream, .24); }
  function globe(x, z) { cylinder(root, x, .35, z, .05, .7, P.walnut); sphere(root, x, .95, z, .27, .27, .27, '#6f8a7a'); box(root, x, .95, z, .6, .03, .03, brass); }
  function table(x, z, w, d) {
    box(root, x, .69, z, w, .12, d, wood, .12);
    for (const dx of [-w * .36, w * .36]) for (const dz of [-d * .3, d * .3]) box(root, x + dx, .34, z + dz, .06, .65, .06, metal);
  }
  /* mesa de póker ovalada: pie, canto de nogal acolchado, fieltro verde, cartas y fichas */
  function pokerTable(f) {
    const g = group(root, f.x, 0, f.z), rx = f.w / 2, rz = f.d / 2;
    const oval = (y, h, k, mat, r2) => { const m = cylinder(g, 0, y, 0, 1, h, mat, r2); m.scale.set(rx * k, 1, rz * k); return m; };
    cylinder(g, 0, .2, 0, .32, .4, P.dark, .5);
    cylinder(g, 0, .03, 0, .7, .06, P.dark);
    oval(.62, .18, .82, '#2a1d15');
    oval(.74, .1, 1, '#3d2618', .98);
    oval(.77, .09, .985, material('#5a3d28', .45));
    oval(.79, .05, .9, material('#1f5a3a', .95));
    const line = oval(.818, .004, .7, new T.MeshBasicMaterial({ color: '#4f7d5c' })); line.castShadow = false;
    oval(.82, .004, .68, material('#1f5a3a', .95));
    const n = f.main ? 5 : 3;
    for (let i = 0; i < n; i++) { const card = box(g, (i - (n - 1) / 2) * .2, .83, -.02, .14, .008, .2, P.cream, .01); card.rotation.y = (i - 2) * .02; }
    const chipCols = ['#c2403a', '#2f5d8a', P.cream, '#e6c76a', '#241811'];
    for (let k = 0; k < f.seats; k++) {
      const a = k / f.seats * Math.PI * 2 + .4, px = Math.cos(a) * rx * .7, pz = Math.sin(a) * rz * .62;
      for (let j = 0; j < 3 + (k % 3); j++) cylinder(g, px, .83 + j * .026, pz, .05, .022, chipCols[(k + j) % 5]);
    }
    if (f.main) { for (let j = 0; j < 6; j++) cylinder(g, .05, .83 + j * .026, .25, .055, .022, chipCols[j % 5]); box(g, -.45, .84, .32, .14, .03, .14, P.cream, .04); }
  }
  for (const R of Object.values(world.rooms)) {
    if (R.level) continue;                            // la planta 1 se construye aparte
    const x = R.rx, z = R.ry, centerX = x + R.w / 2;
    box(root, centerX, .045, z + R.h / 2, R.w - .16, .045, R.h - .16, ['DIR', 'LOUNGE', 'MEET'].includes(R.id) ? '#b49573' : '#c4ab89', .025);
    for (let p = 0; p < R.w * 2; p++) box(root, x + .25 + p * .5, .071, z + R.h / 2, .012, .003, R.h - .2, '#ad9475', 0);
    const sign = new T.MeshBasicMaterial({ map: textTexture(R.short.toUpperCase(), { width: 512, height: 80, size: 30 }) });
    const label = new T.Mesh(new T.PlaneGeometry(3.6, .56), sign); label.rotation.x = -Math.PI / 2; label.position.set(centerX, .082, z + R.h + .55); root.add(label);
    if (R.kind === 'dept') {
      shelf(x + .95, z + .48, 1.65, 1.7);
      board(x + 3.5, z + .5, R.id);
      shelf(x + 6.1, z + .48, 1.75, 1.25);
      plant(x + 3.5, z + 1.5); plant(x + 4.5, z + 4.5, false);
      if (R.c === 0) plant(x + 7.5, z + .5); else if (R.c === 2) plant(x + 7.5, z + 3.5);
    } else if (R.kind === 'dir') {
      // el mejor despacho: salón junto a las ventanas, librerías de nogal y escritorio de dirección bajo el rótulo
      rug(x + 4, z + 2.4, 5.8, 4.4, P.green, P.brass);
      rug(x + 13.5, z + 2.9, 6.6, 3.8, '#5a3d28', P.brass);
      sofa(x + 3.5, z + 1.25, 2.75, 0, P.green); table(x + 4, z + 2.6, 1.5, .7);
      armchair(x + 2.5, z + 3.75, Math.PI, '#5d6e52'); armchair(x + 5.5, z + 3.75, Math.PI, '#5d6e52');
      shelf(x + 7, z + .48, 1.75, 2.3); shelf(x + 9, z + .48, 1.75, 2.3); shelf(x + 16, z + .48, 1.75, 2.3);
      box(root, x + 13, .45, z + .45, 2.4, .85, .5, P.walnut, .04);
      for (let i = 0; i < 4; i++) box(root, x + 12.1 + i * .6, .95, z + .45, .35, .2 + (i % 2) * .12, .25, [P.cream, P.green, P.brass, P.sage][i], .02);
      chair(x + 12.5, z + 3.8, false, '#5a3d28'); chair(x + 13.5, z + 3.8, false, '#5a3d28');
      globe(x + 15.5, z + 3.5); lamp(x + 10.5, z + 1.4);
      plant(x + 1.5, z + .5); plant(x + 16.5, z + 4.5); plant(x + 1.5, z + 4.5, false);
    } else if (R.kind === 'office') {
      // segundo despacho, independiente
      rug(x + 4, z + 2.9, 5.6, 3.6, '#6b4a2f', P.brass);
      shelf(x + 2, z + .48, 1.75, 2.1);
      board(x + 6.5, z + .5, 'DIS');
      chair(x + 3.5, z + 3.8, false, P.walnut); chair(x + 4.5, z + 3.8, false, P.walnut);
      armchair(x + 1.5, z + 3.5, Math.PI / 2, '#6b4a2f');
      plant(x + 6.5, z + 3.5); plant(x + 1.5, z + 2.5, false);
    } else if (R.kind === 'meet') {
      box(root, centerX, .08, z + 3, 6.9, .035, 4.2, '#879079');
      table(centerX, z + 3, 5.5, 1.65);
      for (let i = 0; i < 6; i++) { chair(x + 1.5 + i, z + 1.75, true); chair(x + 1.5 + i, z + 4.75); }
      board(x + .5, z + .5, R.id); plant(x + 7.5, z + .5);
      box(root, centerX, .78, z + 3, .75, .04, .5, P.cream);
    } else if (R.kind === 'lounge') {
      for (let i = 0; i < 3; i++) box(root, x + .5 + i, .5, z + .5, .96, .95, .8, P.green);
      box(root, x + 1.5, 1.02, z + .5, 3, .1, .95, wood);
      box(root, x + 3.5, .6, z + .5, .72, 1.2, .72, '#4d5145');
      box(root, x + 3.5, 1.22, z + .6, .5, .45, .42, metal);
      box(root, x + 3.5, 1.28, z + .83, .28, .2, .02, P.brass);
      box(root, x + 4.5, .92, z + .5, .8, 1.8, .8, P.cream);
      box(root, x + 7.5, 1, z + .5, .85, 2, .85, P.green);
      lamp(x + 5.5, z + .6);
      shelf(x + 11, z + .48, 1.75, 1.6); shelf(x + 15, z + .48, 1.75, 1.6);
      plant(x + 12.5, z + .5); plant(x + 17.5, z + .5, false);
      box(root, centerX, .085, z + 4, R.w - .3, .03, 3.6, '#d1bea1');
    } else if (R.kind === 'recep') {
      box(root, centerX, .6, z + 1.5, 3.85, 1.2, .9, wood, .08);
      box(root, centerX, 1.24, z + 1.5, 4, .1, 1, P.cream);
      const name = new T.MeshBasicMaterial({ map: logoTexture({ width: 768, height: 160, pad: .1 }), toneMapped: false });
      box(root, centerX, .72, z + 1.96, 2.4, .5, .02, name);
      armchair(x + 7.5, z + 3.6, 0, P.green);
      plant(x + .5, z + .5); plant(x + 7.5, z + .5);
    }
  }
  // asientos de la zona común y la recepción (los mismos que usa la simulación para esperar)
  const levelOf = f => (world.rooms[f.room] && world.rooms[f.room].level) || 0;
  function furnish(level) {
    for (const f of world.furniture || []) {
      if (levelOf(f) !== level) continue;
      if (f.type === 'sofa') sofa(f.x, f.z, f.w, 0, f.room === 'RECEP' ? '#8a775f' : '#5a6e5d');
      else if (f.type === 'table') table(f.x, f.z, f.w, f.d);
      else if (f.type === 'stairs') stairs3d(f);
      else if (f.type === 'poker') { pokerTable(f); for (const dx of [-2, 0, 2]) { chair(f.x + dx, f.z - 1.25, true, '#2c1d16'); chair(f.x + dx, f.z + 1.75, false, '#2c1d16'); } }
      else if (f.type === 'chess') { chessTable3d(f); chair(f.x, f.z - 1.25, true, '#3d3028'); chair(f.x, f.z + 1.75, false, '#3d3028'); }
      else if (f.type === 'rig') rig3d(f);
      else if (f.type === 'screen') bigScreen3d(f);
    }
  }
  /* escalera: 'up' sube hacia el norte (planta baja); 'down' es el hueco que baja (planta 1) */
  function stairs3d(f) {
    const w = 1.8, n = 9;
    if (f.dir === 'up') {
      const rise = 2.3, run = 2;
      for (let i = 0; i < n; i++) { const top = (i + 1) * rise / n, zc = f.z + run / 2 - (i + .5) * run / n; box(root, f.x, top / 2, zc, w, top, run / n + .01, i % 2 ? '#a9825a' : '#b48a5f', .01); }
      const len = Math.hypot(run, rise), ang = Math.atan2(rise, run);
      for (const sx of [-1, 1]) {
        const side = box(root, f.x + sx * (w / 2 + .05), rise / 2 + .05, f.z, .1, .12, len, P.walnut, .02); side.rotation.x = ang;
        const rail = box(root, f.x + sx * (w / 2 + .05), rise / 2 + .95, f.z, .06, .06, len, brass, .02); rail.rotation.x = ang;
        for (let k = 0; k < 4; k++) { const t = (k + .5) / 4; box(root, f.x + sx * (w / 2 + .05), rise * t + .45, f.z + run / 2 - run * t, .04, .9, .04, metal); }
      }
    } else {
      box(root, f.x, .05, f.z, w + .2, .04, 2.1, '#2a1d15', .01);
      for (let i = 0; i < n; i++) { const zc = f.z - 1 + (i + .5) * 2 / n, c = new T.Color('#b48a5f').multiplyScalar(.25 + .75 * (i / n)); box(root, f.x, .075, zc, w, .02, 2 / n - .03, '#' + c.getHexString(), .005); }
      for (const [x0, z0, x1, z1] of [[-1, -1, 1, -1], [-1, -1, -1, 1], [1, -1, 1, 1]]) {
        const cx = f.x + (x0 + x1) / 2 * (w / 2 + .1), cz = f.z + (z0 + z1) / 2 * 1.05, alongX = z0 === z1, len = alongX ? w + .2 : 2.1;
        box(root, cx, .95, cz, alongX ? len : .06, .06, alongX ? .06 : len, brass, .02);
        for (let k = 0; k <= 3; k++) { const t = k / 3; box(root, f.x + (x0 + (x1 - x0) * t) * (w / 2 + .1), .48, f.z + (z0 + (z1 - z0) * t) * 1.05, .04, .92, .04, metal); }
      }
    }
  }
  /* mesa de ajedrez: pie, tablero de 8×8 y algunas piezas */
  function chessTable3d(f) {
    const g = group(root, f.x, 0, f.z);
    cylinder(g, 0, .36, 0, .1, .7, P.walnut); cylinder(g, 0, .03, 0, .4, .06, P.dark);
    box(g, 0, .74, 0, 1.25, .07, 1.25, darkWood, .03);
    box(g, 0, .785, 0, 1.02, .02, 1.02, '#2a1d15', .005);
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) box(g, -.4375 + i * .125, .8, -.4375 + j * .125, .125, .012, .125, (i + j) % 2 ? '#7a5236' : P.cream, 0);
    const piece = (i, j, white, tall) => { const px = -.4375 + i * .125, pz = -.4375 + j * .125, col = white ? '#f3ebdd' : '#2a1d15'; cylinder(g, px, .82, pz, .042, .03, col); cylinder(g, px, .86 + (tall ? .03 : 0), pz, .022, tall ? .1 : .05, col, .034); sphere(g, px, tall ? .95 : .905, pz, .028, .028, .028, col); };
    for (const [i, j, w, t] of [[0, 0, 0, 1], [3, 0, 0, 1], [4, 0, 0, 1], [7, 0, 0, 1], [1, 1, 0, 0], [2, 1, 0, 0], [5, 1, 0, 0], [6, 1, 0, 0], [3, 3, 0, 0], [4, 4, 1, 0], [2, 5, 1, 1], [1, 6, 1, 0], [5, 6, 1, 0], [6, 6, 1, 0], [0, 7, 1, 1], [4, 7, 1, 1], [7, 7, 1, 1]]) piece(i, j, w, t);
  }
  /* puesto de simulación: bastidor, baquet, volante, pedales y pantalla (mira al norte) */
  let trackTex = null;
  function trackTexture() {
    if (trackTex) return trackTex;
    const c = document.createElement('canvas'); c.width = 512; c.height = 288; const x = c.getContext('2d');
    const sky = x.createLinearGradient(0, 0, 0, 120); sky.addColorStop(0, '#7fb2df'); sky.addColorStop(1, '#d9ecf5'); x.fillStyle = sky; x.fillRect(0, 0, 512, 120);
    x.fillStyle = '#4f8a3e'; x.fillRect(0, 110, 512, 178);
    x.fillStyle = '#3d4045'; x.beginPath(); x.moveTo(180, 288); x.lineTo(240, 112); x.lineTo(272, 112); x.lineTo(332, 288); x.fill();
    x.strokeStyle = '#efe5d5'; x.lineWidth = 3; x.setLineDash([16, 14]); x.beginPath(); x.moveTo(256, 288); x.lineTo(256, 114); x.stroke(); x.setLineDash([]);
    x.fillStyle = '#c94f3a'; x.fillRect(236, 220, 40, 30); x.fillStyle = '#1d1f22'; x.fillRect(232, 244, 10, 10); x.fillRect(270, 244, 10, 10);
    x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(12, 12, 120, 34); x.fillStyle = '#f1d9a0'; x.font = '700 20px sans-serif'; x.fillText('VUELTA 1/3', 22, 36);
    trackTex = new T.CanvasTexture(c); trackTex.colorSpace = T.SRGBColorSpace; return trackTex;
  }
  function rig3d(f) {
    const g = group(root, f.x, 0, f.z), body = material('#24272c', .5), col = material(f.color, .55);
    box(g, 0, .06, 0, 1.3, .1, 1.9, body, .03);
    for (const sx of [-.55, .55]) box(g, sx, .2, 0, .08, .2, 1.8, metal);
    box(g, 0, .35, .45, .62, .22, .62, col, .08);
    const back = box(g, 0, .78, .78, .62, .78, .16, col, .08); back.rotation.x = -.18;
    for (const sx of [-.28, .28]) box(g, sx, .55, .5, .1, .3, .55, col, .04);
    box(g, 0, .6, -.3, .08, .7, .08, metal);
    const wheel = new T.Mesh(new T.TorusGeometry(.17, .028, 8, 24), material('#141414', .6)); wheel.position.set(0, .98, -.28); wheel.rotation.x = -.5; wheel.castShadow = true; g.add(wheel);
    box(g, 0, .15, -.62, .38, .08, .22, '#141414');
    box(g, 0, .7, -.85, .08, 1, .08, metal);
    box(g, 0, 1.3, -.88, 1.35, .74, .07, '#111316', .02);
    const face = new T.Mesh(new T.PlaneGeometry(1.26, .66), new T.MeshBasicMaterial({ map: trackTexture(), toneMapped: false })); face.position.set(0, 1.3, -.84); g.add(face);
  }
  function bigScreen3d(f) {
    box(root, f.x, 1.75, f.z, f.w + .12, 2.15, .1, '#111316', .03);
    const face = new T.Mesh(new T.PlaneGeometry(f.w, 2), new T.MeshBasicMaterial({ map: trackTexture(), toneMapped: false })); face.position.set(f.x, 1.75, f.z + .06); root.add(face);
    box(root, f.x, .3, f.z + .25, f.w * .6, .5, .4, '#24272c', .04);
  }
  furnish(0);
  // mamparas de vidrio de los despachos: perfiles de nogal (fusionados) y vidrio aparte, sin sombra
  const glass = new T.MeshStandardMaterial({ color: '#dcebe6', transparent: true, opacity: .2, roughness: .08, metalness: .1, depthWrite: false });
  const panes = [];
  for (const w of world.walls || []) {
    const len = Math.hypot(w.x1 - w.x0, w.z1 - w.z0); if (len < .1) continue;
    const alongX = Math.abs(w.x1 - w.x0) > Math.abs(w.z1 - w.z0), cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2, H = 2.15;
    box(root, cx, .05, cz, alongX ? len : .1, .1, alongX ? .1 : len, P.walnut, .01);
    box(root, cx, H, cz, alongX ? len : .08, .07, alongX ? .08 : len, P.walnut, .01);
    const posts = Math.max(1, Math.round(len / 1.5));
    for (let i = 0; i <= posts; i++) { const t = i / posts; box(root, w.x0 + (w.x1 - w.x0) * t, H / 2, w.z0 + (w.z1 - w.z0) * t, .07, H, .07, P.walnut, .01); }
    const pane = new T.Mesh(new T.BoxGeometry(alongX ? len : .02, H - .1, alongX ? .02 : len), glass);
    pane.position.set(cx, H / 2, cz); pane.renderOrder = 2; panes.push(pane);
  }
  const allStations = [...new Set([...Object.values(world.stations), ...world.spare])];
  allStations.forEach(desk);
  for (let c = 0; c < 2; c++) for (let r = 0; r < world.ROWS - 1; r++) plant(10.5 + c * 10, 9.5 + r * 8, r % 2 === 0);
  const entrance = world.spawn.x / 32;
  box(root, entrance, -.02, sizeZ + .5, 5.8, .2, 2, '#cbbb9f');
  /* ---------- planta 1 · sala de juegos ---------- */
  root = upper;
  const ox = world.UPX || 0, up = world.floors && world.floors[1];
  if (up) {
    const sz = up.y1;
    shell(ox, sz);
    for (const x of [3.2, 8.2, 22.4, 27.6]) {
      box(root, ox + x, 2.1, .94, 3.7, 2.5, .13, P.cream); box(root, ox + x, 2.1, 1.04, 3.48, 2.28, .07, sky);
      for (const dx of [-1.72, 0, 1.72]) box(root, ox + x + dx, 2.1, 1.12, .055, 2.35, .09, P.walnut);
      box(root, ox + x, 1.14, 1.13, 3.6, .055, .1, P.walnut);
    }
    const signMat = new T.MeshBasicMaterial({ map: textTexture('PLANTA 1 · SALA DE JUEGOS', { bg: '#3d3028', ink: '#f1d9a0', width: 1024, height: 120, size: 54 }), toneMapped: false });
    box(root, ox + 16.5, 2.45, 1.04, 6.4, .8, .08, brass); box(root, ox + 16.5, 2.45, 1.1, 6.25, .7, .05, signMat);
    const FLOOR = { poker: '#6e3034', chess: '#9a7350', race: '#3a3e45', hall: '#c4ab89' };
    for (const R of Object.values(world.rooms)) {
      if (!R.level) continue;
      const x = R.rx, z = R.ry, centerX = x + R.w / 2;
      box(root, centerX, .045, z + R.h / 2, R.w - .16, .045, R.h - .16, FLOOR[R.kind] || '#c4ab89', .025);
      const sign = new T.MeshBasicMaterial({ map: textTexture(R.short.toUpperCase(), { width: 512, height: 80, size: 30 }) });
      const label = new T.Mesh(new T.PlaneGeometry(3.6, .56), sign); label.rotation.x = -Math.PI / 2; label.position.set(centerX, .082, z + R.h + .55); root.add(label);
      if (R.kind === 'poker') {
        rug(x + 4, z + 3.2, 7.4, 4.6, '#7a3438', P.brass);
        for (let i = 0; i < 3; i++) box(root, x + .5 + i, .5, z + .5, .96, .95, .8, '#3d2618');
        box(root, x + 1.5, 1.02, z + .5, 3, .1, .95, wood);
        for (let i = 0; i < 5; i++) cylinder(root, x + .3 + i * .6, 1.17, z + .4, .04, .2, [P.green, '#7a3438', P.brass, P.cream, '#5d6e52'][i]);
        shelf(x + 5, z + .48, 1.75, 2); plant(x + 7.5, z + .5); plant(x + .5, z + 5.5, false); plant(x + 7.5, z + 5.5, false);
      } else if (R.kind === 'chess') {
        rug(x + 4, z + 3.4, 5.8, 4.6, '#4f3b2d', P.cream);
        shelf(x + 1, z + .48, 1.75, 2.1); shelf(x + 7, z + .48, 1.75, 2.1); lamp(x + 3.5, z + .6);
        armchair(x + .6, z + 3.5, Math.PI / 2, '#6b4a2f'); armchair(x + 7.4, z + 3.5, -Math.PI / 2, '#6b4a2f');
        plant(x + .5, z + 5.5); plant(x + 7.5, z + 5.5, false);
      } else if (R.kind === 'race') {
        box(root, x + 7.5, .6, z + .5, .7, 1.2, .7, P.cream); plant(x + .5, z + 5.5); plant(x + 7.5, z + 5.5, false);
      } else if (R.kind === 'hall') {
        for (let i = 0; i < 3; i++) box(root, x + 11.5 + i, .5, z + .5, .96, .95, .8, P.green);
        box(root, x + 12.5, 1.02, z + .5, 3, .1, .95, wood);
        box(root, x + 14.5, .6, z + .5, .72, 1.2, .72, '#4d5145'); box(root, x + 15.5, .92, z + .5, .8, 1.8, .8, P.cream);
        shelf(x + 20, z + .48, 1.75, 1.6); lamp(x + 17.5, z + .6);
        plant(x + .5, z + 5.5); plant(x + 25.5, z + .5); plant(x + 22.5, z + .5, false); plant(x + 9.5, z + .5, false);
        box(root, x + 14.5, .085, z + 4, 13, .03, 3.6, '#d1bea1');
      }
    }
    furnish(1);
    for (let c = 0; c < 2; c++) plant(ox + 10.5 + c * 10, 9.5, true);
  }
  root = ground;
  // Static details are merged before the live screens (redrawn every few frames) join the scene.
  const animated = [];
  for (const s of screens) { const f = s.face; f.updateWorldMatrix(true, false); f.matrixWorld.decompose(f.position, f.quaternion, f.scale); f.removeFromParent(); animated.push(f); }
  mergeStatic(ground); mergeStatic(upper); animated.forEach(f => scene.add(f)); panes.forEach(p => scene.add(p));
  // lo que va suelto en la escena (pantallas vivas y vidrios) pertenece a la planta baja
  return { screens, root: ground, floors: [ground, upper], groundExtras: animated.concat(panes) };
}
