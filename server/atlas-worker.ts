import { atlasApi } from '../src/lib/atlas-api.ts';
import { admin } from './auth.ts';
import { json } from './http.ts';
import { atlasAssets } from './routes/assets.ts';
import { authRoutes } from './routes/auth-routes.ts';

async function routeAtlas(req: Request, env: any): Promise<Response> {
  const url = new URL(req.url),
    p = url.pathname;
  if (p === '/') return Response.redirect(url.origin + '/atlas/' + url.search, 308);
  if (p !== '/atlas' && !p.startsWith('/atlas/'))
    return new Response('Not found', { status: 404 });
  try {
    if (!['GET', 'HEAD'].includes(req.method) && req.headers.get('origin') !== url.origin)
      return json({ error: '无效来源' }, 403);
    const authResponse = await authRoutes(req, env, url);
    if (authResponse) return authResponse;
    if (
      p === '/atlas/api/atlas-directory-groups' ||
      p === '/atlas/api/atlas-archives' ||
      p.startsWith('/atlas/api/atlas-archives/')
    ) {
      if (env?.MIGRATION_READ_ONLY === '1' && !['GET', 'HEAD'].includes(req.method)) {
        return new Response(
          JSON.stringify({ error: '正在进行数据迁移切换，当前为只读模式，请稍后重试。', code: 'MIGRATION_READ_ONLY' }),
          {
            status: 503,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
              'X-Poe2-Tools-Write-Frozen': '1',
            },
          },
        );
      }
      return await atlasApi(req, env, await admin(req, env));
    }
    return await atlasAssets(req, env, url);
  } catch {
    return json({ error: '服务暂时不可用，请导出本地备份并稍后重试。' }, 503);
  }
}

export default {
  async fetch(req: Request, env: any): Promise<Response> {
    const isPreview = env?.APP_ENV === 'preview';
    const response = await routeAtlas(req, env);
    if (!isPreview) return response;
    const previewResponse = new Response(response.body, response);
    previewResponse.headers.set('X-Robots-Tag', 'noindex, nofollow');
    previewResponse.headers.set('X-Poe2-Environment', 'preview');
    return previewResponse;
  },
};
