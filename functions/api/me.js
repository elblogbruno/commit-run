import { cookie, enabled, json, me, ranking, sameOrigin } from '../../server/session.js';

export const onRequestGet = async ({ request, env }) => json({ enabled: enabled(env), user: await me(env, request) });
// Salir; con ?todo=1, además borra todos tus resultados.
export async function onRequestDelete({ request, env }) {
  if (!sameOrigin(request)) return json({ error: 'origin' }, 403);
  const user = await me(env, request);
  if (user && new URL(request.url).searchParams.get('todo') === '1') await ranking(env).forget(user.id);
  return json({ ok: true }, 200, { 'set-cookie': cookie('sesion', '', 0) });
}
