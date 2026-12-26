import { parse, query, readAvatar, draw } from '../card/card.js';
import { expand } from '../public/run.js';
import { ownName, ranking } from '../server/session.js';

const get = async (url, read) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`${new URL(url).host} respondió ${res.status}`);
  return read(res);
};

export async function onRequest(ctx) {
  const url = new URL(ctx.request.url), c = parse(url.searchParams);
  if (!c) return Response.redirect(`${url.origin}/og.png`, 302);
  if (c.by && !(await ownName(ctx.env, c))) c.by = c.k = '';
  const key = `${url.origin}/card.png?${query(c)}&dibujo=4`; // súbelo al cambiar el diseño
  const cached = await caches.default.match(key);
  if (cached) return cached;

  // Si falla el historial o el avatar, la tarjeta sale igualmente, pero se guarda poco tiempo.
  const history = ranking(ctx.env).history(c.u).then(h => { if (h.error) throw new Error(h.error); return expand(JSON.parse(h.data)); });
  ctx.waitUntil(history.catch(() => {}));
  const [days, avatar] = await Promise.allSettled([
    // Si tarda, la tarjeta sale sin gráfico, pero el historial queda guardado para la siguiente.
    Promise.race([history, new Promise((_, no) => setTimeout(no, 5000, new Error('historial lento')))]),
    get(`https://avatars.githubusercontent.com/${c.u}?s=48`, async r => readAvatar(new Uint8Array(await r.arrayBuffer()))),
  ]);
  for (const r of [days, avatar]) if (r.status === 'rejected') console.error(JSON.stringify({ message: 'tarjeta incompleta', error: String(r.reason) }));
  const png = draw(c, days.value, avatar.value);
  const res = new Response(png, { headers: { 'content-type': 'image/png', 'cache-control': `public, max-age=${days.value && avatar.value ? 604800 : 300}` } });
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}
