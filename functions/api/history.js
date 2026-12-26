import { json, ranking } from '../../server/session.js';

export async function onRequestGet({ request, env }) {
  const { data, error } = await ranking(env).history(new URL(request.url).searchParams.get('u') ?? '');
  if (error) return json({ error }, error === 'user' ? 404 : 503);
  return new Response(data, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } });
}
