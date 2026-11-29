import { z } from 'zod';
import { atlasNodes } from '../data/atlas-nodes.ts';
import { directoryGroupsSchema } from './directory-groups.ts';
export { directoryGroupsSchema } from './directory-groups.ts';
export type DirectoryGroup = z.infer<typeof directoryGroupsSchema>[number];
export const defaultDirectoryGroups = [
  '通用刷图',
  '裂隙',
  '迷雾',
  '驱灵',
  '远征',
  '深渊',
  '其他',
].map((name) => ({ id: name, name }));
export const planSchema = z
  .object({
    format: z.literal('poe2-atlas-branches'),
    version: z.literal(2),
    dataVersion: z.string().max(100),
    selected: z.array(z.string()).max(537),
    choices: z.record(z.string(), z.number().int().positive()),
    keyNodes: z.array(z.string()).max(537).default([]),
  })
  .superRefine((p, ctx) => {
    const selected = new Set(p.selected);
    if (
      selected.size !== p.selected.length ||
      p.selected.some((id) => !Object.hasOwn(atlasNodes, id))
    )
      ctx.addIssue({ code: 'custom', message: '重复或未知天赋' });
    for (const [id, n] of Object.entries(p.choices))
      if (!selected.has(id) || !Object.hasOwn(atlasNodes, id) || n > atlasNodes[id].options)
        ctx.addIssue({ code: 'custom', message: '分支编号无效' });
    if (
      new Set(p.keyNodes).size !== p.keyNodes.length ||
      p.keyNodes.some(
        (id) =>
          !selected.has(id) || !Object.hasOwn(atlasNodes, id) || atlasNodes[id].kind === 'normal',
      )
    )
      ctx.addIssue({ code: 'custom', message: '关键标记必须对应已选的大天赋' });
  });
export const archiveSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(150),
  league: z.string().max(100).default(''),
  notes: z.string().max(5000).default(''),
  directoryGroup: z.string().min(1).max(100).default('其他'),
  sortOrder: z.number().int().nonnegative().optional(),
  updatedAt: z.number().int().nonnegative().optional(),
  plan: planSchema,
});
export type Archive = z.infer<typeof archiveSchema>;
export const LOCAL_ARCHIVES_KEY = 'poe2-atlas-archives-v1';
export const LOCAL_GROUPS_KEY = 'poe2-atlas-directory-groups-v1';
export function archiveGroup(a: Archive, groups: DirectoryGroup[]) {
  return groups.some((g) => g.id === a.directoryGroup) ? a.directoryGroup : '其他';
}
export function readLocalArchives(): Archive[] {
  const raw = localStorage.getItem(LOCAL_ARCHIVES_KEY);
  if (!raw) return [];
  return z.array(archiveSchema).parse(JSON.parse(raw));
}
export function saveLocalArchives(items: Archive[]) {
  const checked = items.map((a) => archiveSchema.parse(a));
  const existing = readLocalArchives(),
    ids = new Set(checked.map((a) => a.id));
  const all = [...checked, ...existing.filter((a) => !ids.has(a.id))];
  localStorage.setItem(LOCAL_ARCHIVES_KEY, JSON.stringify(all));
  return all;
}
export function deleteLocalArchive(id: string) {
  const next = readLocalArchives().filter((a) => a.id !== id);
  localStorage.setItem(LOCAL_ARCHIVES_KEY, JSON.stringify(next));
  return next;
}
export function readDirectoryGroups() {
  const raw = localStorage.getItem(LOCAL_GROUPS_KEY);
  return raw
    ? directoryGroupsSchema.parse(JSON.parse(raw))
    : structuredClone(defaultDirectoryGroups);
}
export function saveDirectoryGroups(groups: DirectoryGroup[]) {
  const next = directoryGroupsSchema.parse(groups);
  localStorage.setItem(LOCAL_GROUPS_KEY, JSON.stringify(next));
  return next;
}
export function orderedArchives(items: Archive[]) {
  return [...items].sort(
    (a, b) =>
      (a.sortOrder ?? Number.MAX_VALUE) - (b.sortOrder ?? Number.MAX_VALUE) ||
      (b.updatedAt ?? 0) - (a.updatedAt ?? 0) ||
      a.title.localeCompare(b.title, 'zh-CN'),
  );
}
export function movedArchiveIds(items: Archive[], id: string, delta: number) {
  const ids = orderedArchives(items).map((a) => a.id),
    from = ids.indexOf(id),
    to = from + delta;
  if (from >= 0 && to >= 0 && to < ids.length) [ids[from], ids[to]] = [ids[to], ids[from]];
  return ids;
}
export function archiveSearchText(a: Archive) {
  return [a.title, a.league, a.notes, ...a.plan.selected.map((id) => atlasNodes[id]?.name ?? '')]
    .join(' ')
    .toLowerCase();
}
export function parseBackup(raw: unknown): Archive[] {
  const backup = z
    .object({
      format: z.literal('poe2-atlas-archives'),
      version: z.literal(1),
      archives: z.array(archiveSchema).min(1).max(1000),
    })
    .parse(raw);
  return backup.archives;
}
export const backupPayload = (archives: Archive[]) => ({
  format: 'poe2-atlas-archives',
  version: 1,
  archives: archives.map((a) => archiveSchema.parse(a)),
});
