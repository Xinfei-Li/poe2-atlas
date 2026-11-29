import { atlasApi } from '../src/lib/atlas-api.ts';
import { admin } from './auth.ts';
import { json } from './http.ts';
import { atlasAssets } from './routes/assets.ts';
import { authRoutes } from './routes/auth-routes.ts';

export default {
  async fetch(req: Request, env: any): Promise<Response> {
    const url = new URL(req.url),
      p = url.pathname;
    if (p === '/') return Response.redirect(url.origin + '/atlas/' + url.search, 308);
    if (
      p !== '/atlas' &&
      !p.startsWith('/atlas/') &&
      !p.startsWith('/market/api/atlas-') &&
      p !== '/market/login' &&
      p !== '/market/logout' &&
      p !== '/market/atlas' &&
      !p.startsWith('/market/atlas/')
    )
      return new Response('Not found', { status: 404 });
    try {
      if (!['GET', 'HEAD'].includes(req.method) && req.headers.get('origin') !== url.origin)
        return json({ error: '无效来源' }, 403);
      const authResponse = await authRoutes(req, env, url);
      if (authResponse) return authResponse;
      if (
        p === '/market/api/atlas-directory-groups' ||
        p === '/market/api/atlas-archives' ||
        p.startsWith('/market/api/atlas-archives/')
      )
        return await atlasApi(req, env, await admin(req, env));
      return await atlasAssets(req, env, url);
    } catch {
      return json({ error: '服务暂时不可用，请导出本地备份并稍后重试。' }, 503);
    }
  },
};
