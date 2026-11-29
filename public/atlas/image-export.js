(function (root) {
  'use strict';
  const WIDTH = 1080;
  const escape = (value) =>
    String(value).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c],
    );
  const radius = (node) => (node.kind === 'keystone' ? 104 : node.kind === 'notable' ? 56 : 40);
  // Stable node IDs identify the disconnected seasonal trees; coordinates remain untouched.
  const seasonNames = {
    20223: '驱灵',
    21420: '迷雾',
    4871: '裂隙',
    35469: '深渊',
    379: '远征',
    6151: '瓦尔',
  };

  function components(data) {
    const byId = new Map(data.nodes.map((node) => [node.id, node]));
    const adjacent = new Map(data.nodes.map((node) => [node.id, []]));
    for (const edge of data.edges) {
      adjacent.get(edge.a).push(edge.b);
      adjacent.get(edge.b).push(edge.a);
    }
    const visited = new Set(),
      groups = [];
    for (const node of data.nodes) {
      if (visited.has(node.id)) continue;
      const queue = [node.id],
        nodes = [];
      visited.add(node.id);
      while (queue.length) {
        const id = queue.pop();
        nodes.push(byId.get(id));
        for (const next of adjacent.get(id))
          if (!visited.has(next)) {
            visited.add(next);
            queue.push(next);
          }
      }
      const ids = new Set(nodes.map((n) => n.id));
      groups.push({ nodes, edges: data.edges.filter((e) => ids.has(e.a) && ids.has(e.b)) });
    }
    return groups.sort((a, b) => b.nodes.length - a.nodes.length);
  }

  function bounds(nodes) {
    return {
      left: Math.min(...nodes.map((n) => n.x - radius(n))) - 60,
      top: Math.min(...nodes.map((n) => n.y - radius(n))) - 60,
      right: Math.max(...nodes.map((n) => n.x + radius(n))) + 60,
      bottom: Math.max(...nodes.map((n) => n.y + radius(n))) + 60,
    };
  }

  // CJK text takes a full em; a conservative estimate keeps summaries inside the image.
  function wrap(value, size, width) {
    const lines = [];
    for (const paragraph of String(value).split('\n')) {
      let line = '',
        used = 0;
      for (const char of paragraph) {
        const advance = (char.codePointAt(0) > 255 ? 1 : 0.65) * size;
        if (used + advance > width && line) {
          lines.push(line);
          line = '';
          used = 0;
        }
        line += char;
        used += advance;
      }
      if (line) lines.push(line);
    }
    return lines;
  }

  function render(data, raw) {
    const plan = root.AtlasPlan.create(data).validate(raw).plan;
    const keys = new Set(plan.keyNodes),
      selected = new Set(plan.selected),
      groups = components(data);
    const main = groups[0];
    if (!main) throw Error('没有可导出的天赋数据');
    const seasons = groups
      .slice(1)
      .filter((g) => g.nodes.some((n) => keys.has(n.id)))
      .sort(
        (a, b) =>
          Math.min(...a.nodes.map((n) => n.y)) - Math.min(...b.nodes.map((n) => n.y)) ||
          Math.min(...a.nodes.map((n) => n.x)) - Math.min(...b.nodes.map((n) => n.x)),
      );
    const parts = [],
      sections = [];
    const text = (x, y, value, size = 28, fill = '#d8d3c7', weight = 400, anchor = 'start') =>
      parts.push(
        `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Microsoft YaHei,Arial,sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}">${escape(value)}</text>`,
      );
    let y = 48;
    for (const group of [...seasons, main]) {
      const isMain = group === main;
      const name = Object.entries(seasonNames).find(([id]) =>
        group.nodes.some((n) => n.id === id),
      )?.[1];
      const label = isMain ? '主天赋树' : '赛季天赋' + (name ? ' · ' + name : '');
      text(48, y + 32, label, 32, '#ded8c8', 600);
      y += 58;
      const b = bounds(group.nodes),
        width = isMain ? 1010 : 700,
        x = (WIDTH - width) / 2;
      const scale = width / (b.right - b.left),
        height = (b.bottom - b.top) * scale;
      sections.push({
        kind: isMain ? 'main' : 'season',
        label,
        nodeIds: group.nodes.map((n) => n.id),
        x,
        y,
        width,
        height,
        bounds: b,
      });
      parts.push(
        `<g transform="translate(${x} ${y}) scale(${scale}) translate(${-b.left} ${-b.top})">`,
      );
      for (const edge of group.edges) {
        const active = selected.has(edge.a) && selected.has(edge.b);
        parts.push(
          `<path d="${escape(edge.d)}" fill="none" stroke="${active ? '#b59e65' : '#717372'}" stroke-width="${active ? 22 : 16}"/>`,
        );
      }
      for (const node of group.nodes) {
        const marked = keys.has(node.id),
          normal = node.kind === 'normal',
          gold = marked || (normal && selected.has(node.id));
        parts.push(
          `<circle data-node-id="${escape(node.id)}" cx="${node.x}" cy="${node.y}" r="${radius(node)}" fill="${gold ? '#ead06d' : normal ? '#797c7d' : '#494943'}" stroke="${gold ? '#ffedaa' : normal ? '#969991' : '#cd8f3b'}" stroke-width="${normal ? 6 : 11}"/>`,
        );
        const choice = plan.choices[node.id];
        if (choice)
          parts.push(
            `<text data-choice-for="${escape(node.id)}" x="${node.x}" y="${node.y}" text-anchor="middle" dominant-baseline="central" fill="${marked ? '#231e0e' : '#ead8a7'}" font-family="Arial,Microsoft YaHei,sans-serif" font-size="138" font-weight="700">${choice}</text>`,
          );
      }
      parts.push('</g>');
      y += Math.ceil(height) + 24;
      for (const node of group.nodes.filter((n) => keys.has(n.id))) {
        const choice = plan.choices[node.id];
        const lines = wrap(choice ? node.options[choice - 1] : node.stats.join('\n'), 26, 880);
        const boxHeight = 62 + lines.length * 36;
        parts.push(
          `<rect x="48" y="${y}" width="984" height="${boxHeight}" rx="5" fill="#292c2b" stroke="#4e4b39"/>`,
        );
        parts.push(`<circle cx="81" cy="${y + 31}" r="17" fill="#ead06d" stroke="#ffedaa"/>`);
        text(81, y + 40, choice || '✓', 25, '#231e0e', 700, 'middle');
        text(113, y + 41, node.name + (choice ? ` · 第 ${choice} 项` : ''), 28, '#e7d392', 600);
        lines.forEach((line, i) => text(113, y + 78 + i * 36, line, 26, '#b5b9af'));
        y += boxHeight + 12;
      }
      if (!isMain) {
        y += 20;
        parts.push(`<path d="M48 ${y}H1032" stroke="#44443c"/>`);
        y += 30;
      }
    }
    const height = Math.ceil(y + 24);
    return {
      width: WIDTH,
      height,
      sections,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}"><rect width="${WIDTH}" height="${height}" fill="#222426"/>${parts.join('\n')}</svg>`,
    };
  }

  function pixelSize(width, height) {
    // Keep even a plan with every seasonal tree within mobile canvas memory limits.
    const scale = Math.min(2, 16384 / height, Math.sqrt(16000000 / (width * height)));
    return { width: Math.floor(width * scale), height: Math.floor(height * scale) };
  }

  async function png(result) {
    const size = pixelSize(result.width, result.height),
      canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const url = URL.createObjectURL(
      new Blob([result.svg], { type: 'image/svg+xml;charset=utf-8' }),
    );
    try {
      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(Error('图片渲染失败，请重试'));
        image.src = url;
      });
      const context = canvas.getContext('2d');
      if (!context) throw Error('此浏览器无法生成图片，请换一个浏览器重试');
      context.drawImage(image, 0, 0, size.width, size.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw Error('图片生成失败，请重试');
      return { blob, ...size };
    } finally {
      URL.revokeObjectURL(url);
      canvas.width = canvas.height = 1;
    }
  }

  root.AtlasImage = { render, pixelSize, png };
})(typeof window === 'undefined' ? globalThis : window);
