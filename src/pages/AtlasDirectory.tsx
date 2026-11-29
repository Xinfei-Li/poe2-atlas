import { Archive as ArchiveIcon, ChevronRight, FolderOpen, Plus } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { archiveGroup, orderedArchives } from '../lib/atlas-archives';

import { useAtlasDirectory } from '../hooks/useAtlasDirectory';
export default function AtlasDirectory() {
  const {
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
  } = useAtlasDirectory();

  return (
    <>
      <header className="masthead">
        <div
          className="original-logo atlas-logo"
          role="img"
          aria-label="Path of Exile II ATLAS — 异界天赋档案"
        >
          <img src="/atlas/poe2-logo.png" width="256" height="192" alt="" />
          <svg
            className="atlas-logo-lettering"
            viewBox="630 235 884 222"
            preserveAspectRatio="none"
            aria-hidden="true"
            focusable="false"
          >
            <image href="/atlas/atlas-nameplate-v2.png" width="2172" height="724" />
          </svg>
        </div>
      </header>
      <main className="workbench directory">
        <nav className="topnav">
          <span className="active-tab">
            <ArchiveIcon size={16} /> 档案目录
          </span>
          <a className="directory-home-link" href="/">
            ← 返回主站
          </a>
          {isAdmin && (
            <form
              className="directory-editor-link"
              method="post"
              action="/market/logout?next=/atlas/"
            >
              <span>站长模式 · </span>
              <button type="submit">退出登录</button>
            </form>
          )}
        </nav>
        <header className="directory-heading">
          <div>
            <h1>异界天赋档案目录</h1>
            <p>
              {groups.length} 个分组 · {archives.length} 个档案
            </p>
          </div>
          <div className="directory-heading-actions">
            {(scope === 'local' || isAdmin) && (
              <button
                type="button"
                className="directory-manage"
                disabled={busy || loading || !!(scope === 'public' ? error : localError)}
                aria-pressed={managing}
                onClick={() => setManaging((v) => !v)}
              >
                {managing ? '完成管理' : '管理档案'}
              </button>
            )}
            <a className="save-button" href={newUrl}>
              <Plus size={16} /> {newScope === 'public' ? '新建公共档案' : '新建本地档案'}
            </a>
          </div>
        </header>
        {actionError && (
          <div className="error-banner" role="alert">
            {actionError}
          </div>
        )}
        <Tabs
          value={scope}
          onValueChange={(v) => {
            if (busy) return;
            setScope(v);
            setManaging(false);
            setSelected([]);
            setQuery('');
            setActionError('');
            window.history.replaceState(null, '', '/atlas/?scope=' + v);
          }}
          className="directory-tabs"
        >
          <div className="directory-tabbar">
            <TabsList aria-label="档案存储位置">
              <TabsTrigger value="public">公共档案 ({publicArchives.length})</TabsTrigger>
              <TabsTrigger value="local">我的本地档案 ({localArchives.length})</TabsTrigger>
            </TabsList>
          </div>
          {['public', 'local'].map((tab) => (
            <TabsContent key={tab} value={tab}>
              <div className="directory-controls">
                <p className="storage-notice">
                  {tab === 'public'
                    ? isAdmin
                      ? '你可以新增和修改公共档案，访客只能查看及复制。'
                      : '站长维护的公共档案。可查看天赋与分支，或创建自己的本地副本。'
                    : '这些档案仅保存在当前浏览器，不会上传，也不会向其他访客展示。请定期导出备份。'}
                </p>
                {(tab === 'public' ? error : localError) && (
                  <div className="error-banner" role="alert">
                    {tab === 'public' ? error : localError}{' '}
                    <button onClick={() => void load()}>重试</button>
                  </div>
                )}
                {!(loading && tab === 'public') && (
                  <>
                    <div className="directory-search-tools">
                      <a className="directory-manage" href="/atlas/editor/">
                        继续最近草稿
                      </a>
                      <button
                        disabled={!archives.length || !!(scope === 'public' ? error : localError)}
                        onClick={download}
                      >
                        导出本页档案
                      </button>
                      <button disabled={busy} onClick={() => upload.current?.click()}>
                        导入到本地
                      </button>
                      <input
                        ref={upload}
                        type="file"
                        hidden
                        accept="application/json,.json"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void importBackup(f);
                          e.target.value = '';
                        }}
                      />
                      <input
                        type="search"
                        aria-label="搜索档案"
                        placeholder="搜索名称、赛季、备注或天赋…"
                        value={query}
                        onChange={(e) => {
                          setQuery(e.target.value);
                          setSelected([]);
                        }}
                      />
                      <select
                        aria-label="目录排序方式"
                        value={sort}
                        onChange={(e) => setSort(e.target.value)}
                      >
                        <option value="manual">自定义顺序</option>
                        <option value="recent">最近更新</option>
                        <option value="name">名称顺序</option>
                      </select>
                      <button
                        onClick={() =>
                          setExpanded(
                            Object.fromEntries(groups.map((g) => [scope + ':' + g.id, true])),
                          )
                        }
                      >
                        全部展开
                      </button>
                      <button onClick={() => setExpanded({})}>全部收起</button>
                      <span>
                        {filtered.length} / {archives.length} 个档案
                      </span>
                    </div>
                    {managing && canManage && (
                      <div className="directory-bulk">
                        <button disabled={busy} onClick={createGroup}>
                          ＋ 新建分组
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => setSelected(filtered.map((a) => a.id))}
                        >
                          全选搜索结果
                        </button>
                        <button disabled={busy || !selected.length} onClick={() => setSelected([])}>
                          取消选择
                        </button>
                        <span>已选 {selected.length} 个</span>
                        <select
                          aria-label="批量移动目标"
                          value={groups.some((g) => g.id === target) ? target : '其他'}
                          onChange={(e) => setTarget(e.target.value)}
                        >
                          {groups.map((g) => (
                            <option value={g.id} key={g.id}>
                              {g.name}
                            </option>
                          ))}
                        </select>
                        <button
                          disabled={busy || !selected.length}
                          onClick={() =>
                            moveToGroup(
                              selected,
                              groups.some((g) => g.id === target) ? target : '其他',
                            )
                          }
                        >
                          移动所选
                        </button>
                      </div>
                    )}
                    <nav className="category-index" aria-label="分类目录">
                      {groups.map((g, i) => (
                        <a href={'#' + tab + '-category-' + i} key={g.id}>
                          <FolderOpen size={16} />
                          {g.name}
                          <span>
                            {archives.filter((a) => archiveGroup(a, groups) === g.id).length}
                          </span>
                        </a>
                      ))}
                    </nav>
                  </>
                )}
              </div>
              <div className="directory-results">
                {loading && tab === 'public' ? (
                  <div className="directory-loading" role="status">
                    正在读取公共档案…
                  </div>
                ) : (
                  <>
                    {archives.length === 0 && !(tab === 'public' ? error : localError) && (
                      <p className="directory-intro">
                        {tab === 'public'
                          ? '还没有公共档案。'
                          : '还没有本地档案。可以新建，或从公共档案创建副本。'}
                      </p>
                    )}
                    <div className="directory-sections">
                      {groups.map((g, i) => {
                        const c = g.name;
                        const allItems = orderedArchives(
                          archives.filter((a) => archiveGroup(a, groups) === g.id),
                        );
                        const items = allItems.filter(matches);
                        if (sort === 'recent')
                          items.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
                        if (sort === 'name')
                          items.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
                        const key = tab + ':' + g.id;
                        const isExpanded = !!expanded[key];
                        const visible = isExpanded ? items : items.slice(0, 6);
                        return (
                          <section
                            className="directory-section"
                            id={tab + '-category-' + i}
                            key={g.id}
                          >
                            <div className="directory-section-heading">
                              <h2>
                                <span className="gold-square" />
                                {c}
                                <span className="directory-count">
                                  {items.length}
                                  {needle ? ' / ' + allItems.length : ''}
                                </span>
                              </h2>
                              {managing && canManage && (
                                <div className="group-actions">
                                  <button
                                    disabled={busy || !items.length}
                                    onClick={() =>
                                      setSelected((ids) =>
                                        Array.from(new Set([...ids, ...items.map((a) => a.id)])),
                                      )
                                    }
                                  >
                                    选择本组
                                  </button>
                                  <button
                                    disabled={busy || i === 0}
                                    aria-label={'上移分组 ' + c}
                                    onClick={() => shiftGroup(i, -1)}
                                  >
                                    ↑
                                  </button>
                                  <button
                                    disabled={busy || i === groups.length - 1}
                                    aria-label={'下移分组 ' + c}
                                    onClick={() => shiftGroup(i, 1)}
                                  >
                                    ↓
                                  </button>
                                  <button disabled={busy} onClick={() => renameGroup(g)}>
                                    重命名
                                  </button>
                                  <button
                                    disabled={busy || g.id === '其他'}
                                    title={
                                      g.id === '其他' ? '保留此分组以接收未分组档案' : undefined
                                    }
                                    onClick={() => removeGroup(g)}
                                  >
                                    删除分组
                                  </button>
                                </div>
                              )}
                              {items.length > 6 && (
                                <button
                                  className="category-expand"
                                  aria-expanded={isExpanded}
                                  aria-controls={tab + '-cards-' + i}
                                  onClick={() => setExpanded((v) => ({ ...v, [key]: !v[key] }))}
                                >
                                  {isExpanded ? '收起' : '展开全部（' + items.length + '）'}
                                </button>
                              )}
                            </div>
                            {items.length === 0 ? (
                              <p className="directory-empty">暂无{c}档案</p>
                            ) : (
                              <div className="archive-cards" id={tab + '-cards-' + i}>
                                {visible.map((a, index) => (
                                  <article
                                    className={
                                      'archive-card ' +
                                      (selected.includes(a.id) ? 'is-selected' : '')
                                    }
                                    key={a.id}
                                  >
                                    {managing && canManage && (
                                      <label className="archive-select">
                                        <input
                                          type="checkbox"
                                          disabled={busy}
                                          checked={selected.includes(a.id)}
                                          onChange={(e) =>
                                            setSelected((ids) =>
                                              e.target.checked
                                                ? [...ids, a.id]
                                                : ids.filter((id) => id !== a.id),
                                            )
                                          }
                                        />
                                        选择此档案
                                      </label>
                                    )}
                                    <a
                                      className="archive-card-main"
                                      href={
                                        '/atlas/editor/?scope=' +
                                        tab +
                                        '&id=' +
                                        encodeURIComponent(a.id)
                                      }
                                    >
                                      <div>
                                        <h3>{a.title}</h3>
                                        <p>
                                          {a.league || '未填写赛季'}
                                          <span>
                                            {' '}
                                            · {a.plan.selected.length} 个天赋 ·{' '}
                                            {Object.keys(a.plan.choices).length} 个分支
                                          </span>
                                        </p>
                                        <small>
                                          {a.updatedAt
                                            ? '更新于 ' +
                                              new Date(a.updatedAt).toLocaleString('zh-CN')
                                            : '已保存'}
                                        </small>
                                      </div>
                                      <ChevronRight size={18} />
                                    </a>
                                    {a.notes && <p className="atlas-card-note">{a.notes}</p>}
                                    {managing && (tab === 'local' || isAdmin) && (
                                      <div className="archive-card-actions">
                                        <button
                                          disabled={
                                            busy ||
                                            loading ||
                                            sort !== 'manual' ||
                                            !!needle ||
                                            index === 0
                                          }
                                          aria-label={'上移 ' + a.title}
                                          onClick={() => move(allItems, a, -1)}
                                        >
                                          ↑ 上移
                                        </button>
                                        <button
                                          disabled={
                                            busy ||
                                            loading ||
                                            sort !== 'manual' ||
                                            !!needle ||
                                            index === items.length - 1
                                          }
                                          aria-label={'下移 ' + a.title}
                                          onClick={() => move(allItems, a, 1)}
                                        >
                                          ↓ 下移
                                        </button>
                                        <button
                                          disabled={busy || loading}
                                          onClick={() => rename(a)}
                                        >
                                          重命名
                                        </button>
                                        <button
                                          disabled={busy || loading}
                                          onClick={() => duplicate(a)}
                                        >
                                          创建副本
                                        </button>
                                        <select
                                          aria-label={'移动档案 ' + a.title}
                                          disabled={busy || loading}
                                          value={g.id}
                                          onChange={(e) => moveToGroup([a.id], e.target.value)}
                                        >
                                          {groups.map((x) => (
                                            <option key={x.id} value={x.id}>
                                              {x.name}
                                            </option>
                                          ))}
                                        </select>
                                        <button
                                          className="archive-delete"
                                          disabled={busy || loading}
                                          onClick={() => remove(a)}
                                        >
                                          删除
                                        </button>
                                      </div>
                                    )}
                                  </article>
                                ))}
                              </div>
                            )}
                            {items.length > 6 && (
                              <button
                                className="category-expand category-expand-bottom"
                                aria-expanded={isExpanded}
                                aria-controls={tab + '-cards-' + i}
                                onClick={() => setExpanded((v) => ({ ...v, [key]: !v[key] }))}
                              >
                                {isExpanded ? '收起' : '已显示 6 / ' + items.length + ' · 展开全部'}
                              </button>
                            )}
                          </section>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </TabsContent>
          ))}
        </Tabs>
      </main>
      <dialog
        className="atlas-management-dialog"
        ref={dialog}
        aria-labelledby="atlas-dialog-title"
        onCancel={(e) => {
          e.preventDefault();
          answer(null);
        }}
      >
        {question && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              answer(question.value === undefined ? '' : (dialogInput.current?.value ?? ''));
            }}
          >
            <h2 id="atlas-dialog-title">{question.title}</h2>
            {question.value !== undefined && (
              <input
                ref={dialogInput}
                defaultValue={question.value}
                aria-label="名称"
                maxLength={question.title.includes('150') ? 150 : 60}
                required
                autoFocus
              />
            )}
            <div>
              <button type="button" onClick={() => answer(null)}>
                取消
              </button>
              <button type="submit">确定</button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
