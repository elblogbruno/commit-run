// node run.test.mjs — una partida grabada y repetida da exactamente lo mismo, y las manipuladas se rechazan.
import assert from 'node:assert';
import { buildWeeks, step, laneX, rng, ROW } from './public/level.js';
import { begin, compact, expand, encode, decode, newLog, record, replay, result, validRun } from './public/run.js';

const raw = Array.from({ length: 2600 }, (_, i) => ({ date: new Date(Date.UTC(2018, 11, 1) + i * 864e5).toISOString().slice(0, 10), count: Math.max(0, (i * 7919) % 23 - 9) }));
const h = compact([...raw].reverse(), '2025-06-10'), days = expand(JSON.parse(JSON.stringify(h))), weeks = buildWeeks(days, h.day);
assert.deepEqual(weeks, buildWeeks(raw, h.day));
assert.equal(compact(raw.map(d => ({ ...d, count: 0 })), h.day).counts.length, 364); assert.equal(compact([], h.day), null);
for (const i of [{ dir: -1, tx: null, jump: true, use: false }, { dir: 1, tx: null, jump: false, use: true }, { dir: 0, tx: -7.2, jump: true, use: true }, { dir: 0, tx: 0, jump: false, use: false }]) assert.deepEqual(decode(encode(i)), i);

let longest = 0, powers = 0;
for (let seed = 0; seed < 60; seed++) {
  const { level, s } = begin('Ada', weeks, seed), rec = newLog(), r = rng('manos' + seed); let mode = 0, dir = 0;
  while (!s.dead && rec.n < 60000) { // jugador imperfecto: a ratos táctil, a ratos teclado
    if (r() < 0.004) { mode = r(); dir = Math.floor(r() * 3) - 1; }
    const goal = laneX(level.row(Math.floor(s.z / ROW)).path);
    const input = { dir: mode < 0.12 ? dir : goal > s.x + 0.2 ? 1 : goal < s.x - 0.2 ? -1 : 0, tx: mode > 0.5 ? goal + r() * 0.3 : null, jump: r() < 0.003, use: r() < 0.01 };
    if (rec.n > 9000) Object.assign(input, { dir: 0, tx: null, jump: false }); // se cansa
    const code = encode(input); record(rec, code); step(s, decode(code), level);
    for (const e of s.events.splice(0)) if (e.type === 'use') powers++;
  }
  const run = JSON.parse(JSON.stringify({ seed, n: rec.n, log: rec.log }));
  assert(s.dead && validRun(run)); longest = Math.max(longest, rec.n);
  const want = result(level, s); assert.deepEqual(replay('ada', weeks, run), want);
  assert.equal(replay('ada', weeks, { ...run, n: run.n - 1 }), null);
  assert.equal(replay('ada', weeks, { ...run, n: run.n + 50 }), null);
  const other = replay('ada', weeks, { ...run, log: [] }); assert(!other || other.score <= want.score);
}
assert(powers > 20 && longest > 3000);
for (const bad of [null, {}, { n: 1, seed: 1, log: [1] }, { n: 1e9, seed: 1, log: [] }, { n: 5, seed: -1, log: [] }, { n: 5, seed: 1, log: [0, 99999] }, { n: 5, seed: 1, log: ['a', 1] }]) assert(!validRun(bad));
console.log('ok', powers, 'objetos usados, partida más larga', Math.round(longest / 120) + ' s');
