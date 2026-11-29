(function (root) {
  'use strict';
  function create(data) {
    const nodes = new Map(data.nodes.map((n) => [n.id, n]));
    const empty = () => ({ selected: [], choices: {}, keyNodes: [] });
    const clone = (p) => ({
      selected: [...p.selected],
      choices: { ...p.choices },
      keyNodes: [...(p.keyNodes || [])],
    });
    const optionNode = (id) => !!nodes.get(id)?.options?.length;
    function validate(raw) {
      const legacy = raw?.format === 'poe2-atlas-order' && raw.version === 1;
      if (!legacy && (raw?.format !== 'poe2-atlas-branches' || raw.version !== 2))
        throw Error('不是受支持的天赋方案文件');
      const selected = raw.selected;
      if (
        !Array.isArray(selected) ||
        selected.length > nodes.size ||
        new Set(selected).size !== selected.length ||
        selected.some((id) => typeof id !== 'string' || !nodes.has(id))
      )
        throw Error('方案包含重复或未知天赋');
      const choices = legacy ? {} : raw.choices;
      if (!choices || Array.isArray(choices) || typeof choices !== 'object')
        throw Error('分支数据无效');
      for (const [id, value] of Object.entries(choices)) {
        if (
          !selected.includes(id) ||
          !optionNode(id) ||
          !Number.isInteger(value) ||
          value < 1 ||
          value > nodes.get(id).options.length
        )
          throw Error('方案包含无效的分支编号');
      }
      const keyNodes = legacy ? [] : raw.keyNodes === undefined ? [] : raw.keyNodes;
      if (
        !Array.isArray(keyNodes) ||
        keyNodes.length > nodes.size ||
        new Set(keyNodes).size !== keyNodes.length ||
        keyNodes.some(
          (id) => !selected.includes(id) || !nodes.has(id) || nodes.get(id).kind === 'normal',
        )
      )
        throw Error('关键标记必须对应已选的大天赋');
      return {
        plan: { selected: [...selected], choices: { ...choices }, keyNodes: [...keyNodes] },
        legacy,
      };
    }
    function choose(plan, id, value) {
      if (
        !optionNode(id) ||
        !Number.isInteger(value) ||
        value < 1 ||
        value > nodes.get(id).options.length
      )
        throw Error('分支编号超出范围');
      const next = clone(plan);
      if (!next.selected.includes(id)) next.selected.push(id);
      next.choices[id] = value;
      return next;
    }
    function remove(plan, id) {
      const next = clone(plan);
      next.selected = next.selected.filter((x) => x !== id);
      next.keyNodes = next.keyNodes.filter((x) => x !== id);
      delete next.choices[id];
      return next;
    }
    function toggleKey(plan, id) {
      if (!nodes.has(id) || nodes.get(id).kind === 'normal' || !plan.selected.includes(id))
        throw Error('请先选择一个大天赋');
      const next = clone(plan);
      next.keyNodes = next.keyNodes.includes(id)
        ? next.keyNodes.filter((x) => x !== id)
        : [...next.keyNodes, id];
      return next;
    }
    function toggle(plan, id) {
      if (!nodes.has(id)) throw Error('天赋不存在');
      if (optionNode(id)) throw Error('请先选择该天赋的具体分支');
      if (plan.selected.includes(id)) return remove(plan, id);
      const next = clone(plan);
      next.selected.push(id);
      return next;
    }
    const payload = (p) => ({
      format: 'poe2-atlas-branches',
      version: 2,
      dataVersion: data.version,
      ...clone(p),
    });
    return { empty, clone, validate, choose, remove, toggle, toggleKey, payload, optionNode };
  }
  root.AtlasPlan = { create };
})(typeof window === 'undefined' ? globalThis : window);
