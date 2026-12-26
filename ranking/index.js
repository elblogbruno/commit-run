import { DurableObject } from 'cloudflare:workers';
import { buildWeeks, validUser } from '../public/level.js';
import { RULES, compact, expand, replay, validRun } from '../public/run.js';

const today = (back = 0) => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
const COLS = 'player_id AS id, player, course, score, date, row, lap';

// ponytail: un solo objeto para todo el juego (unas decenas de partidas verificadas por segundo); repartir por circuito si se queda corto.
// ponytail: repetir la partida impide inventar puntos, pero no que un programa juegue por ti.
export class Ranking extends DurableObject {
  pending = new Map(); recent = new Map();

  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS scores (player_id INTEGER, player TEXT, course TEXT, score INTEGER, date TEXT, row INTEGER, lap INTEGER, at INTEGER, PRIMARY KEY (player_id, course));
      CREATE INDEX IF NOT EXISTS by_course ON scores (course, score DESC);
      CREATE INDEX IF NOT EXISTS by_score ON scores (score DESC);
      CREATE TABLE IF NOT EXISTS history (course TEXT, day TEXT, data TEXT, PRIMARY KEY (course, day));
      CREATE TABLE IF NOT EXISTS links (id TEXT PRIMARY KEY, q TEXT, row INTEGER, player_id INTEGER, player TEXT, at INTEGER) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS by_challenge ON links (q);`);
  }

  /** ¿Se ha pasado de `max` por minuto? Solo en memoria: no se guarda nada de quien llama. */
  limited(key, max) {
    const now = Date.now(), times = (this.recent.get(key) ?? []).filter(t => now - t < 60000);
    if (times.length >= max) return true;
    if (this.recent.size > 5000) this.recent.clear();
    this.recent.set(key, [...times, now]);
    return false;
  }

  saved(course, day) { return this.sql.exec('SELECT data FROM history WHERE course = ? AND day = ?', course, day).toArray()[0]?.data; }

  /** Historial de hoy en JSON compacto: igual para todos durante el día. Devuelve { data } o { error }. */
  async history(user) {
    if (!validUser(user)) return { error: 'user' };
    const course = user.toLowerCase(), day = today(), hit = this.saved(course, day);
    if (hit) return { data: hit };
    if (!this.pending.has(course)) this.pending.set(course, this.download(course, day).finally(() => this.pending.delete(course)));
    return this.pending.get(course);
  }
  async download(course, day) {
    if (this.limited('historial', 120)) return { error: 'busy' };
    try {
      const res = await fetch(`https://github-contributions-api.jogruber.de/v4/${course}`, { signal: AbortSignal.timeout(20000) });
      if (res.status === 404) return { error: 'user' };
      if (!res.ok) throw new Error(`la API respondió ${res.status}`);
      const h = compact((await res.json()).contributions, day);
      if (!h) return { error: 'user' };
      const data = JSON.stringify(h);
      this.sql.exec('INSERT OR IGNORE INTO history VALUES (?, ?, ?)', course, day, data);
      this.sql.exec('DELETE FROM history WHERE day < ?', today(1));
      return { data: this.saved(course, day) };
    } catch (e) {
      console.error(JSON.stringify({ message: 'historial no disponible', course, error: String(e) }));
      return { error: 'busy' };
    }
  }

  /** Repite la partida y, si es buena, la guarda. */
  submit(player, run) {
    const course = String(run?.course).toLowerCase();
    if (!validUser(course) || !validRun(run)) return { error: 'invalid' };
    if (run.v !== RULES || (run.day !== today() && run.day !== today(1))) return { error: 'stale' };
    if (this.limited(player.id, 20)) return { error: 'busy' };
    const data = this.saved(course, run.day);
    if (!data) return { error: 'stale' };
    const r = replay(course, buildWeeks(expand(JSON.parse(data)), run.day), run);
    if (!r) return { error: 'invalid' };
    this.sql.exec(`INSERT INTO scores VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (player_id, course) DO UPDATE SET
      score = excluded.score, date = excluded.date, row = excluded.row, lap = excluded.lap, at = excluded.at WHERE excluded.score > scores.score`,
      player.id, player.login, course, r.score, r.date, r.row, r.lap, Date.now());
    this.sql.exec('UPDATE scores SET player = ? WHERE player_id = ? AND player <> ?', player.login, player.id, player.login);
    const { mine, above } = this.board(course, player.id);
    return { ...r, best: mine.score, rank: mine.rank, above };
  }

  /** Los diez mejores (de un circuito o de todos), tu puesto y a quién tienes justo delante. */
  board(course, id) {
    if (!course) return { top: this.sql.exec(`SELECT ${COLS} FROM scores ORDER BY score DESC, at LIMIT 10`).toArray(), mine: null, above: null };
    const c = course.toLowerCase(), top = this.sql.exec(`SELECT ${COLS} FROM scores WHERE course = ? ORDER BY score DESC, at LIMIT 10`, c).toArray();
    const mine = id ? this.sql.exec(`SELECT ${COLS} FROM scores WHERE course = ? AND player_id = ?`, c, id).toArray()[0] ?? null : null;
    if (!mine) return { top, mine, above: null };
    mine.rank = 1 + this.sql.exec('SELECT COUNT(*) AS n FROM scores WHERE course = ? AND score > ?', c, mine.score).one().n;
    return { top, mine, above: this.sql.exec(`SELECT ${COLS} FROM scores WHERE course = ? AND score > ? ORDER BY score LIMIT 1`, c, mine.score).toArray()[0] ?? null };
  }

  /** Código corto de un reto; el mismo reto conserva su código. */
  // ponytail: los enlaces no caducan (unos 150 bytes cada uno); borrar los antiguos si algún día ocupan demasiado.
  shorten(q, row, player, from) {
    const id = player?.id ?? 0, known = this.sql.exec('SELECT id FROM links WHERE q = ? AND row = ? AND player_id = ?', q, row, id).toArray()[0];
    if (known) return known;
    if (this.limited('de ' + from, 12) || this.limited('enlaces', 60)) return { error: 'busy' };
    const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    for (;;) {
      const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), n => ABC[n % ABC.length]).join('');
      if (this.sql.exec('INSERT OR IGNORE INTO links VALUES (?, ?, ?, ?, ?, ?) RETURNING id', code, q, row, id, player?.login ?? '', Date.now()).toArray().length) return { id: code };
    }
  }
  link(id) { return this.sql.exec('SELECT q, row, player FROM links WHERE id = ?', id).toArray()[0] ?? null; }

  /** Borra las puntuaciones y quita el nombre de los retos ya compartidos, que siguen funcionando. */
  forget(id) {
    this.sql.exec('DELETE FROM scores WHERE player_id = ?', id);
    this.sql.exec("UPDATE links SET player_id = 0, player = '' WHERE player_id = ?", id);
  }
}

export default { fetch: () => new Response('No encontrado', { status: 404 }) };
