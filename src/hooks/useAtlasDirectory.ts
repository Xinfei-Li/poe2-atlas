import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  archiveGroup,
  archiveSchema,
  archiveSearchText,
  backupPayload,
  defaultDirectoryGroups,
  deleteLocalArchive,
  DirectoryGroup,
  directoryGroupsSchema,
  movedArchiveIds,
  parseBackup,
  readDirectoryGroups,
  readLocalArchives,
  saveDirectoryGroups,
  saveLocalArchives,
} from '../lib/atlas-archives';

export function useAtlasDirectory() {
  const upload = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null),
    dialogInput = useRef<HTMLInputElement>(null);
  const [question, setQuestion] = useState<{
    title: string;
    value?: string;
    resolve: (value: string | null) => void;
  } | null>(null);
  function ask(title: string, value?: string) {
    return new Promise<string | null>((resolve) => setQuestion({ title, value, resolve }));
  }
  function answer(value: string | null) {
    question?.resolve(value);
    dialog.current?.close();
    setQuestion(null);
  }
  useEffect(() => {
    if (question) {
      dialog.current?.showModal();
      dialogInput.current?.select();
    }
  }, [question]);
  const [publicArchives, setPublicArchives] = useState<Archive[]>([]);
  const [localArchives, setLocalArchives] = useState<Archive[]>([]);
  const [publicGroups, setPublicGroups] = useState<DirectoryGroup[]>(defaultDirectoryGroups);
  const [localGroups, setLocalGroups] = useState<DirectoryGroup[]>(defaultDirectoryGroups);
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('manual');
  const [selected, setSelected] = useState<string[]>([]);
  const [target, setTarget] = useState('其他');
  const [managing, setManaging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [localError, setLocalError] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [scope, setScope] = useState('public');
  async function load() {
    setLoading(true);
    setError('');
    setLocalError('');
    try {
      setLocalArchives(readLocalArchives());
      setLocalGroups(readDirectoryGroups());
    } catch {
      setLocalError('无法读取本地档案，原数据未改动。请检查浏览器存储权限。');
    }
    try {
      const [r, g] = await Promise.all([
        fetch('/market/api/atlas-archives', { cache: 'no-store' }),
        fetch('/market/api/atlas-directory-groups', { cache: 'no-store' }),
      ]);
      const config = await g.json();
      if (!g.ok) throw Error(config.error || '无法读取分组');
      setPublicGroups(directoryGroupsSchema.parse(config.groups));
      setRevision(config.revision);
      const data = (await r.json()) as { archives: unknown[]; isAdmin: boolean; error?: string };
      if (!r.ok) throw Error(data.error || '无法读取公共档案');
      setPublicArchives(data.archives.map((a) => archiveSchema.parse(a)));
      setIsAdmin(data.isAdmin === true);
    } catch (e) {
      setIsAdmin(false);
      setError(e instanceof Error ? e.message : '无法读取公共档案');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    document.title = '异界天赋 · 档案目录';
    void load();
    if (new URLSearchParams(window.location.search).get('scope') === 'local') setScope('local');
    const refresh = () => {
      try {
        setLocalArchives(readLocalArchives());
        setLocalGroups(readDirectoryGroups());
        setLocalError('');
      } catch {
        setLocalError('本地档案读取失败，请检查浏览器存储权限。');
      }
    };
    window.addEventListener('storage', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  async function mutate(action: () => Promise<void> | void) {
    if (busy) return;
    setBusy(true);
    setActionError('');
    try {
      await action();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : '操作失败，请重试');
    } finally {
      setBusy(false);
    }
  }
  async function api(path: string, method: string, body: unknown) {
    const response = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || '操作失败');
    return data;
  }
  async function rename(a: Archive) {
    const title = await ask('档案名称（最多 150 个字符）', a.title);
    if (title === null || title.trim() === a.title) return;
    void mutate(async () => {
      if (!title.trim() || title.trim().length > 150) throw Error('名称须为 1–150 个字符');
      if (scope === 'local') {
        const latest = readLocalArchives().find((x) => x.id === a.id);
        if (!latest) throw Error('档案已删除，请刷新目录');
        setLocalArchives(
          saveLocalArchives([{ ...latest, title: title.trim(), updatedAt: Date.now() }]),
        );
      } else {
        await api('/market/api/atlas-archives', 'PATCH', { id: a.id, title });
        await load();
      }
    });
  }
  async function remove(a: Archive) {
    if ((await ask('删除「' + a.title + '」？删除后无法恢复。')) === null) return;
    void mutate(async () => {
      if (scope === 'local') {
        setLocalArchives(deleteLocalArchive(a.id));
        setSelected((ids) => ids.filter((id) => id !== a.id));
      } else {
        await api('/market/api/atlas-archives', 'DELETE', { id: a.id });
        setSelected((ids) => ids.filter((id) => id !== a.id));
        await load();
      }
    });
  }
  function move(items: Archive[], a: Archive, delta: number) {
    const ids = movedArchiveIds(items, a.id, delta);
    void mutate(async () => {
      if (scope === 'local') {
        const latest = readLocalArchives();
        const members = latest.filter((x) => archiveGroup(x, groups) === archiveGroup(a, groups));
        if (members.length !== ids.length || members.some((x) => !ids.includes(x.id)))
          throw Error('目录已变更，请刷新后重新排序');
        setLocalArchives(
          saveLocalArchives(members.map((x) => ({ ...x, sortOrder: ids.indexOf(x.id) }))),
        );
      } else {
        await api('/market/api/atlas-archives/order', 'POST', {
          groupId: archiveGroup(a, groups),
          ids,
        });
        await load();
      }
      setExpanded((v) => ({ ...v, [scope + ':' + archiveGroup(a, groups)]: true }));
    });
  }
  async function persistGroups(next: DirectoryGroup[]) {
    const checked = directoryGroupsSchema.safeParse(next);
    if (!checked.success) throw Error('分组名称须为 1–60 字符，不能重复，最多 100 个分组。');
    if (scope === 'local') {
      if (JSON.stringify(readDirectoryGroups()) !== JSON.stringify(groups))
        throw Error('分组已变更，请刷新后重试');
      setLocalGroups(saveDirectoryGroups(checked.data));
    } else {
      const data = await api('/market/api/atlas-directory-groups', 'PUT', {
        groups: checked.data,
        revision,
      });
      setPublicGroups(data.groups);
      setRevision(data.revision);
    }
  }
  async function createGroup() {
    const name = await ask('新分组名称（最多 60 个字符）', '');
    if (name === null) return;
    void mutate(() => persistGroups([...groups, { id: crypto.randomUUID(), name: name.trim() }]));
  }
  async function renameGroup(g: DirectoryGroup) {
    const name = await ask('分组名称（最多 60 个字符）', g.name);
    if (name === null) return;
    void mutate(() =>
      persistGroups(groups.map((x) => (x.id === g.id ? { ...x, name: name.trim() } : x))),
    );
  }
  function shiftGroup(index: number, delta: number) {
    const next = [...groups];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    void mutate(() => persistGroups(next));
  }
  async function removeGroup(g: DirectoryGroup) {
    const count = archives.filter((a) => archiveGroup(a, groups) === g.id).length;
    if (
      (await ask(
        '删除分组「' +
          g.name +
          '」？其中 ' +
          count +
          ' 个档案会保留并移入「' +
          groups.find((x) => x.id === '其他')!.name +
          '」。',
      )) === null
    )
      return;
    void mutate(() => persistGroups(groups.filter((x) => x.id !== g.id)));
  }
  function moveToGroup(ids: string[], groupId: string) {
    if (!ids.length) return;
    void mutate(async () => {
      if (!groups.some((g) => g.id === groupId)) throw Error('目标分组不存在');
      if (scope === 'local') {
        const current = readLocalArchives();
        if (ids.some((id) => !current.some((a) => a.id === id)))
          throw Error('部分档案已删除，请刷新目录');
        setLocalArchives(
          saveLocalArchives(
            current
              .filter((a) => ids.includes(a.id))
              .map((a) => ({ ...a, directoryGroup: groupId, sortOrder: undefined })),
          ),
        );
      } else {
        await api('/market/api/atlas-archives/move', 'POST', { ids, groupId });
        await load();
      }
      setSelected([]);
      setExpanded((v) => ({ ...v, [scope + ':' + groupId]: true }));
    });
  }
  function duplicate(a: Archive) {
    void mutate(async () => {
      const copy = {
        ...a,
        id: crypto.randomUUID(),
        title: (a.title + ' · 副本').slice(0, 150),
        updatedAt: Date.now(),
        sortOrder: undefined,
      };
      if (scope === 'local') setLocalArchives(saveLocalArchives([copy]));
      else {
        await api('/market/api/atlas-archives', 'POST', copy);
        await load();
      }
    });
  }
  function download() {
    try {
      const payload = { ...backupPayload(archives), groups };
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = 'poe2-atlas-archives-' + new Date().toISOString().slice(0, 10) + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setActionError('导出失败，请重试');
    }
  }
  async function importBackup(file: File) {
    await mutate(async () => {
      if (file.size > 10000000) throw Error('备份文件不能超过 10 MB');
      const raw = JSON.parse(await file.text()),
        items = parseBackup(raw),
        incoming = raw.groups ? directoryGroupsSchema.parse(raw.groups) : [];
      const locals = readDirectoryGroups();
      const ids = new Map<string, string>();
      for (const g of incoming) {
        let match = locals.find((x) => x.name.toLowerCase() === g.name.toLowerCase());
        if (!match) {
          match = { id: crypto.randomUUID(), name: g.name };
          locals.push(match);
        }
        ids.set(g.id, match.id);
      }
      if (locals.length > 100) throw Error('导入后分组超过 100 个，请先整理分组');
      const copies = items.map((a) => ({
        ...a,
        id: crypto.randomUUID(),
        updatedAt: Date.now(),
        directoryGroup: ids.get(a.directoryGroup) || '其他',
      }));
      setLocalGroups(saveDirectoryGroups(locals));
      setLocalArchives(saveLocalArchives(copies));
      setScope('local');
      setManaging(false);
      setSelected([]);
      setQuery('');
    });
  }
  const archives = scope === 'public' ? publicArchives : localArchives;
  const groups = scope === 'public' ? publicGroups : localGroups;
  const needle = query.trim().toLowerCase();
  const matches = (a: Archive) =>
    !needle ||
    (
      archiveSearchText(a) +
      ' ' +
      (groups.find((g) => g.id === archiveGroup(a, groups))?.name || '')
    ).includes(needle);
  const filtered = archives.filter(matches);
  const canManage = scope === 'local' || isAdmin;
  const newScope = scope === 'public' && isAdmin ? 'public' : 'local';
  const newUrl = '/atlas/editor/?new=1&scope=' + newScope;
  return {
    upload,
    dialog,
    dialogInput,
    question,
    answer,
    publicArchives,
    localArchives,
    query,
    setQuery,
    sort,
    setSort,
    selected,
    setSelected,
    target,
    setTarget,
    managing,
    setManaging,
    busy,
    actionError,
    setActionError,
    expanded,
    setExpanded,
    loading,
    error,
    localError,
    isAdmin,
    scope,
    setScope,
    load,
    rename,
    remove,
    move,
    createGroup,
    renameGroup,
    shiftGroup,
    removeGroup,
    moveToGroup,
    duplicate,
    download,
    importBackup,
    archives,
    groups,
    needle,
    matches,
    filtered,
    canManage,
    newScope,
    newUrl,
  };
}
