// Lógica pura del juego (sin DOM ni three.js): datos -> nivel -> física.
export const LANES = 7, LANE_W = 2.4, ROW = 5, STEP = 0.4, DT = 1 / 120;
export const HEIGHTS = [0, 0.7, 1.3, 2.7, 4.2];
// Objetos de las cajas sorpresa y cuántos segundos duran (0 = efecto inmediato).
export const POWERS = { sudo: 5, pull: 7, push: 0, review: 5, auto: 6, double: 8, shield: 0 };
const ROLL = 1.1, PUSH_ROWS = 12;
const JUMP = 13, GRAVITY = 46, HALF = 0.45, SAFE_ROWS = 10, MIN_LAP = 300;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const laneX = d => (d - 3) * LANE_W;
export const laneAt = x => clamp(Math.floor(x / LANE_W + LANES / 2), 0, LANES - 1);
export const speedAt = z => Math.min(22 + (z / ROW) * 0.04, 50);
export const validUser = u => /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(u || '');

export function rng(seed) {
  let a = 2166136261;
  for (const c of seed) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Días -> semanas (domingo a sábado) desde la primera contribución. Los parones largos se acortan,
// salvo en perfiles con poca actividad: ahí se dejan semanas vacías hasta que la vuelta dure unas MIN_LAP filas.
export function buildWeeks(contributions, today = new Date().toISOString().slice(0, 10)) {
  let days = contributions.filter(d => d.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1));
  const first = days.findIndex(d => d.count > 0);
  days = first < 0 ? days.slice(-364) : days.slice(first);

  // Altura por percentil dentro de cada año: reparte las torres igual para quien hace 3 o 300 commits al día.
  const counts = {};
  for (const d of days) if (d.count) (counts[d.date.slice(0, 4)] ??= []).push(d.count);
  const cuts = {};
  for (const y in counts) {
    const s = counts[y].sort((a, b) => a - b);
    cuts[y] = [0.35, 0.62, 0.84].map(p => s[Math.floor(p * (s.length - 1))]);
  }

  const weeks = [];
  let key = null, empty = 0;
  for (const { date, count } of days) {
    const k = Math.floor((Date.parse(date) / 864e5 + 4) / 7);
    if (k !== key) { weeks.push({ date, days: Array(LANES).fill(null) }); key = k; }
    const level = count ? 1 + cuts[date.slice(0, 4)].filter(c => count > c).length : 0;
    weeks.at(-1).days[new Date(date).getUTCDay()] = { date, count, level };
  }
  if (first < 0) return weeks;
  const active = new Set(weeks.filter(w => (empty = w.days.some(d => d?.count) ? 0 : empty + 1) <= 3));
  if (active.size >= MIN_LAP) return [...active];
  // ponytail: con menos de seis años de historia no hay semanas para llegar a MIN_LAP; la vuelta es entonces la historia entera.
  const year = w => w.date.slice(0, 4), min = Math.ceil(MIN_LAP / new Set(weeks.map(year)).size), n = {};
  for (const w of active) n[year(w)] = (n[year(w)] ?? 0) + 1;
  return weeks.filter(w => active.has(w) || (n[year(w)] ?? 0) < min && (n[year(w)] = (n[year(w)] ?? 0) + 1));
}

// Carrera completa para la tarjeta: un bloque por año con sus 12 meses, y el tamaño de celda que mejor llena 1080x108.
export function career(contributions, date, lap = 1, today = new Date().toISOString().slice(0, 10)) {
  const sums = new Map();
  for (const d of contributions) if (d.count && d.date <= today) { const m = d.date.slice(0, 7); sums.set(m, (sums.get(m) ?? 0) + d.count); }
  const totals = [...sums.values()].sort((a, b) => a - b), cuts = [0.35, 0.62, 0.84].map(p => totals[Math.floor(p * (totals.length - 1))]);
  const dead = date.slice(0, 7), from = Math.min(+date.slice(0, 4), ...[...sums.keys()].map(m => +m.slice(0, 4))), to = Math.max(+today.slice(0, 4), +date.slice(0, 4)), years = [];
  for (let y = from; y <= to; y++) years.push({ year: String(y), months: Array.from({ length: 12 }, (_, i) => {
    const m = `${y}-${String(i + 1).padStart(2, '0')}`, n = sums.get(m) ?? 0;
    return { level: n ? 1 + cuts.filter(c => n > c).length : 0, dead: m === dead, ahead: lap < 2 && m > dead, off: m > today.slice(0, 7) && m !== dead };
  }) });
  let best = { z: 0 };
  for (const cols of [12, 6, 4, 3]) { const z = Math.floor(Math.min(40, (1080 / years.length - 9) / cols, 108 / (12 / cols))); if (z > best.z) best = { z, cols }; }
  return { years, passed: lap > 1 ? years.length : +date.slice(0, 4) - from, ...best, step: Math.floor(Math.min(1080 / years.length, best.z * best.cols + 28)) };
}

