export const hash = async (s: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
export const cookie = (token: string, age: number, path: '/' | '/market' = '/') =>
  `market_session=${token}; Path=${path}; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
export function sessionTokens(req: Request): string[] {
  return [
    ...new Set(
      [
        ...(req.headers.get('cookie') ?? '').matchAll(
          /(?:^|;\s*)market_session=([a-f0-9]{64})(?=;|$)/g,
        ),
      ].map((match) => match[1]),
    ),
  ];
}
export async function admin(req: Request, env: any) {
  const tokens = sessionTokens(req);
  // Ambiguous legacy/root cookies require a fresh login, which clears the old path.
  if (tokens.length !== 1) return false;
  return !!(await env.DB.prepare('SELECT token FROM sessions WHERE token=? AND expires>?')
    .bind(await hash(tokens[0]), Date.now())
    .first());
}
