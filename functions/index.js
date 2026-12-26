// Portada: si el enlace lleva un reto, la vista previa para redes habla de ese reto.
import { parse, query, texts } from '../card/card.js';
import { ownName } from '../server/session.js';

export async function onRequest({ request, next, env }) {
  const url = new URL(request.url), c = parse(url.searchParams);
  // Un nombre sin firma válida no se muestra: así nadie reta en nombre de otro.
  if (url.searchParams.has('by') && !(c && await ownName(env, c))) {
    url.searchParams.delete('by'); url.searchParams.delete('k');
    return Response.redirect(url, 302);
  }
  const res = await next();
  if (!c || !res.headers.get('content-type')?.includes('text/html')) return res;
  const { t, score, until, headline } = texts(c);
  const set = (prop, value) => [`meta[property="og:${prop}"]`, { element: e => { e.setAttribute('content', value); } }];
  return [
    set('title', `${headline()} ${until}`), set('description', `${score} ${t.points}. ${t.more}`),
    set('image', `${url.origin}/card.png?${query(c)}`), set('url', url.href),
  ].reduce((rw, [sel, h]) => rw.on(sel, h), new HTMLRewriter()).transform(res);
}
