// Tarjeta de cada reto, dibujada a mano como PNG con paleta: cabe en los 10 ms de CPU del plan gratuito.
import { Buffer } from 'node:buffer';
import { deflateSync, inflateRawSync } from 'node:zlib';
import { decode as decodeJpeg } from 'jpeg-js';
import { decode as decodePng } from 'fast-png';
import { FONTS, ATLAS } from './font.js';
import { career, validUser } from '../public/level.js';
import { LOGO } from '../public/logo.js';

const W = 1200, H = 630;
const STR = {
  es: { months: 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre', date: (m, y) => `${m} de ${y}`, sep: '.', who: 'Alguien', survived: (by, u) => `${by} sobrevivió al GitHub de ${u}`, until: d => `hasta ${d}`, lap: n => ` (vuelta ${n})`, cont: n => ` (${n} ${n === 1 ? 'continuación' : 'continuaciones'})`, done: n => `GitHub completado, vuelta ${n}`, years: (a, b) => `${a} de ${b} ${b === 1 ? 'año superado' : 'años superados'}`, points: 'puntos', here: 'cayó aquí', more: '¿Llegas más lejos?' },
  en: { months: 'January February March April May June July August September October November December', date: (m, y) => `${m} ${y}`, sep: ',', who: 'Someone', survived: (by, u) => `${by} survived ${u}’s GitHub`, until: d => `until ${d}`, lap: n => ` (lap ${n})`, cont: n => ` (${n} ${n === 1 ? 'continue' : 'continues'})`, done: n => `GitHub completed, lap ${n}`, years: (a, b) => `${a} of ${b} ${b === 1 ? 'year' : 'years'} cleared`, points: 'points', here: 'fell here', more: 'Can you get further?' },
  fr: { months: 'janvier février mars avril mai juin juillet août septembre octobre novembre décembre', date: (m, y) => `${m} ${y}`, sep: ' ', who: 'Quelqu’un', survived: (by, u) => `${by} a survécu au GitHub de ${u}`, until: d => `jusqu’en ${d}`, lap: n => ` (tour ${n})`, cont: n => ` (${n} ${n === 1 ? 'reprise' : 'reprises'})`, done: n => `GitHub terminé, tour ${n}`, years: (a, b) => `${a} ${a === 1 ? 'année franchie' : 'années franchies'} sur ${b}`, points: 'points', here: 'chute ici', more: 'Tu iras plus loin ?' },
};

/** Lee y valida el reto de la URL. Todo lo que llega de fuera pasa por aquí. */
export function parse(q) {
  const u = q.get('u'), d = q.get('d'), s = Number(q.get('s'));
  if (!validUser(u) || !Number.isInteger(s) || s < 1 || s >= 1e9) return null;
  if (!/^20\d\d-\d\d-\d\d$/.test(d) || new Date(d + 'T00:00Z').toJSON()?.slice(0, 10) !== d) return null;
  const lang = Object.hasOwn(STR, q.get('l') ?? '') ? q.get('l') : 'es', by = validUser(q.get('by')) ? q.get('by') : '', n = k => { const v = Number(q.get(k)); return Number.isInteger(v) && v > 0 && v < 1000 ? v : 0; };
  return { u, s, d, by, lang, lap: n('v') || 1, cont: n('c'), k: /^[\w-]{43}$/.test(q.get('k') ?? '') ? q.get('k') : '' };
}
export const query = c => new URLSearchParams({ u: c.u, s: c.s, d: c.d, ...(c.by && { by: c.by }), ...(c.k && { k: c.k }), ...(c.lap > 1 && { v: c.lap }), ...(c.cont && { c: c.cont }), ...(c.lang !== 'es' && { l: c.lang }) }).toString();
export function texts(c) {
  // Sin Intl a propósito: cargarlo cuesta más CPU que dibujar la tarjeta.
  const t = STR[c.lang], month = t.date(t.months.split(' ')[c.d.slice(5, 7) - 1], c.d.slice(0, 4));
  return { t, score: String(c.s).replace(/\B(?=(\d{3})+$)/g, t.sep), until: t.until(month) + (c.lap > 1 ? t.lap(c.lap) : '') + (c.cont ? t.cont(c.cont) : ''), headline: (by = c.by, u = c.u) => t.survived(by || t.who, u) };
}

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const INK = hex('#1f2328'), SOFT = hex('#59636e'), RED = hex('#cf222e'), MERGED = hex('#8250df');
const CELLS = ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'].map(hex);
const mix = (c, a) => c.map(v => Math.round(255 + (v - 255) * a));

let atlas; // constante tras descomprimirse una vez
const loadAtlas = () => (atlas ??= inflateRawSync(Uint8Array.from(atob(ATLAS), c => c.charCodeAt(0))));

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function chunk(type, data) {
  const out = new Uint8Array(data.length + 12), v = new DataView(out.buffer);
  v.setUint32(0, data.length); out.set([...type].map(c => c.charCodeAt(0)), 4); out.set(data, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < data.length + 8; i++) crc = CRC[(crc ^ out[i]) & 255] ^ (crc >>> 8);
  v.setUint32(data.length + 8, ~crc >>> 0);
  return out;
}

/** Bytes del avatar -> { size, px: [[r,g,b]...] } con `max` colores como mucho (agrupa tonos parecidos y usa su media). */
export function readAvatar(bytes, max = 150) {
  const png = bytes[0] === 0x89, img = png ? decodePng(bytes) : decodeJpeg(bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 1, maxMemoryUsageInMB: 32 });
  const { width: w, height: h, data, palette } = img, ch = png ? img.channels : 4, size = Math.min(w, h), px = [];
  if (img.depth && img.depth !== 8) throw new Error('profundidad no admitida');
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * w + x) * ch;
    const c = palette ? palette[data[i]] : ch < 3 ? [data[i], data[i], data[i], ch === 2 ? data[i + 1] : 255] : [data[i], data[i + 1], data[i + 2], ch === 4 ? data[i + 3] : 255];
    px.push(mix(c.slice(0, 3), (c[3] ?? 255) / 255));
  }
  for (let q = 12; ; q += 6) {
    const groups = new Map();
    for (const p of px) { const k = Math.round(p[0] / q) * 1e4 + Math.round(p[1] / q) * 100 + Math.round(p[2] / q), g = groups.get(k); if (g) g.push(p); else groups.set(k, [p]); }
    if (groups.size > max) continue;
    for (const g of groups.values()) { const avg = [0, 0, 0]; for (const p of g) for (let k = 0; k < 3; k++) avg[k] += p[k]; for (const p of g) for (let k = 0; k < 3; k++) p[k] = Math.round(avg[k] / g.length); }
    break;
  }
  return { size, px };
}

