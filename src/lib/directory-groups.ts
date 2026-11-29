import { z } from 'zod';

export const directoryGroupsSchema = z
  .array(z.object({ id: z.string().min(1).max(100), name: z.string().trim().min(1).max(60) }))
  .min(1)
  .max(100)
  .refine(
    (groups) =>
      new Set(groups.map((g) => g.id)).size === groups.length &&
      new Set(groups.map((g) => g.name.toLowerCase())).size === groups.length &&
      groups.some((g) => g.id === '其他'),
    '分组名称不能重复，且必须保留其他分组',
  );

export type DirectoryGroup = z.infer<typeof directoryGroupsSchema>[number];
