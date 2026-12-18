/* ============================================================
   LA CUEVA · motor del simulador de carreras (sin DOM, sin IA, sin red)
   Un único circuito cerrado (curva suave por puntos de control), física
   arcade de un único modelo de coche, hierba que frena, muros, choques
   entre coches, vueltas con cronómetro y un piloto automático.
   Unidades: metros y segundos. Paso fijo de simulación de 1/120 s.
   ============================================================ */
const RaceEngine = (() => {
  const DT = 1 / 120;
  // circuito «La Cueva Ring»: recta de meta, curvas rápidas, horquilla y enlazadas
  const POINTS = [
    [0, 0], [120, 0], [230, 4], [300, 30], [334, 86], [322, 148], [272, 182], [214, 196], [178, 232], [186, 286],
    [236, 318], [310, 324], [372, 346], [404, 398], [388, 452], [330, 476], [250, 470], [170, 452], [96, 446], [28, 462],
    [-40, 470], [-104, 446], [-136, 392], [-120, 336], [-70, 304], [-44, 254], [-78, 204], [-138, 172], [-170, 116], [-152, 52], [-96, 10]
  ];
  const CAR = {
    length: 4.4, width: 1.9, radius: 1.12,
    maxSpeed: 64, accel: 15, brake: 28, reverse: 9, coast: 1.6, drag: .0008,
    grip: 31, yawMax: 2.5, offGrip: .55, offDrag: 1.25
  };

  /* ---------- circuito ---------- */
  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return [
      .5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      .5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
    ];
  }
  function buildTrack(points, opts) {
    const o = Object.assign({ width: 13, step: 2, runoff: 7 }, opts || {});
    const sc = o.scale || .72, P = (points || POINTS).map(q => [q[0] * sc, q[1] * sc]), n = P.length, dense = [];
    for (let i = 0; i < n; i++) {
      const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
      for (let k = 0; k < 40; k++) dense.push(catmull(p0, p1, p2, p3, k / 40));
    }
    const cum = [0];
    for (let i = 1; i <= dense.length; i++) { const a = dense[i - 1], b = dense[i % dense.length]; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const total = cum[cum.length - 1], N = Math.round(total / o.step), step = total / N, pts = [];
    let j = 0;
    for (let i = 0; i < N; i++) {
      const s = i * step; while (cum[j + 1] < s) j++;
      const a = dense[j], b = dense[(j + 1) % dense.length], u = (s - cum[j]) / ((cum[j + 1] - cum[j]) || 1);
      pts.push({ x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, s });
    }
    for (let i = 0; i < N; i++) {
      const a = pts[(i - 1 + N) % N], b = pts[(i + 1) % N], p = pts[i];
      let tx = b.x - a.x, ty = b.y - a.y; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      p.tx = tx; p.ty = ty; p.nx = -ty; p.ny = tx; p.a = Math.atan2(ty, tx);
    }
    for (let i = 0; i < N; i++) {
      const a = pts[(i - 2 + N) % N], b = pts[(i + 2) % N];
      let d = b.a - a.a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      pts[i].k = d / (4 * step);
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pts) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
    return { pts, N, L: total, step, width: o.width, half: o.width / 2, wall: o.width / 2 + o.runoff, bounds: { minX, minY, maxX, maxY } };
  }

  /* posición sobre el circuito: índice más cercano, distancia recorrida y desplazamiento lateral */
  function project(T, x, y, hint) {
    let best = -1, bd = Infinity;
    const scan = (i0, i1) => { for (let k = i0; k <= i1; k++) { const i = ((k % T.N) + T.N) % T.N, p = T.pts[i], d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y); if (d < bd) { bd = d; best = i; } } };
    if (hint == null || hint < 0) scan(0, T.N - 1); else { scan(hint - 30, hint + 30); if (bd > (T.wall + 10) * (T.wall + 10)) scan(0, T.N - 1); }
    const p = T.pts[best], dx = x - p.x, dy = y - p.y;
    const along = dx * p.tx + dy * p.ty, lat = dx * p.nx + dy * p.ny;
    let s = p.s + along; if (s < 0) s += T.L; if (s >= T.L) s -= T.L;
    return { i: best, s, d: lat };
  }
  function pointAt(T, s, d) {
    s = ((s % T.L) + T.L) % T.L;
    const f = s / T.step, i = Math.floor(f) % T.N, u = f - Math.floor(f), a = T.pts[i], b = T.pts[(i + 1) % T.N];
    const x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u, nx = a.nx + (b.nx - a.nx) * u, ny = a.ny + (b.ny - a.ny) * u, l = Math.hypot(nx, ny) || 1;
    return { x: x + nx / l * (d || 0), y: y + ny / l * (d || 0), a: Math.atan2(b.y - a.y, b.x - a.x), i };
  }

  /* ---------- carrera ---------- */
  function createRace(opts) {
    const o = Object.assign({ laps: 3, countdown: 3 }, opts || {});
    const T = o.track || buildTrack();
    const cars = o.players.map((p, i) => {
      const lane = o.players.length === 1 ? 0 : (i === 0 ? -3 : 3);
      const g = pointAt(T, -14, lane);
      const c = { id: p.id, name: p.name, color: p.color, bot: !!p.bot, skill: p.skill || .92, x: g.x, y: g.y, h: g.a, vx: 0, vy: 0, steer: 0, speed: 0, vF: 0, slip: 0, hint: g.i, s: 0, d: lane, prog: -14, lapsDone: 0, lapStart: 0, laps: [], best: null, finished: false, time: null, off: false, wrongWay: 0, hit: 0, stuck: 0, recover: 0, throttle: 0, brakeOn: false, grid: { x: g.x, y: g.y, h: g.a } };
      const pr = project(T, c.x, c.y, -1); c.hint = pr.i; c.s = pr.s; c.d = pr.d; c.lastS = pr.s;
      return c;
    });
    return { T, cars, laps: o.laps, phase: 'grid', clock: -o.countdown, t: 0, firstFinish: null, done: false, events: [] };
  }

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  function wrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }

  /* física de un coche durante un paso */
  function drive(R, c, inp, dt) {
    const T = R.T;
    let throttle = clamp(inp.throttle || 0, 0, 1), brake = clamp(inp.brake || 0, 0, 1), steerIn = clamp(inp.steer || 0, -1, 1);
    if (c.finished) { throttle = 0; brake = .35; }
    c.throttle = throttle; c.brakeOn = brake > 0;
    // dirección progresiva (más rápida al volver al centro)
    const rate = Math.abs(steerIn) < Math.abs(c.steer) ? 10 : 6;
    c.steer += (steerIn - c.steer) * Math.min(1, dt * rate);
    const fx0 = Math.cos(c.h), fy0 = Math.sin(c.h);
    const vF0 = c.vx * fx0 + c.vy * fy0;
    const off = Math.abs(c.d) > T.half + .4;
    const gripLat = CAR.grip * (off ? CAR.offGrip : 1);
    // giro: limitado por el agarre a alta velocidad, suave a baja velocidad
    const sp = Math.abs(vF0), dir = vF0 >= 0 ? 1 : -1;
    const yaw = c.steer * Math.min(CAR.yawMax, gripLat / Math.max(sp, 5)) * Math.min(1, sp / 2.5) * dir;
    c.h = wrap(c.h + yaw * dt);
    const fx = Math.cos(c.h), fy = Math.sin(c.h), rx = -fy, ry = fx;
    let vF = c.vx * fx + c.vy * fy, vR = c.vx * rx + c.vy * ry;
    // motor, freno y marcha atrás
    if (throttle > 0) { if (vF < 0) vF += CAR.brake * throttle * dt; else vF += throttle * CAR.accel * Math.max(0, 1 - Math.pow(Math.max(vF, 0) / CAR.maxSpeed, 1.7)) * dt; }
    if (brake > 0) { if (vF > .6) vF -= CAR.brake * brake * dt; else vF = Math.max(-CAR.reverse, vF - 7 * brake * dt); }
    const res = (CAR.coast * (throttle || brake ? .3 : 1) + CAR.drag * vF * vF) * dt + (off ? CAR.offDrag * Math.abs(vF) * dt : 0);
    if (Math.abs(vF) <= res) vF = 0; else vF -= Math.sign(vF) * res;
    // agarre lateral: la velocidad gira hacia el morro sin perder rapidez (con un poco de derrape)
    const speed = Math.hypot(vF, vR), keep = Math.exp(-dt * (off ? 3.5 : 8.5));
    vR *= keep;
    if (speed > .01) { const nf = Math.sqrt(Math.max(0, speed * speed - vR * vR)); vF = (vF >= 0 ? 1 : -1) * nf * (1 - Math.min(.5, Math.abs(vR) * .012) * dt * 4); }
    c.vx = fx * vF + rx * vR; c.vy = fy * vF + ry * vR;
    c.x += c.vx * dt; c.y += c.vy * dt;
    c.vF = vF; c.slip = vR; c.speed = Math.hypot(c.vx, c.vy); c.off = off;
    // muros
    const pr = project(T, c.x, c.y, c.hint); c.hint = pr.i;
    if (Math.abs(pr.d) > T.wall) {
      const p = T.pts[pr.i], sgn = Math.sign(pr.d), over = Math.abs(pr.d) - T.wall;
      c.x -= p.nx * sgn * over; c.y -= p.ny * sgn * over;
      const vn = c.vx * p.nx + c.vy * p.ny;
      if (vn * sgn > 0) {
        const imp = vn * 1.3;   // rebote suave
        c.vx -= p.nx * imp; c.vy -= p.ny * imp;
        c.vx *= .9; c.vy *= .9;
        if (Math.abs(vn) > 3) { c.hit = Math.min(1, Math.abs(vn) / 18); R.events.push({ type: 'wall', id: c.id, power: c.hit }); }
      }
      pr.d = sgn * T.wall;
    }
    // avance y vueltas
    let ds = pr.s - c.lastS; if (ds > T.L / 2) ds -= T.L; if (ds < -T.L / 2) ds += T.L;
    c.prog += ds; c.lastS = pr.s; c.s = pr.s; c.d = pr.d;
    const tang = T.pts[pr.i].a;
    c.wrongWay = (Math.abs(wrap(c.h - tang)) > 1.9 && c.speed > 4) ? c.wrongWay + dt : Math.max(0, c.wrongWay - dt * 2);
    if (c.hit > 0) c.hit = Math.max(0, c.hit - dt * 2.5);
  }

  /* choques entre coches: dos círculos por coche (morro y cola) */
  function collide(R, a, b) {
    const ca = [[a.x + Math.cos(a.h) * 1.1, a.y + Math.sin(a.h) * 1.1], [a.x - Math.cos(a.h) * 1.1, a.y - Math.sin(a.h) * 1.1]];
    const cb = [[b.x + Math.cos(b.h) * 1.1, b.y + Math.sin(b.h) * 1.1], [b.x - Math.cos(b.h) * 1.1, b.y - Math.sin(b.h) * 1.1]];
    const r2 = CAR.radius * 2;
    for (const p of ca) for (const q of cb) {
      let dx = q[0] - p[0], dy = q[1] - p[1]; const d = Math.hypot(dx, dy);
      if (d >= r2 || d < 1e-6) continue;
      dx /= d; dy /= d; const push = (r2 - d) / 2;
      a.x -= dx * push; a.y -= dy * push; b.x += dx * push; b.y += dy * push;
      const rel = (b.vx - a.vx) * dx + (b.vy - a.vy) * dy;
      if (rel < 0) {
        const j = -(1 + .35) * rel / 2;
        a.vx -= dx * j; a.vy -= dy * j; b.vx += dx * j; b.vy += dy * j;
        if (-rel > 2.5) { a.hit = b.hit = Math.min(1, -rel / 15); R.events.push({ type: 'car', id: a.id, other: b.id, power: a.hit }); }
      }
    }
  }

  /* piloto automático: sigue la trazada mirando por delante y frena antes de las curvas */
  function botInput(R, c) {
    const T = R.T, v = Math.max(0, c.vF);
    if (c.recover > 0) return { throttle: 0, brake: 1, steer: c.recoverSteer || 0 };
    const look = 6 + v * .42;
    const ahead = T.pts[(c.hint + Math.round(look / T.step)) % T.N];
    // ligera trazada por el interior según la curva que viene
    let kAhead = 0; for (let k = 4; k < 22; k++) kAhead += T.pts[(c.hint + k) % T.N].k;
    const inside = clamp(kAhead * 40, -1, 1) * T.half * .4;
    const tx = ahead.x + ahead.nx * inside, ty = ahead.y + ahead.ny * inside;
    // persecución pura: curvatura necesaria para llegar al punto y giro equivalente
    const alpha = wrap(Math.atan2(ty - c.y, tx - c.x) - c.h), Ld = Math.max(4, Math.hypot(tx - c.x, ty - c.y));
    const kappa = 2 * Math.sin(alpha) / Ld, gripNow = CAR.grip * (c.off ? CAR.offGrip : 1);
    const perSteer = Math.min(CAR.yawMax, gripNow / Math.max(v, 5)) * Math.min(1, Math.max(v, .5) / 2.5);
    let steer = clamp(kappa * Math.max(v, 1) / perSteer, -1, 1);
    // velocidad objetivo según la curvatura de los próximos metros
    const grip = CAR.grip * c.skill, brakeD = CAR.brake * .82;
    let target = CAR.maxSpeed;
    const horizon = Math.min(220, 18 + v * v / (2 * brakeD) + 20);
    for (let dist = 0; dist < horizon; dist += T.step * 2) {
      const p = T.pts[(c.hint + Math.round(dist / T.step)) % T.N], k = Math.abs(p.k) + 1e-4;
      const vmax = Math.sqrt(grip / k) * (.92 + c.skill * .08);
      const allowed = Math.sqrt(vmax * vmax + 2 * brakeD * Math.max(0, dist - 6));
      if (allowed < target) target = allowed;
    }
    if (c.off) target = Math.min(target, 34);
    let throttle = v < target - 1 ? 1 : v < target ? .4 : 0, brake = v > target + 1.5 ? clamp((v - target) / 6, .3, 1) : 0;
    if (c.skill < .9) steer += Math.sin(R.t * 1.7 + c.x * .01) * .05;
    return { throttle, brake, steer };
  }

  /* un paso de simulación con las entradas de cada coche (los automáticos se calculan aquí) */
  function step(R, inputs, dt) {
    dt = dt || DT;
    R.events.length = 0;
    if (R.phase === 'grid') {
      const before = Math.ceil(-R.clock);
      R.clock += dt;
      const after = Math.ceil(-R.clock);
      if (after !== before && after > 0) R.events.push({ type: 'count', n: after });
      if (R.clock >= 0) { R.phase = 'run'; R.t = 0; for (const c of R.cars) c.lapStart = 0; R.events.push({ type: 'go' }); }
      return;
    }
    if (R.phase === 'done') { for (const c of R.cars) drive(R, c, { brake: 1 }, dt); return; }
    R.t += dt;
    R.cars.forEach((c, i) => {
      let inp = c.bot ? botInput(R, c) : (inputs && inputs[i]) || {};
      drive(R, c, inp, dt);
      // si un automático se queda atascado, da marcha atrás un momento
      if (c.bot && !c.finished) {
        if (c.recover > 0) c.recover -= dt;
        else if (c.speed < 1.5) { c.stuck += dt; if (c.stuck > 1.2) { c.recover = .9; c.stuck = 0; const p = R.T.pts[c.hint]; c.recoverSteer = -Math.sign(wrap(Math.atan2(p.ty, p.tx) - c.h)) || 1; } }
        else c.stuck = 0;
      }
    });
    for (let i = 0; i < R.cars.length; i++) for (let j = i + 1; j < R.cars.length; j++) collide(R, R.cars[i], R.cars[j]);
    for (const c of R.cars) {
      if (c.finished) continue;
      const done = Math.floor(c.prog / R.T.L);
      if (done > c.lapsDone && c.prog >= 0) {
        const lt = R.t - c.lapStart; c.laps.push(lt); c.lapStart = R.t; c.lapsDone = done;
        if (c.best == null || lt < c.best) c.best = lt;
        if (c.lapsDone >= R.laps) { c.finished = true; c.time = R.t; if (R.firstFinish == null) R.firstFinish = R.t; R.events.push({ type: 'finish', id: c.id, time: c.time }); }
        else R.events.push({ type: 'lap', id: c.id, lap: c.lapsDone + 1, time: lt });
      }
    }
    const humans = R.cars.filter(c => !c.bot);
    if (R.cars.every(c => c.finished) || (humans.length && humans.every(c => c.finished) && R.t - R.firstFinish > 4) || (R.firstFinish != null && R.t - R.firstFinish > 25)) { R.phase = 'done'; R.done = true; R.events.push({ type: 'done' }); }
  }

  /* clasificación: primero quien terminó (por tiempo) y después por distancia recorrida */
  function standings(R) {
    return R.cars.slice().sort((a, b) => (a.finished && b.finished) ? a.time - b.time : a.finished ? -1 : b.finished ? 1 : b.prog - a.prog);
  }
  const lapOf = (R, c) => Math.min(R.laps, Math.max(1, c.lapsDone + 1));
  function fmtTime(t) { if (t == null || !isFinite(t)) return '—'; const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); }

  return { DT, CAR, POINTS, buildTrack, project, pointAt, createRace, step, botInput, standings, lapOf, fmtTime };
})();
