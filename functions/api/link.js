import { parse, query } from '../../card/card.js';
import { json, me, ownName, ranking, sameOrigin } from '../../server/session.js';

// Recibe los parámetros de un reto y devuelve su código corto. El nombre solo se guarda si es el de quien ha entrado.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: 'origin' }, 403);
  if (!(Number(request.headers.get('content-length')) <= 1000)) return json({ error: 'invalid' }, 413);
  const q = new URLSearchParams(await request.text()), c = parse(q), row = Number(q.get('r'));
  if (!c || !Number.isInteger(row) || row < 1 || row > 1e6) return json({ error: 'invalid' }, 400);
  const user = c.by ? await me(env, request) : null, mine = user?.login.toLowerCase() === c.by.toLowerCase() && await ownName(env, c);
  const r = await ranking(env).shorten(query({ ...c, by: '', k: '' }), row, mine ? user : null, request.headers.get('cf-connecting-ip') ?? '');
  return r.error ? json(r, 429) : json({ path: `/${c.u}/${r.id}` });
}
