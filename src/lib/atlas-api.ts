import type { Archive } from './atlas-archives.ts';
import {
  archiveGroup,
  archiveSchema,
  defaultDirectoryGroups,
  directoryGroupsSchema,
} from './atlas-archives.ts';
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
async function init(db: any) {
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS atlas_archives (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL)',
    )
    .run();
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS atlas_directory_config (id INTEGER PRIMARY KEY, data TEXT NOT NULL, revision INTEGER NOT NULL)',
    )
    .run();
  await db
    .prepare('INSERT OR IGNORE INTO atlas_directory_config(id,data,revision) VALUES(1,?,0)')
    .bind(JSON.stringify(defaultDirectoryGroups))
    .run();
}
async function config(db: any) {
  const row = await db
    .prepare('SELECT data,revision FROM atlas_directory_config WHERE id=1')
    .first();
  return { groups: directoryGroupsSchema.parse(JSON.parse(row.data)), revision: row.revision };
}
async function archives(db: any): Promise<Archive[]> {
  const rows = await db
    .prepare('SELECT data,updated_at FROM atlas_archives ORDER BY updated_at DESC')
    .all();
  return rows.results.map((row: any) =>
    archiveSchema.parse({ ...JSON.parse(row.data), updatedAt: row.updated_at }),
  );
}
export async function atlasApi(req: Request, env: any, isAdmin: boolean) {
  const url = new URL(req.url),
    path = url.pathname,
    db = env.DB;
  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method))
    return json({ error: '不支持此操作' }, 405);
  if (req.method !== 'GET' && !isAdmin)
    return json({ error: '只有站长可以修改公共档案，请保存本地副本。' }, 403);
  let body: any;
  if (req.method !== 'GET') {
    const raw = await req.text();
    if (raw.length > 500000) return json({ error: '档案过大' }, 413);
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: '请求格式错误' }, 400);
    }
  }
  await init(db);
  if (path === '/market/api/atlas-directory-groups') {
    if (req.method === 'GET') return json(await config(db));
    if (req.method !== 'PUT') return json({ error: '不支持此操作' }, 405);
    const result = directoryGroupsSchema.safeParse(body?.groups);
    if (!result.success || !Number.isSafeInteger(body?.revision))
      return json({ error: '分组名称不能重复，且必须保留其他分组。' }, 400);
    const changed = await db
      .prepare(
        'UPDATE atlas_directory_config SET data=?,revision=revision+1 WHERE id=1 AND revision=? RETURNING revision',
      )
      .bind(JSON.stringify(result.data), body.revision)
      .first();
    if (!changed) return json({ error: '分组已变更，请刷新目录后重试。' }, 409);
    return json({ groups: result.data, revision: changed.revision });
  }
  if (path === '/market/api/atlas-archives/order' || path === '/market/api/atlas-archives/move') {
    if (req.method !== 'POST') return json({ error: '不支持此操作' }, 405);
    const ids = body?.ids;
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 1000 ||
      ids.some((id) => typeof id !== 'string' || !id || id.length > 100) ||
      new Set(ids).size !== ids.length
    )
      return json({ error: '请选择有效的档案' }, 400);
    const groups = (await config(db)).groups;
    if (!groups.some((g) => g.id === body?.groupId))
      return json({ error: '目标分组不存在，请刷新目录' }, 409);
    const all = await archives(db),
      order = path.endsWith('/order');
    const members = order
      ? all.filter((a) => archiveGroup(a, groups) === body.groupId)
      : all.filter((a) => ids.includes(a.id));
    if (members.length !== ids.length || members.some((a) => !ids.includes(a.id)))
      return json({ error: '目录已变更，请刷新后重试' }, 409);
    await db.batch(
      ids.map((id, index) =>
        order
          ? db
              .prepare(
                "UPDATE atlas_archives SET data=json_set(data,'$.sortOrder',?),updated_at=MAX(updated_at+1,?) WHERE id=?",
              )
              .bind(index, Date.now(), id)
          : db
              .prepare(
                "UPDATE atlas_archives SET data=json_set(json_remove(data,'$.sortOrder'),'$.directoryGroup',?),updated_at=MAX(updated_at+1,?) WHERE id=?",
              )
              .bind(body.groupId, Date.now(), id),
      ),
    );
    return json({ ok: true });
  }
  if (path !== '/market/api/atlas-archives') return json({ error: '接口不存在' }, 404);
  if (req.method === 'GET') return json({ isAdmin, archives: await archives(db) });
  if (req.method === 'PATCH' || req.method === 'DELETE') {
    if (typeof body?.id !== 'string' || !body.id || body.id.length > 100)
      return json({ error: '档案编号无效' }, 400);
    if (req.method === 'DELETE') {
      await db.prepare('DELETE FROM atlas_archives WHERE id=?').bind(body.id).run();
      return json({ ok: true });
    }
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 150)
      return json({ error: '名称须为 1–150 个字符' }, 400);
    const changed = await db
      .prepare(
        "UPDATE atlas_archives SET data=json_set(data,'$.title',?),updated_at=MAX(updated_at+1,?) WHERE id=? RETURNING id",
      )
      .bind(body.title.trim(), Date.now(), body.id)
      .first();
    return changed ? json({ ok: true }) : json({ error: '档案不存在，请刷新目录' }, 404);
  }
  const parsed = archiveSchema.safeParse(body);
  if (!parsed.success) return json({ error: '档案格式错误，请检查名称和分支编号。' }, 400);
  const a = parsed.data,
    groups = (await config(db)).groups;
  if (!groups.some((g) => g.id === a.directoryGroup))
    return json({ error: '分组已变更，请重新选择分组。' }, 409);
  const now = Math.max(Date.now(), (a.updatedAt ?? 0) + 1),
    next = { ...a, updatedAt: now };
  if (req.method === 'POST') {
    const inserted = await db
      .prepare(
        'INSERT INTO atlas_archives(id,data,updated_at) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING RETURNING id',
      )
      .bind(a.id, JSON.stringify(next), now)
      .first();
    if (!inserted) return json({ error: '此档案已存在，请刷新或另存为副本。' }, 409);
  } else {
    if (a.updatedAt === undefined) return json({ error: '缺少档案版本，请刷新后重试。' }, 400);
    const changed = await db
      .prepare(
        'UPDATE atlas_archives SET data=?,updated_at=? WHERE id=? AND updated_at=? RETURNING id',
      )
      .bind(JSON.stringify(next), now, a.id, a.updatedAt)
      .first();
    if (!changed) return json({ error: '档案已被修改或删除。请先另存本地副本，再刷新。' }, 409);
  }
  return json(next);
}
