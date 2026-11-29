(() => {
  'use strict';
  const data = window.ATLAS_DATA,
    $ = (id) => document.getElementById(id),
    svg = $('tree'),
    view = $('viewport'),
    ns = 'http://www.w3.org/2000/svg',
    storageKey = 'poe2-atlas-branches-v2';
  const model = AtlasPlan.create(data),
    byId = new Map(data.nodes.map((n) => [n.id, n])),
    elements = new Map(),
    links = [],
    history = [];
  let plan = model.empty(),
    scale = 1,
    fitScale = 1,
    tx = 0,
    ty = 0,
    drag = null,
    query = '',
    editing = null,
    suppressClick = false,
    markingKeys = false,
    pendingKey = false;
  const big = (n) => n.kind !== 'normal';
  function el(tag, attrs = {}, parent) {
    const e = document.createElementNS(ns, tag);
    Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
    if (parent) parent.append(e);
    return e;
  }
  function status(message) {
    $('status').textContent = message;
  }
  function decode(value) {
    return model.validate(
      JSON.parse(
        new TextDecoder().decode(
          Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
            c.charCodeAt(0),
          ),
        ),
      ),
    );
  }
  function encode() {
    return btoa(
      String.fromCharCode(...new TextEncoder().encode(JSON.stringify(model.payload(plan)))),
    )
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }
  function change(next) {
    history.push(model.clone(plan));
    if (history.length > 100) history.shift();
    plan = next;
    render();
    persist();
  }
  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(model.payload(plan)));
      status('已自动保存到当前浏览器');
    } catch {
      status('浏览器无法保存，请导出方案备份。');
    }
    if (location.hash.startsWith('#plan='))
      window.history.replaceState(null, '', location.pathname + location.search);
    window.dispatchEvent(new Event('atlas-change'));
  }
  function remove(id) {
    change(model.remove(plan, id));
  }
  function badgeScale() {
    document.querySelectorAll('.badge').forEach((g) => {
      const n = byId.get(g.dataset.id);
      g.setAttribute('transform', `translate(${n.x} ${n.y})`);
      g.firstElementChild.setAttribute('style', `font-size:${Math.min(138, 24 / scale)}px`);
    });
  }
  function transform() {
    view.setAttribute('transform', `translate(${tx} ${ty}) scale(${scale})`);
    badgeScale();
    $('zoom-level').textContent = Math.round((scale / fitScale) * 100) + '%';
  }
  function fit() {
    const box = svg.getBoundingClientRect(),
      xs = data.nodes.map((n) => n.x),
      ys = data.nodes.map((n) => n.y),
      minX = Math.min(...xs) - 220,
      maxX = Math.max(...xs) + 220,
      minY = Math.min(...ys) - 220,
      maxY = Math.max(...ys) + 220;
    scale = fitScale = Math.min(
      (box.width - 35) / (maxX - minX),
      (box.height - 125) / (maxY - minY),
    );
    tx = (box.width - (maxX + minX) * scale) / 2;
    ty = 85 + (box.height - 125 - (maxY + minY) * scale) / 2;
    transform();
  }
  function zoom(factor, x = svg.clientWidth / 2, y = svg.clientHeight / 2) {
    const next = Math.max(fitScale * 0.7, Math.min(fitScale * 14, scale * factor)),
      ratio = next / scale;
    tx = x - (x - tx) * ratio;
    ty = y - (y - ty) * ratio;
    scale = next;
    transform();
  }
  function focusNode(id) {
    const n = byId.get(id);
    scale = Math.max(fitScale * 4, scale);
    tx = svg.clientWidth / 2 - n.x * scale;
    ty = svg.clientHeight / 2 - n.y * scale;
    transform();
    elements.get(id).focus({ preventScroll: true });
  }
  function text(tag, value, parent, className) {
    const e = document.createElement(tag);
    e.textContent = value;
    if (className) e.className = className;
    parent.append(e);
    return e;
  }
  function tip(n, e) {
    const t = $('tooltip');
    t.replaceChildren();
    text('strong', n.name || '天赋', t);
    n.stats.forEach((s) => text('p', s, t));
    if (n.options) {
      const choice = plan.choices[n.id];
      text(
        'p',
        choice
          ? `已选第 ${choice} 项：${n.options[choice - 1]}`
          : `共 ${n.options.length} 个分支，点击选择`,
        t,
        'chosen-effect',
      );
    }
    text(
      'small',
      markingKeys && big(n)
        ? '点击添加或取消关键标记'
        : n.options
          ? '圈内数字 = 此天赋所选分支编号'
          : '点击选择 / 取消；没有分支的天赋不显示数字',
      t,
    );
    t.hidden = false;
    const box = svg.getBoundingClientRect(),
      r = elements.get(n.id).getBoundingClientRect(),
      x = e?.clientX ?? r.right,
      y = e?.clientY ?? r.top;
    t.style.left = Math.max(8, Math.min(x - box.left + 18, box.width - t.offsetWidth - 10)) + 'px';
    t.style.top = Math.max(8, Math.min(y - box.top + 15, box.height - t.offsetHeight - 10)) + 'px';
  }
  function button(label, aria, fn, className = 'move') {
    const b = document.createElement('button');
    b.textContent = label;
    b.setAttribute('aria-label', aria);
    b.title = aria;
    b.className = className;
    b.onclick = fn;
    return b;
  }
  function updateChoiceKey() {
    const marked = plan.selected.includes(editing) ? plan.keyNodes.includes(editing) : pendingKey;
    $('choice-key').textContent = marked ? '★ 取消关键标记' : '☆ 标记为关键大天赋';
    $('choice-key').setAttribute('aria-pressed', String(marked));
  }
  function openChoice(id, markOnChoose = false) {
    const n = byId.get(id);
    editing = id;
    pendingKey = markOnChoose;
    $('tooltip').hidden = true;
    $('choice-title').textContent = n.name;
    $('choice-description').textContent = n.stats.join('\n');
    $('choice-help').textContent = `共 ${n.options.length} 项，选择后编号显示在这个天赋的圆圈内。`;
    $('choice-options').replaceChildren();
    n.options.forEach((effect, i) => {
      const b = button(
        '',
        `第 ${i + 1} 项：${effect}`,
        () => {
          let next = model.choose(plan, id, i + 1);
          if (pendingKey && !next.keyNodes.includes(id)) next = model.toggleKey(next, id);
          change(next);
          $('choice-dialog').close();
        },
        'choice-option',
      );
      b.setAttribute('aria-pressed', String(plan.choices[id] === i + 1));
      text('span', String(i + 1), b, 'option-number');
      text('span', effect, b, 'option-effect');
      $('choice-options').append(b);
    });
    $('choice-remove').disabled = !plan.selected.includes(id);
    $('choice-source').href = n.source;
    updateChoiceKey();
    $('choice-dialog').showModal();
  }
  function markKey(id) {
    if (!big(byId.get(id))) {
      status('请点击大天赋来添加或取消关键标记。');
      return;
    }
    if (!plan.selected.includes(id)) {
      if (model.optionNode(id)) {
        openChoice(id, true);
        return;
      }
      change(model.toggleKey(model.toggle(plan, id), id));
      return;
    }
    change(model.toggleKey(plan, id));
  }
  function setMarkingKeys(value) {
    markingKeys = value;
    $('mark-key').setAttribute('aria-pressed', String(value));
    $('mark-key').textContent = value ? '✓ 完成标记' : '☆ 标记关键大天赋';
    svg.classList.toggle('marking-keys', value);
    $('key-help').textContent = value
      ? '点击大天赋添加或取消关键标记；未选择分支时会先打开分支选择。'
      : '开启标记后点击大天赋。这里只列出标记为关键的天赋。';
  }
  function activate(id) {
    if (markingKeys) markKey(id);
    else if (model.optionNode(id)) openChoice(id);
    else change(model.toggle(plan, id));
  }
  $('mark-key').onclick = () => setMarkingKeys(!markingKeys);
  $('choice-key').onclick = () => {
    if (plan.selected.includes(editing)) change(model.toggleKey(plan, editing));
    else pendingKey = !pendingKey;
    updateChoiceKey();
  };
  $('choice-close').onclick = () => $('choice-dialog').close();
  $('choice-remove').onclick = () => {
    remove(editing);
    $('choice-dialog').close();
  };
  $('choice-dialog').addEventListener('click', (e) => {
    if (e.target === $('choice-dialog')) {
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        e.target.close();
    }
  });
  data.edges.forEach((edge) =>
    links.push({ edge, element: el('path', { d: edge.d }, $('edges')) }),
  );
  data.nodes.forEach((n) => {
    const r = n.kind === 'keystone' ? 104 : n.kind === 'notable' ? 56 : 40,
      g = el(
        'g',
        {
          class: 'node ' + n.kind,
          transform: `translate(${n.x} ${n.y})`,
          tabindex: 0,
          role: 'button',
          'aria-label': n.name || '天赋',
          'aria-pressed': 'false',
          'data-id': n.id,
        },
        $('nodes'),
      );
    if (n.options) {
      g.setAttribute('aria-haspopup', 'dialog');
      g.setAttribute('aria-controls', 'choice-dialog');
    }
    el('circle', { r: r + 22, fill: 'transparent' }, g);
    el('circle', { r, class: 'ring' }, g);
    g.addEventListener('click', () => {
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      activate(n.id);
    });
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activate(n.id);
      }
    });
    g.addEventListener('pointerenter', (e) => {
      if (!drag && !$('choice-dialog').open) tip(n, e);
    });
    g.addEventListener('pointerleave', () => {
      $('tooltip').hidden = true;
    });
    g.addEventListener('focus', () => {
      if (!$('choice-dialog').open) tip(n);
    });
    g.addEventListener('blur', () => {
      $('tooltip').hidden = true;
    });
    elements.set(n.id, g);
  });
  function render() {
    const set = new Set(plan.selected),
      chosen = plan.selected.filter((id) => big(byId.get(id))),
      keys = new Set(plan.keyNodes);
    for (const [id, g] of elements) {
      g.classList.toggle('selected', set.has(id));
      g.classList.toggle('key', keys.has(id));
      g.setAttribute('aria-pressed', String(set.has(id)));
      const n = byId.get(id);
      g.setAttribute(
        'aria-label',
        n.name +
          (plan.choices[id] ? `，已选第 ${plan.choices[id]} 项` : '') +
          (keys.has(id) ? '，关键大天赋' : ''),
      );
    }
    links.forEach(({ edge, element }) =>
      element.classList.toggle('selected', set.has(edge.a) && set.has(edge.b)),
    );
    $('badges').replaceChildren();
    $('selection').replaceChildren();
    for (const id of chosen) {
      const n = byId.get(id),
        choice = plan.choices[id];
      if (choice) {
        const g = el(
          'g',
          { class: 'badge' + (keys.has(id) ? ' key' : ''), 'data-id': id },
          $('badges'),
        );
        el('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g).textContent =
          choice;
      }
      if (!keys.has(id)) continue;
      const li = document.createElement('li');
      text('span', choice ? String(choice) : n.options ? '?' : '✓', li, 'number');
      const info = document.createElement('div');
      info.className = 'selection-info';
      info.append(button(n.name, '定位 ' + n.name, () => focusNode(id), 'name'));
      text(
        'small',
        n.options
          ? choice
            ? `第 ${choice} / ${n.options.length} 项 · ${n.options[choice - 1]}`
            : '尚未选择分支'
          : n.stats.join('\n'),
        info,
      );
      li.append(info);
      if (n.options)
        li.append(
          button('修改', '修改 ' + n.name + ' 的分支', () => openChoice(id), 'edit-branch'),
        );
      li.append(
        button('☆', '取消 ' + n.name + ' 的关键标记', () => change(model.toggleKey(plan, id))),
      );
      $('selection').append(li);
    }
    $('empty').hidden = plan.keyNodes.length > 0;
    $('key-count').textContent = plan.keyNodes.length;
    $('count').textContent = chosen.length;
    $('undo').disabled = history.length === 0;
    $('clear').disabled = plan.selected.length === 0;
    badgeScale();
  }
  svg.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      $('tooltip').hidden = true;
      const b = svg.getBoundingClientRect();
      zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - b.left, e.clientY - b.top);
    },
    { passive: false },
  );
  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    suppressClick = false;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, tx, ty, moved: false };
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) {
      drag.moved = true;
      svg.setPointerCapture(e.pointerId);
      svg.classList.add('dragging');
      $('tooltip').hidden = true;
    }
    if (drag.moved) {
      tx = drag.tx + e.clientX - drag.x;
      ty = drag.ty + e.clientY - drag.y;
      transform();
    }
  });
  const end = (e) => {
    if (drag?.id !== e.pointerId) return;
    suppressClick = drag.moved;
    drag = null;
    svg.classList.remove('dragging');
    if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  $('zoom-in').onclick = () => zoom(1.3);
  $('zoom-out').onclick = () => zoom(1 / 1.3);
  $('fit').onclick = fit;
  $('undo').onclick = () => {
    if (history.length) {
      plan = history.pop();
      render();
      persist();
    }
  };
  $('clear').onclick = () => change(model.empty());
  $('search').oninput = (e) => {
    query = e.target.value.trim().toLowerCase();
    const matches = data.nodes.filter((n) =>
        (n.name + ' ' + n.stats.join(' ') + ' ' + (n.options || []).join(' '))
          .toLowerCase()
          .includes(query),
      ),
      ids = new Set(matches.map((n) => n.id));
    for (const [id, g] of elements) {
      g.classList.toggle('matched', !!query && ids.has(id));
      g.classList.toggle('dim', !!query && !ids.has(id));
    }
    $('results').replaceChildren();
    $('results').hidden = !query;
    if (query) {
      matches
        .slice(0, 40)
        .forEach((n) =>
          $('results').append(
            button(
              n.name + (n.options ? ` · ${n.options.length} 个分支` : ''),
              '定位 ' + n.name,
              () => focusNode(n.id),
              '',
            ),
          ),
        );
      if (!matches.length) $('results').textContent = '没有找到匹配的天赋';
    }
  };
  document.addEventListener('keydown', (e) => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement ||
      $('choice-dialog').open ||
      $('image-dialog').open
    )
      return;
    if (e.key === '/') {
      e.preventDefault();
      $('search').focus();
    }
    if (e.key === 'Escape') {
      $('tooltip').hidden = true;
      setMarkingKeys(false);
    }
  });
  $('share').onclick = async () => {
    const url = new URL('/atlas/editor/', location.origin);
    url.hash = 'plan=' + encode();
    if (url.protocol === 'file:') {
      status('请先将网页部署到网站，再复制可分享的网址。');
      return;
    }
    try {
      await navigator.clipboard.writeText(url.href);
      status('已复制链接，打开即可恢复所选分支。');
    } catch {
      window.prompt('复制下面的方案链接', url.href);
    }
  };
  $('export').onclick = () => {
    const url = URL.createObjectURL(
        new Blob([JSON.stringify(model.payload(plan), null, 2)], { type: 'application/json' }),
      ),
      a = document.createElement('a');
    a.href = url;
    a.download = 'poe2-atlas-branches.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status('已导出含分支编号的方案。');
  };
  const legacyNote = '已保留旧方案的已选天赋。旧数字是点击顺序，请重新选择各天赋的具体分支。';
  $('import').onclick = () => $('file').click();
  $('file').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      if (file.size > 100000) throw Error('文件过大，请选择导出的方案 JSON。');
      const raw = JSON.parse(await file.text()),
        result = model.validate(raw);
      change(result.plan);
      status(
        result.legacy
          ? legacyNote
          : raw.dataVersion === data.version
            ? '分支方案已导入。'
            : '已导入；来源版本不同，请核对分支效果。',
      );
    } catch (err) {
      status('导入失败：' + err.message);
    } finally {
      e.target.value = '';
    }
  };
  function loadHash() {
    const result = decode(location.hash.slice(6));
    plan = result.plan;
    return result.legacy ? legacyNote : '已打开链接中的分支方案，修改后会自动保存。';
  }
  let startup = '';
  try {
    if (location.hash.startsWith('#plan=')) startup = loadHash();
    else {
      const raw = localStorage.getItem(storageKey) || localStorage.getItem('poe2-atlas-order-v1');
      if (raw) {
        const result = model.validate(JSON.parse(raw));
        plan = result.plan;
        if (result.legacy) startup = legacyNote;
      }
    }
  } catch {
    startup = '无法读取已有方案，原数据未覆盖。可尝试导入备份。';
  }
  window.addEventListener('hashchange', () => {
    if (!location.hash.startsWith('#plan=')) return;
    try {
      const message = loadHash();
      history.length = 0;
      render();
      status(message);
    } catch {
      status('方案链接无效，已保留当前选择。');
    }
  });
  window.AtlasEditor = {
    get: () => model.payload(plan),
    load: (raw) => {
      plan = model.validate(raw).plan;
      history.length = 0;
      render();
    },
  };
  render();
  new ResizeObserver(fit).observe(svg);
  if (startup) status(startup);
})();