// Filas infinitas y deterministas: mismo usuario, mismo circuito. Al llegar a hoy, vuelve a empezar más rápido.
export function createLevel(user, weeks) {
  const rnd = rng(user.toLowerCase()), rows = [];
  let lane = 3, prev = 3, hold = SAFE_ROWS, transit = 0;

  function gen() {
    const r = rows.length, week = weeks[r % weeks.length];
    if (hold-- <= 0) {
      hold = Math.floor(Math.max(3, 8 - r / 120) + rnd() * 4);
      const cost = d => {
        let sum = 0;
        for (let i = 0; i < hold; i++) sum += weeks[(r + i) % weeks.length].days[d]?.level ?? 0;
        return sum / hold + rnd() * 2.5;
      };
      prev = lane;
      lane = [lane - 1, lane + 1].filter(d => d >= 0 && d < LANES)
        .map(d => [cost(d), d]).sort((a, b) => a[0] - b[0])[0][1];
      transit = 2; // dos filas con ambos carriles abiertos para poder cambiar
    }
    const changing = transit-- > 0;
    const bugs = Math.min(0.5, 0.16 + r * 0.0004);
    const cells = week.days.map((day, d) => {
      const level = day?.level ?? 0, open = r < SAFE_ROWS || d === lane || (changing && d === prev);
      const cell = { day, level, h: 0, bug: false, item: null };
      if (!open && level) { cell.h = HEIGHTS[level]; if (level === 2 && rnd() < 0.2) cell.item = 'star'; }
      else if (!open) cell.bug = rnd() < bugs;
      if (d === lane && r >= 6) cell.item = r % 80 === 60 ? 'shield' : r % 14 < 7 ? 'star' : null;
      return cell;
    });
    // Fila de cajas, como en los karts: el camino y sus dos vecinos.
    if (r % 40 === 24) for (const d of [lane - 1, lane, lane + 1]) if (cells[d]) Object.assign(cells[d], { h: 0, bug: false, item: 'box' });
    rows.push({ week, path: lane, cells, lap: Math.floor(r / weeks.length) });
  }
  return { user, weeks, row(r) { while (rows.length <= r) gen(); return rows[r]; } };
}

export const newState = () => ({
  z: 0, x: 0, y: 0, vx: 0, vy: 0, grounded: true, coyote: 0, buffer: 0,
  shields: 1, inv: 0, streak: 0, stars: 0, score: 0, dead: null, events: [],
  check: 0, item: null, roll: 0, fx: {}, rand: Math.random,
});
/** Estado para seguir desde un checkpoint: en el camino, protegido un momento y con los puntos a cero. */
export const resumeAt = (level, r) => Object.assign(newState(), { z: r * ROW + 0.01, x: laneX(level.row(r).path), check: r, inv: 1.5 });
export const mult = s => Math.min(5, 1 + Math.floor(s.streak / 12)) * (s.fx.double ? 2 : 1);

