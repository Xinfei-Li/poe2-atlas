(() => {
  'use strict';
  const A = AtlasArchives,
    E = window.AtlasEditor,
    $ = (id) => document.getElementById(id),
    params = new URLSearchParams(location.search);
  let record = null,
    scope = params.get('scope') === 'public' ? 'public' : 'local',
    admin = false,
    loading = true,
    busy = false,
    groups = { local: A.defaultDirectoryGroups, public: A.defaultDirectoryGroups };
  let saved = false,
    dirty = false;
  const key = () => `poe2-atlas-draft-v3:${scope}:${saved ? record.id : 'recent'}`;
  const message = (t) => {
    $('archive-status').textContent = t;
  };
  async function api(path, method = 'GET', body) {
    const r = await fetch('/market/api/' + path, {
      method,
      cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = await r.json();
    if (!r.ok) throw Error(result.error || '无法读取档案');
    return result;
  }
  function values() {
    return {
      ...record,
      title: $('archive-title').value,
      league: $('archive-league').value,
      notes: $('archive-notes').value,
      directoryGroup: $('archive-group').value,
      plan: E.get(),
    };
  }
  function render() {
    $('archive-title').value = record.title;
    $('archive-league').value = record.league;
    $('archive-notes').value = record.notes;
    const select = $('archive-group');
    select.replaceChildren();
    for (const g of groups[scope]) {
      const option = document.createElement('option');
      option.value = g.id;
      option.textContent = g.name;
      select.append(option);
    }
    select.value = groups[scope].some((g) => g.id === record.directoryGroup)
      ? record.directoryGroup
      : '其他';
    $('archive-save').textContent =
      scope === 'public' ? (admin ? '保存公共档案' : '保存本地副本') : '保存本地档案';
    $('archive-publish').hidden = !admin || scope === 'public';
    $('archive-location').textContent =
      (scope === 'public' ? '公共档案' : '本地档案') + (saved ? '' : ' · 新方案');
    $('archive-directory').href = '/atlas/?scope=' + scope;
    document.title = record.title + ' · 异界天赋';
  }
  function draft() {
    if (loading || !record) return;
    dirty = true;
    try {
      localStorage.setItem(key(), JSON.stringify(values()));
      message('更改已暂存为草稿，点击保存后更新档案目录。');
    } catch {
      message('草稿暂存失败，请保存或导出方案备份。');
    }
  }
  function busyState(on) {
    busy = on;
    for (const id of ['archive-save', 'archive-copy', 'archive-publish', 'export-image'])
      $(id).disabled = on || loading;
    for (const id of ['archive-title', 'archive-league', 'archive-notes', 'archive-group'])
      $(id).disabled = on || loading;
    document.querySelector('.map').inert = on || loading;
  }
  async function save(target, copy) {
    if (busy || loading) return;
    busyState(true);
    try {
      const oldKey = key();
      let next = values();
      if (copy) {
        next = { ...next, id: crypto.randomUUID(), updatedAt: undefined, sortOrder: undefined };
        if (saved) next.title = (next.title + ' · 副本').slice(0, 150);
      }
      if (target !== scope || copy)
        next.directoryGroup = groups[target].some((g) => g.id === next.directoryGroup)
          ? next.directoryGroup
          : '其他';
      next = A.archiveSchema.parse(next);
      if (target === 'public') {
        next = A.archiveSchema.parse(
          await api('atlas-archives', saved && !copy && scope === 'public' ? 'PUT' : 'POST', next),
        );
      } else {
        const current = A.readLocalArchives().find((a) => a.id === next.id);
        if (
          saved &&
          !copy &&
          (scope !== 'local' || !current || current.updatedAt !== record.updatedAt)
        )
          throw Error('档案已被修改或删除，请另存本地副本。');
        if (!copy && current && !saved) throw Error('此档案已存在，请另存本地副本。');
        next.updatedAt = Math.max(Date.now(), (current?.updatedAt || 0) + 1);
        A.saveLocalArchives([next]);
      }
      record = next;
      scope = target;
      saved = true;
      dirty = false;
      try {
        localStorage.removeItem(oldKey);
      } catch {}
      history.replaceState(
        null,
        '',
        '/atlas/editor/?scope=' + scope + '&id=' + encodeURIComponent(record.id),
      );
      render();
      message(
        scope === 'public'
          ? '公共档案已保存，所有访客都能从目录查看。'
          : '本地档案已保存，可从档案目录重新打开。',
      );
    } catch (err) {
      message(
        err.name === 'ZodError'
          ? '保存失败：请填写档案名称，并检查输入长度。'
          : '保存失败：' + err.message,
      );
    } finally {
      busyState(false);
    }
  }
  function fresh() {
    return {
      id: crypto.randomUUID(),
      title: '未命名天赋方案',
      league: '',
      notes: '',
      directoryGroup: '其他',
      plan: E.get(),
    };
  }
  async function load() {
    loading = true;
    busyState(false);
    message('正在读取档案…');
    let cloud = [],
      cloudError = '';
    try {
      groups.local = A.readDirectoryGroups();
    } catch {
      message('本地分组读取失败，原数据未改动。');
    }
    try {
      const [result, config] = await Promise.all([
        api('atlas-archives'),
        api('atlas-directory-groups'),
      ]);
      cloud = result.archives.map((a) => A.archiveSchema.parse(a));
      admin = result.isAdmin === true;
      groups.public = A.directoryGroupsSchema.parse(config.groups);
    } catch (err) {
      cloudError = err.message;
    }
    try {
      const id = params.get('id');
      if (id && !location.hash.startsWith('#plan=')) {
        if (scope === 'public' && cloudError) throw Error(cloudError);
        record = (scope === 'local' ? A.readLocalArchives() : cloud).find((a) => a.id === id);
        if (!record) throw Error('找不到此档案，请返回目录选择。');
        saved = true;
        let draftRecord;
        try {
          const raw = localStorage.getItem(key());
          if (raw) draftRecord = A.archiveSchema.parse(JSON.parse(raw));
        } catch {}
        let warning = '';
        if (draftRecord) {
          warning =
            draftRecord.updatedAt === record.updatedAt
              ? '已恢复未保存草稿，点击保存后更新目录。'
              : '已恢复草稿，但目录已有新版。请另存本地副本，以免覆盖。';
          record = draftRecord;
          dirty = true;
        }
        E.load(record.plan);
        message(
          warning ||
            (scope === 'public' && !admin
              ? '可调整后保存本地副本，公共原档案由站长维护。'
              : '档案已打开，修改后请点击保存。'),
        );
      } else {
        if (params.has('new'))
          E.load({
            format: 'poe2-atlas-branches',
            version: 2,
            dataVersion: ATLAS_DATA.version,
            selected: [],
            choices: {},
          });
        if (scope === 'public' && !admin) scope = 'local';
        record = fresh();
        if (!params.has('new') && !location.hash.startsWith('#plan=')) {
          try {
            const raw = localStorage.getItem(key());
            if (raw) {
              record = A.archiveSchema.parse(JSON.parse(raw));
              E.load(record.plan);
              dirty = true;
            }
          } catch {}
        }
        message(
          cloudError
            ? '公共档案暂时不可用，可以继续保存本地档案。'
            : '为方案命名，选择分组后保存到档案目录。',
        );
      }
      loading = false;
      render();
      busyState(false);
    } catch (err) {
      message('读取失败：' + err.message);
      $('archive-location').textContent = '档案读取失败';
    }
  }
  $('archive-save').onclick = () =>
    save(scope === 'public' && admin ? 'public' : 'local', scope === 'public' && !admin);
  $('archive-copy').onclick = () => save('local', true);
  $('archive-publish').onclick = () => save('public', true);
  for (const id of ['archive-title', 'archive-league', 'archive-notes', 'archive-group'])
    $(id).addEventListener('input', draft);
  window.addEventListener('atlas-change', draft);
  window.addEventListener('hashchange', () => {
    if (location.hash.startsWith('#plan=')) {
      scope = 'local';
      saved = false;
      record = fresh();
      render();
      message('已打开分享方案，可命名并保存到本地档案。');
    }
  });
  void load();
})();
