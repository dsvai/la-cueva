// Motor del simulador de carreras: circuito, física, muros, vueltas y piloto automático.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const src = fs.readFileSync(new URL('../src/89_race.js', import.meta.url), 'utf8');
const ctx = { Math, console };
vm.createContext(ctx);
vm.runInContext(src + '\nthis.RaceEngine = RaceEngine;', ctx);
const E = ctx.RaceEngine;

// 1) circuito cerrado, sin cruces y con curvas transitables
const T = E.buildTrack();
assert.ok(T.L > 1200 && T.L < 2000, 'longitud razonable: ' + T.L);
let minR = Infinity; for (const p of T.pts) minR = Math.min(minR, 1 / Math.abs(p.k || 1e-9));
assert.ok(minR > 15, 'radio mínimo ' + minR);
let closest = Infinity;
for (let i = 0; i < T.N; i += 2) for (let j = i + 1; j < T.N; j += 2) {
  if (Math.min(j - i, T.N - (j - i)) * T.step < 60) continue;
  closest = Math.min(closest, Math.hypot(T.pts[i].x - T.pts[j].x, T.pts[i].y - T.pts[j].y));
}
assert.ok(closest > 2 * T.wall, 'tramos separados por más que los muros: ' + closest);
{ const a = E.pointAt(T, 123, 2.5), pr = E.project(T, a.x, a.y, -1); assert.ok(Math.abs(pr.s - 123) < .6 && Math.abs(pr.d - 2.5) < .3, 'ida y vuelta pointAt/project'); }

// 2) parrilla: nadie se mueve durante la cuenta atrás
{
  const R = E.createRace({ laps: 1, track: T, players: [{ id: 'a' }, { id: 'b' }] });
  const x0 = R.cars[0].x;
  for (let i = 0; i < 120 * 2; i++) E.step(R, [{ throttle: 1 }, { throttle: 1 }]);
  assert.equal(R.phase, 'grid'); assert.equal(R.cars[0].x, x0);
  for (let i = 0; i < 120 * 2; i++) E.step(R, [{ throttle: 1 }, { throttle: 1 }]);
  assert.equal(R.phase, 'run'); assert.ok(R.cars[0].speed > 5, 'acelera tras la salida');
}

// 3) los muros contienen al coche y la marcha atrás no cuenta vueltas
{
  const R = E.createRace({ laps: 2, countdown: 0, track: T, players: [{ id: 'a' }] });
  let maxD = 0;
  for (let i = 0; i < 120 * 8; i++) { E.step(R, [{ throttle: 1, steer: -1 }]); maxD = Math.max(maxD, Math.abs(R.cars[0].d)); }
  assert.ok(maxD <= T.wall + .01, 'no atraviesa el muro: ' + maxD);
  const R2 = E.createRace({ laps: 2, countdown: 0, track: T, players: [{ id: 'a' }] });
  for (let i = 0; i < 120 * 6; i++) E.step(R2, [{ brake: 1 }]);
  assert.ok(R2.cars[0].prog < -14, 'retrocede'); assert.equal(R2.cars[0].lapsDone, 0);
}

// 4) carreras completas entre pilotos automáticos
for (const skill of [.8, .98]) {
  const R = E.createRace({ laps: 2, track: T, players: [{ id: 'a', bot: true, skill }, { id: 'b', bot: true, skill: .9 }] });
  let off = 0, steps = 0;
  while (!R.done && steps < 120 * 300) { E.step(R); steps++; if (R.cars[0].off) off++; }
  assert.ok(R.done, 'termina la carrera');
  for (const c of R.cars) { assert.ok(c.finished); assert.equal(c.laps.length, 2); assert.ok(c.best > 25 && c.best < 60, 'vuelta ' + c.best); }
  assert.ok(off / steps < .05, 'el automático no se sale: ' + off / steps);
  const st = E.standings(R); assert.ok(st[0].time <= st[1].time);
}
// el nivel difícil es más rápido que el fácil
{
  const lap = skill => { const R = E.createRace({ laps: 1, countdown: 0, track: T, players: [{ id: 'a', bot: true, skill }] }); while (!R.done) E.step(R); return R.cars[0].time; };
  assert.ok(lap(.98) < lap(.8) - 1, 'el difícil es más rápido');
}
assert.equal(E.fmtTime(83.456), '1:23.46');

console.log('race_test: todo correcto');