// Un paso fijo de DT segundos. input: { dir: -1..1, tx: x objetivo | null, jump: bool, use: bool }
export function step(s, input, level) {
  if (s.dead) return;
  const speed = speedAt(s.z) * (s.fx.review ? 0.55 : 1) * (s.fx.sudo ? 1.25 : 1);
  const lat = 13 + speedAt(s.z) * 0.14, r0 = Math.floor(s.z / ROW), row = level.row(r0);

  const smash = c => { c.h = 0; c.bug = false; s.score += 20 * mult(s); s.events.push({ type: 'smash' }); };
  // Con sudo, todo lo que toca la nave se rompe.
  const plow = cells => { for (const o of [-HALF, 0, HALF]) { const c = cells[laneAt(s.x + o)]; if (s.fx.sudo && c.h > s.y + STEP) smash(c); } };
  const take = c => {
    const type = c.item; c.item = null;
    if (type === 'shield') s.shields = Math.min(3, s.shields + 1);
    else if (type === 'star') { s.stars++; s.streak++; s.score += 25 * mult(s); }
    else if (s.item) s.score += 100 * mult(s); // ya llevas un objeto: puntos
    else { const all = Object.keys(POWERS); s.item = all[Math.floor(s.rand() * all.length)]; s.roll = ROLL; }
    s.events.push({ type });
  };
  const hit = (kind, cell) => {
    if (s.fx.sudo) return smash(cell);
    if (s.inv > 0) return;
    s.streak = 0;
    if (s.shields > 0) { s.shields--; s.inv = 1.4; s.vy = 9; s.events.push({ type: 'revert' }); }
    else { s.dead = { kind, day: cell.day, week: row.week }; s.events.push({ type: 'dead' }); }
  };

  for (const k in s.fx) if ((s.fx[k] -= DT) <= 0) delete s.fx[k];
  if (s.roll > 0 && (s.roll -= DT) <= 0) s.events.push({ type: 'ready' });
  if (input.use && s.item && s.roll <= 0) {
    const power = s.item; s.item = null;
    if (POWERS[power]) s.fx[power] = POWERS[power];
    if (power === 'shield') s.shields = Math.min(3, s.shields + 1);
    if (power === 'auto') s.inv = Math.max(s.inv, 1); // intocable mientras vuelve al camino
    if (power === 'push') for (let i = 0; i <= PUSH_ROWS; i++) for (const c of level.row(r0 + i).cells) if (c.h || c.bug) { c.h = 0; c.bug = false; s.score += 5 * mult(s); }
    s.events.push({ type: 'use', power });
  }
  if (s.fx.auto) input = { ...input, dir: 0, tx: laneX(row.path) };

  // Dirección: táctil (tx), teclado (dir) o un imán suave al centro del carril.
  const want = input.tx != null ? clamp((input.tx - s.x) * 14, -lat, lat)
    : input.dir ? input.dir * lat : (laneX(laneAt(s.x)) - s.x) * 6;
  s.vx += (want - s.vx) * Math.min(1, DT * 18);
  const edge = laneX(6) + LANE_W / 2 - HALF;
  s.x = clamp(s.x + s.vx * DT, -edge, edge);

  plow(row.cells);

  // Las paredes laterales empujan, no matan: solo mata el choque frontal.
  const c0 = laneAt(s.x), wall = d => s.inv <= 0 && d !== c0 && row.cells[d].h > s.y + STEP;
  const l = laneAt(s.x - HALF), rt = laneAt(s.x + HALF);
  if (wall(l)) { s.x = laneX(l) + LANE_W / 2 + HALF; s.vx = Math.max(0, s.vx); }
  if (wall(rt)) { s.x = laneX(rt) - LANE_W / 2 - HALF; s.vx = Math.min(0, s.vx); }

  s.z += speed * DT;
  const r = Math.floor(s.z / ROW), lane = laneAt(s.x), cell = level.row(r).cells[lane];
  const f = s.z / ROW - r, dx = Math.abs(s.x - laneX(lane));
  if (r > r0) {
    plow(level.row(r).cells);
    if (s.fx.pull) for (const c of level.row(r).cells) if (c.item === 'star') take(c);
    // Cada año es un checkpoint. Va antes del choque: si caes en su primera fila, ya cuenta.
    const year = i => level.row(i).week.date.slice(0, 4);
    if (year(r) !== year(r0) || r % level.weeks.length === 0) {
      const bonus = 10 * (r - s.check); // un año casi vacío da menos
      s.check = r;
      if (r % level.weeks.length) { s.score += bonus; s.events.push({ type: 'year', year: year(r0), bonus }); }
    }
    if (cell.h > s.y + STEP) hit('tower', cell);
    if (s.dead) return;
    s.score += 10 * mult(s);
    s.events.push({ type: 'row', r });
  }

  // Salto y suelo: los tejados se pueden pisar.
  if (input.jump) s.buffer = 0.12;
  s.buffer -= DT; s.coyote -= DT;
  if (s.buffer > 0 && s.coyote > 0) { s.vy = JUMP; s.buffer = s.coyote = 0; s.events.push({ type: 'jump' }); }
  const ground = s.inv > 0 ? 0 : cell.h;
  s.vy -= GRAVITY * DT;
  s.y += s.vy * DT;
  s.grounded = s.y <= ground;
  if (s.grounded) { s.y = ground; s.vy = 0; s.coyote = 0.08; }

  if (cell.bug && f > 0.3 && f < 0.7 && dx < 0.95 && s.y < 0.95) {
    if (s.vy < 0 && s.y > 0.2) { // pisotón
      cell.bug = false; s.vy = 11; s.score += 50 * mult(s); s.events.push({ type: 'squash' });
    } else hit('bug', cell);
  }
  if (cell.item && f > 0.3 && f < 0.75 && dx < 1.1 && Math.abs(s.y - cell.h) < 1.4) {
    take(cell);
  }
  // El escudo no se agota dentro de una torre.
  if (s.inv > 0) { s.inv -= DT; if (s.inv <= 0 && cell.h > s.y + STEP) s.inv = DT; }
}
