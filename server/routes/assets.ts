import { json } from '../http.ts';

export async function atlasAssets(req: Request, env: any, url: URL): Promise<Response> {
  const p = url.pathname;
  if (!['GET', 'HEAD'].includes(req.method)) return json({ error: 'Method not allowed' }, 405);
  if (p === '/' || p === '/atlas') return Response.redirect(url.origin + '/atlas/' + url.search, 308);
  if (p === '/market/atlas' || p.startsWith('/market/atlas/')) {
    const suffix = p.slice('/market/atlas'.length) || '/';
    const target = ['/editor', '/editor/', '/index.html'].includes(suffix)
      ? '/atlas/editor/'
      : '/atlas' + suffix;
    return Response.redirect(url.origin + target + url.search, 308);
  }
  if (p === '/atlas/editor' || p === '/atlas/index.html') {
    return Response.redirect(url.origin + '/atlas/editor/' + url.search, 308);
  }
  url.pathname =
    p === '/atlas/editor/'
      ? '/atlas/index.html'
      : p === '/atlas/'
        ? '/index.html'
        : p.startsWith('/atlas/assets/') || p === '/atlas/login.css' || p === '/atlas/favicon.svg' || p === '/atlas/poe2-logo.png' || p === '/atlas/act4.webp' || p === '/atlas/fontin-smallcaps.woff'
          ? p.slice('/atlas'.length)
          : p;
  const result = await env.ASSETS.fetch(new Request(url, req));
  const headers = new Headers(result.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'same-origin');
  return new Response(result.body, { status: result.status, headers });
}
