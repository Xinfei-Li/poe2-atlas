export const returnPath = (_v: string | null) => '/atlas/';

export function login(error = '', next = '/atlas/') {
  return new Response(
    `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>站长登录</title><link rel="stylesheet" href="/atlas/login.css"><body><h1>站长登录</h1><p>${error}</p><form method="post" action="/market/login"><input type="hidden" name="next" value="${next}"><label>管理密码 <input name="password" type="password" required autocomplete="current-password" maxlength="200"></label><p><button>登录</button></p></form><a href="${next}">返回目录</a></body></html>`,
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'",
      },
    },
  );
}