export function draw(c, contributions, avatar) {
  const A = loadAtlas(), { t, score, until, headline } = texts(c);
  const palette = [255, 255, 255], ids = new Map([[0xffffff, 0]]), raw = new Uint8Array(H * (W + 1)); // 0 = blanco; un byte de filtro por fila
  const color = ([r, g, b]) => {
    const k = (r << 16) | (g << 8) | b; let i = ids.get(k);
    if (i === undefined) { i = ids.size; if (i > 255) return 0; ids.set(k, i); palette.push(r, g, b); }
    return i;
  };
  const rect = (x, y, w, h, i) => { for (let j = y; j < y + h; j++) raw.fill(i, j * (W + 1) + 1 + x, j * (W + 1) + 1 + x + w); };
  const cell = (x, y, z, rgb) => { const i = color(rgb), k = z > 12 ? 2 : 1; rect(x + k, y, z - 2 * k, z, i); rect(x, y + k, z, z - 2 * k, i); if (k === 2) rect(x + 1, y + 1, z - 2, z - 2, i); };
  const width = (s, f) => [...s].reduce((n, ch) => n + (FONTS[f][ch]?.[0] ?? 0), 0);
  const text = (s, x, y, f, rgb, right) => {
    const ramp = Array.from({ length: 16 }, (_, a) => color(mix(rgb, a / 15)));
    if (right) x -= width(s, f);
    for (const ch of s) {
      const g = FONTS[f][ch]; if (!g) continue;
      const [adv, dx, dy, w, h, at] = g, X = Math.round(x) + dx;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const n = at + j * w + i, a = n & 1 ? A[n >> 1] & 15 : A[n >> 1] >> 4;
        if (a) raw[(y + dy + j) * (W + 1) + 1 + X + i] = ramp[a];
      }
      x += adv;
    }
  };

  // Logo
  LOGO.forEach((line, j) => [...line].forEach((v, i) => v === '1' && cell(48 + i * 11, 44 + j * 11, 10, CELLS[[2, 3, 4, 3][(i * 7 + j * 5 + i * j) % 4]])));

  // Puntuación y titular; los nombres largos se recortan hasta que caben
  text(score, 56, 244, 'big', INK); text(t.points, 74 + Math.round(width(score, 'big')), 244, 'text', SOFT);
  let by = c.by, u = c.u; const max = avatar ? 820 : 1080, cut = s => s.replace(/…$/, '').slice(0, -1) + '…';
  while (width(headline(by, u), 'text') > max) if (by.length > u.length) by = cut(by); else u = cut(u);
  text(headline(by, u), 60, 298, 'text', INK); text(until, 60, 342, 'text', INK);

  // La carrera entera: un bloque por año, una celda por mes
  const { years, passed, cols, z, step } = career(contributions ?? [], c.d, c.lap), red = color(RED); let hit;
  years.forEach(({ year, months }, k) => {
    const X = 60 + k * step, label = step < 80 ? '’' + year.slice(2) : year, dead = months.some(m => m.dead);
    months.forEach((m, i) => {
      if (m.off) return;
      const x = X + (i % cols) * z, y = 398 + Math.floor(i / cols) * z;
      cell(x, y, z - 3, m.dead ? RED : mix(CELLS[m.level], m.ahead ? 0.3 : 1));
      if (m.dead) hit = [x, y];
    });
    text(label, X + (cols * z - 3 - width(label, 'small')) / 2, 398 + (12 / cols) * z + 27, 'small', dead ? RED : SOFT);
  });
  const [hx, hy] = hit, s = z + 11; // marco de 4 px alrededor del mes
  for (const [x, y, w, h] of [[-7, -7, s, 4], [-7, s - 11, s, 4], [-7, -7, 4, s], [s - 11, -7, 4, s]]) rect(hx + x, hy + y, w, h, red);
  rect(hx + (z >> 1) - 3, 384, 4, Math.max(0, hy - 391), red);
  text(t.here, hx > 960 ? hx + z : hx - 2, 376, 'small', RED, hx > 960);
  text(c.lap > 1 ? t.done(c.lap) : t.years(passed, years.length), 60, 590, 'small', INK); text('commit-run.pages.dev', 1138, 590, 'small', MERGED, true);

  // Avatar en mosaico, como otro gráfico de contribuciones
  if (avatar) {
    const n = avatar.size, p = Math.floor(248 / n), R = n / 2;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if ((x + 0.5 - R) ** 2 + (y + 0.5 - R) ** 2 <= R * R) rect(904 + x * p, 44 + y * p, p - 1, p - 1, color(avatar.px[y * n + x]));
  }

  const idat = deflateSync(raw, { level: 3 });
  const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer); v.setUint32(0, W); v.setUint32(4, H); ihdr.set([8, 3], 8);
  return Buffer.concat([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', ihdr), chunk('PLTE', Uint8Array.from(palette)), chunk('IDAT', idat), chunk('IEND', new Uint8Array())]);
}
