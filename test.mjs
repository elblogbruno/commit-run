// node test.mjs — comprueba que cualquier perfil genera un circuito que se puede pasar.
import assert from 'node:assert';
import { compact, expand } from './public/run.js';
import { career, resumeAt, buildWeeks, createLevel, newState, step, laneX, ROW, DT, POWERS, laneAt, validUser } from './public/level.js';

const profile = (n, count) => Array.from({ length: n }, (_, i) =>
  ({ date: new Date(Date.UTC(2015, 0, 1) + i * 864e5).toISOString().slice(0, 10), count: count(i) }));
const profiles = {
  vacio: profile(400, () => 0), unSoloDia: profile(1, () => 3), diario: profile(3000, i => 1 + (i * 7919) % 40),
  finde: profile(1500, i => (i % 7 > 4 ? 5 : 0)), aleatorio: profile(3000, i => Math.max(0, (i * 104729) % 13 - 6)),
};
for (const [name, data] of Object.entries(profiles)) {
  const weeks = buildWeeks(data, '2030-01-01');
  assert(weeks.length > 0, name);
  for (let seed = 0; seed < 20; seed++) {
    const level = createLevel(name + seed, weeks), s = newState();
    s.shields = 0;
    while (s.z < 1500 * ROW && !s.dead) step(s, { tx: laneX(level.row(Math.floor(s.z / ROW)).path) }, level);
    assert(!s.dead, `${name}${seed}: muere en la fila ${Math.floor(s.z / ROW)}`);
    assert(s.stars > 300 && s.shields > 0 && s.item);
    // Usando cada objeto en cuanto sale también se llega siempre.
    const l2 = createLevel(name + seed, weeks), p = newState(), seen = new Set(); let i = seed;
    p.shields = 0; p.rand = () => (i++ % 7) / 7;
    while (p.z < 1500 * ROW && !p.dead) {
      step(p, { tx: laneX(l2.row(Math.floor(p.z / ROW)).path), use: true }, l2);
      for (const e of p.events.splice(0)) if (e.type === 'use') { seen.add(e.power); p.shields = 0; }
    }
    assert(!p.dead, `${name}${seed}: muere con objetos en la fila ${Math.floor(p.z / ROW)}`);
    assert.equal(seen.size, 7);
  }
  // Sin moverse se acaba perdiendo, y el circuito es determinista.
  const run = () => { const l = createLevel('x', weeks), s = newState(); while (!s.dead && s.z < 1e4) step(s, {}, l); return s; };
  assert(run().dead, name + ': quedarse quieto no debe bastar');
  assert.equal(run().score, run().score);
}
// Desde cualquier checkpoint se puede seguir.
{
  const level = createLevel('check', buildWeeks(profiles.diario, '2030-01-01')), s = newState(), checks = [], pilot = q => step(q, { tx: laneX(level.row(Math.floor(q.z / ROW)).path) }, level);
  while (s.z < 900 * ROW) { pilot(s); for (const e of s.events.splice(0)) if (e.type === 'year') checks.push(s.check); }
  assert(checks.length >= 10);
  for (const r of checks) { const q = resumeAt(level, r); q.shields = 0; for (let i = 0; i < 600; i++) pilot(q); assert(!q.dead && q.z > (r + 15) * ROW, 'checkpoint ' + r); }
}
// Caigas donde caigas, el checkpoint es el del año en que caíste (también en la primera fila de una vuelta).
for (const dates of [['2018-01-30', '2018-02-06', '2018-03-06', '2022-05-10', '2025-09-02'], ['2026-02-03', '2026-04-07']]) {
  const weeks = buildWeeks(expand(compact(dates.map(date => ({ date, count: 1 })), '2026-12-25')), '2026-12-25');
  let atStart = 0;
  for (let seed = 0; seed < 250; seed++) {
    const level = createLevel('poco' + seed, weeks), s = newState(), stop = 15 + seed; s.shields = 0;
    while (!s.dead) { const r = Math.floor(s.z / ROW); step(s, r < stop ? { tx: laneX(level.row(r).path) } : { tx: laneX(2) }, level); }
    const r = Math.floor(s.z / ROW), at = i => level.row(i).week.date.slice(0, 4) + '/' + level.row(i).lap;
    if (s.check === r) atStart++;
    assert.equal(at(s.check), at(r));
  }
  assert(atStart > 0, 'la prueba debe incluir choques en la primera fila');
}
// Tarjeta: todos los años, con uno o con veinte.
{
  const c = career(profiles.diario, '2018-03-05', 1, '2023-03-20'), all = c.years.flatMap(y => y.months);
  assert.equal(c.years.length, 9); assert.equal(c.passed, 3); assert.equal(all.filter(m => m.dead).length, 1);
  assert(all.findIndex(m => m.ahead) === all.findIndex(m => m.dead) + 1 && all.some(m => m.off));
  for (const y of [2023, 2020, 2015, 2008, 2004]) { const k = career([{ date: `${y}-01-02`, count: 1 }], `${y}-05-01`, 1, '2023-03-20'); assert(k.z >= 13 && k.step * k.years.length <= 1080 && k.z * 12 / k.cols <= 108, String(y)); }
  assert.equal(career([], '2020-01-01', 1, '2020-02-02').years.length, 1);
}
// Cada objeto hace lo suyo partiendo de fuera del camino.
{
  const weeks = buildWeeks(profiles.diario, '2030-01-01');
  const run = (power, secs = 4) => {
    const level = createLevel('poder', weeks), s = newState(), r = 200;
    s.z = r * ROW; s.shields = 0; s.item = power; s.x = laneX(level.row(r).path > 3 ? 0 : 6); s.y = 5;
    for (let t = 0; t < secs && !s.dead; t += DT) step(s, { use: t === 0 }, level);
    return { s, level, r };
  };
  assert(run('double', 0.1).s.dead === null);
  for (const p of ['sudo', 'auto']) assert(!run(p).s.dead, p + ' debe proteger');
  assert(run('review', 1).s.dead || run('review', 1).s.z < run('sudo', 1).s.z);
  { const { s, level } = run('auto'); assert.equal(laneAt(s.x), level.row(Math.floor(s.z / ROW)).path, 'auto vuelve al camino'); }
  const { level, r } = run('push', DT); for (let i = 0; i <= 12; i++) assert(level.row(r + i).cells.every(c => !c.h && !c.bug));
  assert.equal(run('shield', DT).s.shields, 1);
  { const { s } = run('pull', 1); assert(s.stars > 1, 'pull recoge desde otro carril'); }
  assert.equal(Object.keys(POWERS).length, 7);
}
// El futuro no cuenta y los parones largos se acortan.
assert.equal(buildWeeks([{ date: '2020-01-01', count: 1 }, { date: '2020-06-01', count: 9 }], '2020-02-01').length, 1);
const lap = (n, count) => { const w = buildWeeks(profile(n, count), '2040-01-01'), y = {}; for (const { date } of w) y[date.slice(0, 4)] = (y[date.slice(0, 4)] ?? 0) + 1; return { n: w.length, y, sorted: w.every((k, i) => !i || w[i - 1].date < k.date) }; };
// ...pero con poca actividad la vuelta se alarga: todos los años salen y ninguno dura un suspiro.
{ const l = lap(3287, i => (i < 20 || i === 3000 ? 1 : 0)); assert(l.sorted && l.n >= 300 && l.n < 330 && Object.keys(l.y).length === 9 && Math.min(...Object.values(l.y)) >= 30, JSON.stringify(l)); }
assert.equal(lap(140, i => (i === 0 ? 1 : 0)).n, 21);
{ const l = lap(4700, i => (i < 2300 ? 1 : 0)); assert(l.n > 300 && l.n < 340 && !l.y[2025], JSON.stringify(l)); } // los que ya son largos no cambian
assert(validUser('a-b') && !validUser('-a') && !validUser('a--b') && !validUser('<img>') && !validUser(''));
console.log('ok');
