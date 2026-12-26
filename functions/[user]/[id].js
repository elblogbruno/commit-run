// Enlace corto /circuito/código: lleva al reto completo, que ya sabe mostrar su vista previa.
import { parse, query } from '../../card/card.js';
import { validUser } from '../../public/level.js';
import { ranking, signChallenge } from '../../server/session.js';

export async function onRequest({ request, env, params }) {
  const { origin } = new URL(request.url), go = q => new Response(null, { status: 302, headers: { location: `${origin}/${q && '?' + q}`, 'cache-control': 'public, max-age=300' } });
  const row = /^[a-z\d]{6}$/i.test(params.id) ? await ranking(env).link(params.id) : null, c = row && parse(new URLSearchParams(row.q));
  if (!c || c.u.toLowerCase() !== params.user.toLowerCase()) return go(validUser(params.user) ? `u=${params.user}` : '');
  // El nombre se guardó tras comprobar la sesión: aquí solo se vuelve a firmar.
  if (row.player) { c.by = row.player; c.k = await signChallenge(env, c); }
  return go(`${query(c)}&r=${row.row}`);
}
