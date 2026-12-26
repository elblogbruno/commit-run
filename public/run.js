// Grabar y repetir partidas: el navegador guarda qué se pulsó en cada paso y el servidor vuelve a jugarlo.
import { ROW, rng, createLevel, newState, step } from './level.js';

export const RULES = 3; // súbelo si cambian la física o la generación del nivel: las partidas viejas ya no se podrían repetir
export const MAX_STEPS = 120 * 60 * 20, MAX_LOG = 120000;
const iso = t => new Date(t).toISOString().slice(0, 10), DAY = 864e5;

// Historial compacto: fecha inicial y contribuciones día a día, hasta `day` incluido.
export function compact(contributions, day) {
  const days = contributions.filter(d => d.date <= day).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!days.length) return null;
  const first = days.findIndex(d => d.count > 0), used = first < 0 ? days.slice(-364) : days.slice(first), t0 = Date.parse(used[0].date);
  const counts = Array(Math.round((Date.parse(used.at(-1).date) - t0) / DAY) + 1).fill(0);
  for (const d of used) counts[Math.round((Date.parse(d.date) - t0) / DAY)] = d.count;
  return { day, start: used[0].date, counts };
}
export const expand = ({ start, counts }) => { const t0 = Date.parse(start); return counts.map((count, i) => ({ date: iso(t0 + i * DAY), count })); };

export const begin = (user, weeks, seed) => ({ level: createLevel(user, weeks), s: Object.assign(newState(), { rand: rng('cajas' + seed) }) });

// Cada paso se resume en un entero: dirección o destino táctil (en veinteavos), salto y objeto.
const IDLE = 4;
export const encode = i => (i.tx == null ? Math.sign(i.dir) + 1 : 203 + Math.round(Math.max(-8, Math.min(8, i.tx)) * 20)) * 4 + (i.jump ? 1 : 0) + (i.use ? 2 : 0);
export const decode = c => { const k = c >> 2; return { dir: k > 2 ? 0 : k - 1, tx: k > 2 ? (k - 203) / 20 : null, jump: !!(c & 1), use: !!(c & 2) }; };
export const newLog = () => ({ n: 0, last: 0, code: IDLE, log: [] }); // log: [pasos desde el cambio anterior, entero, ...]
export function record(rec, code) {
  if (code !== rec.code) { rec.log.push(rec.n - rec.last, code); rec.last = rec.n; rec.code = code; }
  rec.n++;
}

export const validRun = r => !!r && Number.isInteger(r.n) && r.n > 0 && r.n <= MAX_STEPS && Number.isInteger(r.seed) && r.seed >= 0 && r.seed < 2 ** 32
  && Array.isArray(r.log) && r.log.length % 2 === 0 && r.log.length <= MAX_LOG && r.log.every((v, i) => Number.isInteger(v) && v >= 0 && v <= (i % 2 ? 1455 : MAX_STEPS));

/** Vuelve a jugar la partida. Devuelve el resultado, o null si no acaba justo donde dice. */
export function replay(user, weeks, run) {
  const { level, s } = begin(user, weeks, run.seed); let i = 0, code = IDLE, next = run.log[0] ?? Infinity;
  for (let n = 0; n < run.n; n++) {
    while (n === next) { code = run.log[i + 1]; i += 2; next = n + (run.log[i] ?? Infinity); }
    step(s, decode(code), level); s.events.length = 0;
    if (s.dead) return n === run.n - 1 ? result(level, s) : null;
  }
  return null;
}
export function result(level, s) {
  const row = Math.floor(s.z / ROW);
  return { score: s.score, row, lap: level.row(row).lap + 1, date: s.dead.day?.date ?? s.dead.week.date };
}
