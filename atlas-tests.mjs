import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import worker from './server/atlas-worker.ts';
import {
  archiveSchema,
  readLocalArchives,
  saveLocalArchives,
  readDirectoryGroups,
  LOCAL_ARCHIVES_KEY,
  archiveSearchText,
  parseBackup,
  backupPayload,
} from './src/lib/atlas-archives.ts';

const data = JSON.parse(
  readFileSync('public/atlas/data.js', 'utf8')
    .replace(/^window\.ATLAS_DATA\s*=\s*/, '')
    .replace(/;\s*$/, ''),
);
const ctx = {};
vm.createContext(ctx);
vm.runInContext(readFileSync('public/atlas/plan.js', 'utf8'), ctx);
const model = ctx.AtlasPlan.create(data);
vm.runInContext(readFileSync('public/atlas/image-export.js', 'utf8'), ctx);
const sample = () => ({
  id: 'atlas-test',
  title: '裂隙方案',
  league: '测试赛季',
  notes: '第二分支',
  directoryGroup: '裂隙',
  plan: {
    format: 'poe2-atlas-branches',
    version: 2,
    dataVersion: data.version,
    selected: ['20223'],
    choices: { 20223: 2 },
    keyNodes: ['20223'],
  },
});
function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync('schema.sql', 'utf8'));
  const DB = {
    prepare(sql) {
      const statement = db.prepare(sql);
      return {
        values: [],
        bind(...values) {
          this.values = values;
          return this;
        },
        async run() {
          const r = statement.run(...this.values);
          return { meta: { changes: r.changes } };
        },
        async first() {
          return statement.get(...this.values) ?? null;
        },
        async all() {
          return { results: statement.all(...this.values) };
        },
      };
    },
    async batch(items) {
      db.exec('BEGIN');
      try {
        const results = [];
        for (const item of items) results.push(await item.run());
        db.exec('COMMIT');
        return results;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
  const origin = 'https://poe2.page',
    env = {
      DB,
      ADMIN_PASSWORD: 'test-password',
      ASSETS: { fetch: async (req) => new Response(new URL(req.url).pathname) },
    };
  const request = (path, method = 'GET', body, cookie = '', source = origin) =>
    worker.fetch(
      new Request(origin + path, {
        method,
        headers: { origin: source, cookie, 'Content-Type': 'application/json' },
        body:
          body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      }),
      env,
    );
  return {
    db,
    env,
    request,
    login: async () => {
      const r = await request(
        '/atlas/login?next=/atlas/',
        'POST',
        'password=test-password&next=%2Fatlas%2F',
      );
      assert.equal(r.headers.get('location'), '/atlas/');
      return r.headers.get('set-cookie').split(';')[0];
    },
  };
}
test('atlas has canonical root routes; legacy URLs preserve archive queries when redirected', async () => {
  const { request, db } = setup();
  assert.equal(await (await request('/atlas/')).text(), '/index.html');
  assert.equal(await (await request('/atlas/editor/')).text(), '/atlas/index.html');
  assert.equal(await (await request('/atlas/app-v2.js?v=5')).text(), '/atlas/app-v2.js');
  assert.equal((await request('/atlas')).headers.get('location'), 'https://poe2.page/atlas/');
  assert.equal(
    (await request('/atlas/editor')).headers.get('location'),
    'https://poe2.page/atlas/editor/',
  );
  assert.equal((await request('/atlas-extra')).status, 404);
  const legacyIndex = await request('/atlas/index.html?scope=local&id=saved%20plan');
  assert.equal(legacyIndex.status, 308);
  assert.equal(
    legacyIndex.headers.get('location'),
    'https://poe2.page/atlas/editor/?scope=local&id=saved%20plan',
  );
  assert.equal((await request('/market/atlas')).status, 404);
  const legacyLogin = await request(
    '/atlas/login',
    'POST',
    'password=test-password&next=%2Fmarket%2Fatlas%2F',
  );
  assert.equal(legacyLogin.headers.get('location'), '/atlas/');
  const bad = await request(
    '/atlas/login',
    'POST',
    'password=test-password&next=https://evil.example',
  );
  assert.equal(bad.headers.get('location'), '/atlas/');
  db.close();
});
test('public atlas CRUD is authenticated, isolated and rejects stale updates', async () => {
  const { request, login, db } = setup();
  const path = '/atlas/api/atlas-archives';
  assert.deepEqual((await (await request(path)).json()).archives, []);
  assert.equal((await request(path, 'POST', sample())).status, 403);
  const cookie = await login();
  assert.equal((await request(path, 'POST', sample(), cookie, 'https://evil.example')).status, 403);
  const created = await request(path, 'POST', sample(), cookie);
  assert.equal(created.status, 200);
  const a = await created.json();
  assert.equal(a.plan.choices['20223'], 2);
  assert.deepEqual(a.plan.keyNodes, ['20223']);
  assert.equal((await request(path, 'POST', sample(), cookie)).status, 409);
  const edited = await request(
    path,
    'PUT',
    { ...a, plan: { ...a.plan, choices: { 20223: 3 } } },
    cookie,
  );
  assert.equal(edited.status, 200);
  assert.equal((await request(path, 'PUT', a, cookie)).status, 409);
  assert.equal((await request('/market/api/archives')).status, 404);
  assert.equal((await (await request(path)).json()).isAdmin, false);
  assert.equal((await request(path, 'PATCH', { id: a.id, title: '新名称' }, cookie)).status, 200);
  assert.equal((await (await request(path)).json()).archives[0].title, '新名称');
  assert.equal((await request(path, 'DELETE', { id: a.id })).status, 403);
  assert.equal((await request(path, 'DELETE', { id: a.id }, cookie)).status, 200);
  assert.equal((await (await request(path)).json()).archives.length, 0);
  db.close();
});
test('public groups, moves and ordering preserve branch payloads and use revisions', async () => {
  const { request, login, db } = setup(),
    cookie = await login();
  const path = '/atlas/api/atlas-archives';
  const config = await (await request('/atlas/api/atlas-directory-groups')).json();
  const groups = [...config.groups, { id: 'custom', name: '自定义' }];
  assert.equal(
    (await request('/atlas/api/atlas-directory-groups', 'PUT', { groups, revision: 0 }, cookie))
      .status,
    200,
  );
  assert.equal(
    (await request('/atlas/api/atlas-directory-groups', 'PUT', { groups, revision: 0 }, cookie))
      .status,
    409,
  );
  await request(path, 'POST', sample(), cookie);
  await request(path, 'POST', { ...sample(), id: 'second' }, cookie);
  assert.equal(
    (
      await request(
        path + '/move',
        'POST',
        { ids: ['atlas-test', 'second'], groupId: 'custom' },
        cookie,
      )
    ).status,
    200,
  );
  assert.equal(
    (await request(path + '/order', 'POST', { ids: ['second'], groupId: 'custom' }, cookie)).status,
    409,
  );
  assert.equal(
    (
      await request(
        path + '/order',
        'POST',
        { ids: ['second', 'atlas-test'], groupId: 'custom' },
        cookie,
      )
    ).status,
    200,
  );
  const all = (await (await request(path)).json()).archives;
  assert.equal(all.find((a) => a.id === 'second').sortOrder, 0);
  assert.equal(all[0].plan.choices['20223'], 2);
  db.close();
});
test('all branch payloads agree with planner; malformed nodes and choices rejected', () => {
  for (const n of data.nodes.filter((n) => n.options))
    for (let i = 1; i <= n.options.length; i++) {
      const plan = model.payload(model.choose(model.empty(), n.id, i));
      assert.ok(archiveSchema.safeParse({ ...sample(), plan }).success);
    }
  const a = sample();
  a.plan.choices['20223'] = 4;
  assert.equal(archiveSchema.safeParse(a).success, false);
  a.plan.choices = { 27588: 1 };
  assert.equal(archiveSchema.safeParse(a).success, false);
  a.plan.selected = ['__proto__'];
  assert.equal(archiveSchema.safeParse(a).success, false);
  assert.ok(archiveSearchText(sample()).includes('活力献祭'));
});
test('local archives stay separate, reject corrupt storage without overwriting, and preserve multiple plans', () => {
  const memory = new Map([['poe2-local-archives-v1', 'market-untouched']]);
  globalThis.localStorage = {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, v),
  };
  saveLocalArchives([sample()]);
  saveLocalArchives([
    { ...sample(), id: 'another', plan: { ...sample().plan, choices: { 20223: 3 } } },
  ]);
  assert.equal(readLocalArchives().length, 2);
  assert.equal(readLocalArchives().find((a) => a.id === 'atlas-test').plan.choices['20223'], 2);
  assert.equal(memory.get('poe2-local-archives-v1'), 'market-untouched');
  assert.equal(readDirectoryGroups()[0].name, '通用刷图');
  memory.set(LOCAL_ARCHIVES_KEY, '{bad');
  assert.throws(() => saveLocalArchives([sample()]));
  assert.equal(memory.get(LOCAL_ARCHIVES_KEY), '{bad');
  delete globalThis.localStorage;
});
test('archive backups retain named plans and branch values and reject malformed input', () => {
  const original = [
    sample(),
    {
      ...sample(),
      id: 'another',
      title: '第三分支',
      plan: { ...sample().plan, choices: { 20223: 3 } },
    },
  ];
  const roundTrip = parseBackup(JSON.parse(JSON.stringify(backupPayload(original))));
  assert.deepEqual(
    roundTrip.map((a) => [a.title, a.plan.choices['20223'], a.plan.keyNodes]),
    [
      ['裂隙方案', 2, ['20223']],
      ['第三分支', 3, ['20223']],
    ],
  );
  assert.throws(() =>
    parseBackup({ format: 'poe2-trade-archive', version: 1, archives: original }),
  );
  assert.throws(() =>
    parseBackup({
      format: 'poe2-atlas-archives',
      version: 1,
      archives: [{ ...sample(), plan: { ...sample().plan, choices: { 20223: 999 } } }],
    }),
  );
});
test('key markers survive plan edits and removal only clears the matching marker', () => {
  let p = model.choose(model.empty(), '20223', 2);
  p = model.toggleKey(p, '20223');
  const saved = model.clone(p);
  p = model.choose(p, '20223', 3);
  assert.deepEqual([...p.keyNodes], ['20223']);
  assert.equal(saved.choices['20223'], 2);
  const unmarked = model.toggleKey(p, '20223');
  assert.deepEqual([...unmarked.keyNodes], []);
  assert.equal(unmarked.choices['20223'], 3);
  assert.ok(unmarked.selected.includes('20223'));
  const restored = model.validate(JSON.parse(JSON.stringify(model.payload(p)))).plan;
  assert.deepEqual([...restored.keyNodes], ['20223']);
  const removed = model.remove(p, '20223');
  assert.equal(removed.keyNodes.length, 0);
  assert.equal(removed.selected.length, 0);
  assert.equal(removed.choices['20223'], undefined);
});
test('legacy plans default to no markers; invalid, small and unselected markers are rejected everywhere', () => {
  const legacy = sample();
  delete legacy.plan.keyNodes;
  assert.deepEqual(archiveSchema.parse(legacy).plan.keyNodes, []);
  assert.deepEqual([...model.validate(legacy.plan).plan.keyNodes], []);
  const small = data.nodes.find((n) => n.kind === 'normal').id;
  for (const keyNodes of [null, ['missing'], ['20223', '20223'], [small]]) {
    const plan = { ...legacy.plan, selected: ['20223', small], keyNodes };
    assert.equal(archiveSchema.safeParse({ ...legacy, plan }).success, false);
    assert.throws(() => model.validate(plan));
  }
  assert.throws(() => model.toggleKey(model.empty(), '20223'));
  assert.throws(() => model.toggleKey(model.toggle(model.empty(), small), small));
});

test('mobile image exports marked seasonal trees above the full main tree without changing the plan', () => {
  let plan = model.empty();
  for (const node of data.nodes.filter((n) => n.options))
    plan = model.choose(plan, node.id, node.id === '379' ? 6 : 1);
  plan = model.choose(plan, '20680', 2);
  plan = model.toggleKey(plan, '379');
  plan = model.toggleKey(plan, '20680');
  const payload = model.payload(plan),
    before = JSON.stringify(payload),
    result = ctx.AtlasImage.render(data, payload);
  assert.equal(JSON.stringify(payload), before);
  assert.deepEqual(
    Array.from(result.sections, (s) => s.kind),
    ['season', 'main'],
  );
  assert.equal(result.sections[0].label, '赛季天赋 · 远征');
  assert.equal(result.sections[0].nodeIds.length, 25);
  assert.equal(result.sections[1].nodeIds.length, 337);
  assert.equal(new Set(result.sections.flatMap((s) => Array.from(s.nodeIds))).size, 362);
  assert.equal((result.svg.match(/data-choice-for=/g) || []).length, 33);
  assert.match(result.svg, /<text data-choice-for="379"[^>]*>6<\/text>/);
  assert.match(result.svg, /<text data-choice-for="20680"[^>]*>2<\/text>/);
  assert.match(result.svg, /<circle data-node-id="379"[^>]*fill="#ead06d"/);
  assert.match(result.svg, /<circle data-node-id="182"[^>]*r="104"[^>]*fill="#494943"/);
  assert.doesNotMatch(result.svg, /xinfei|手机长图预览|圈内数字|玩法天赋|仅展示|完整布局|方案：/);
  const mainSet = new Set(result.sections[1].nodeIds);
  for (const edge of data.edges.filter((e) => mainSet.has(e.a) && mainSet.has(e.b)))
    assert.ok(result.svg.includes(`d="${edge.d}"`));
  for (const section of result.sections) {
    assert.ok(section.y + section.height < result.height);
    for (const node of data.nodes.filter((n) => section.nodeIds.includes(n.id))) {
      const r = node.kind === 'keystone' ? 104 : node.kind === 'notable' ? 56 : 40;
      assert.ok(
        node.x - r > section.bounds.left &&
          node.x + r < section.bounds.right &&
          node.y - r > section.bounds.top &&
          node.y + r < section.bounds.bottom,
      );
    }
  }
});

test('seasonal inclusion follows key markers, including non-branch notables, and empty plans still show the main tree', () => {
  let plan = model.choose(model.empty(), '379', 6);
  const unmarked = ctx.AtlasImage.render(data, model.payload(plan));
  assert.equal(unmarked.sections.length, 1);
  assert.equal(unmarked.sections[0].kind, 'main');
  plan = model.toggleKey(plan, '379');
  const included = ctx.AtlasImage.render(data, model.payload(plan));
  const notable = data.nodes.find(
    (n) => included.sections[0].nodeIds.includes(n.id) && n.kind === 'notable' && !n.options,
  );
  plan = model.toggleKey(plan, '379');
  plan = model.toggleKey(model.toggle(plan, notable.id), notable.id);
  assert.equal(ctx.AtlasImage.render(data, model.payload(plan)).sections.length, 2);
  const empty = ctx.AtlasImage.render(data, model.payload(model.empty()));
  assert.equal(empty.sections.length, 1);
  assert.equal(empty.sections[0].nodeIds.length, 337);
  assert.doesNotMatch(empty.svg, /data-choice-for=/);
});

test('all seasonal trees fit the mobile export and large images stay within the canvas pixel budget', () => {
  let plan = model.empty();
  for (const node of data.nodes.filter((n) => n.options))
    plan = model.toggleKey(model.choose(plan, node.id, node.options.length), node.id);
  const result = ctx.AtlasImage.render(data, model.payload(plan));
  assert.equal(result.sections.length, 7);
  assert.equal(result.sections.at(-1).kind, 'main');
  const ids = result.sections.flatMap((s) => Array.from(s.nodeIds));
  assert.equal(ids.length, 537);
  assert.equal(new Set(ids).size, 537);
  const pixels = ctx.AtlasImage.pixelSize(result.width, result.height);
  assert.ok(
    pixels.height <= 16384 && pixels.width * pixels.height <= 16000000 && pixels.width >= 1080,
  );
  for (let i = 1; i < result.sections.length; i++)
    assert.ok(result.sections[i].y > result.sections[i - 1].y + result.sections[i - 1].height);
});

test('preview environment adds noindex headers and wrangler.json isolates preview worker, routes and D1', async () => {
  const { db, env: testEnv } = setup();
  const res = await worker.fetch(new Request('https://preview.poe2.page/atlas/api/atlas-archives'), {
    ...testEnv,
    APP_ENV: 'preview',
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(res.headers.get('x-poe2-environment'), 'preview');
  db.close();

  const cfg = JSON.parse(readFileSync(new URL('./wrangler.json', import.meta.url), 'utf8'));
  assert.equal(cfg.preview_urls, false);
  assert.ok(cfg.env?.preview, 'env.preview must exist');
  assert.notEqual(cfg.env.preview.name, cfg.name);
  assert.equal(cfg.env.preview.vars.APP_ENV, 'preview');
  assert.notEqual(cfg.env.preview.d1_databases[0].database_name, cfg.d1_databases[0].database_name);
  assert.notEqual(cfg.env.preview.d1_databases[0].database_id, cfg.d1_databases[0].database_id);
  assert.ok(cfg.env.preview.routes.every((r) => r.pattern.startsWith('preview.poe2.page/')));
});

test('route patterns match query strings on bare /atlas and worker rejects similar-prefix illegal paths', async () => {
  const { request, db } = setup();
  const bareQuery = await request('/atlas?source=bookmark&x=1');
  assert.equal(bareQuery.status, 308);
  assert.equal(bareQuery.headers.get('location'), 'https://poe2.page/atlas/?source=bookmark&x=1');

  const jsQuery = await request('/atlas/app-v2.js?v=99');
  assert.equal(jsQuery.status, 200);
  assert.equal(await jsQuery.text(), '/atlas/app-v2.js');

  const cssQuery = await request('/atlas/style.css?v=2');
  assert.equal(cssQuery.status, 200);
  assert.equal(await cssQuery.text(), '/atlas/style.css');

  for (const illegal of ['/atlas-extra', '/atlas2', '/atlas.html', '/atlas_backup']) {
    assert.equal((await request(illegal)).status, 404, illegal);
    assert.equal((await request(illegal + '?a=1')).status, 404, illegal + '?a=1');
  }
  db.close();

  const cfg = JSON.parse(readFileSync(new URL('./wrangler.json', import.meta.url), 'utf8'));
  for (const list of [cfg.routes, cfg.env.preview.routes]) {
    assert.ok(list.length > 0);
    for (const r of list) {
      assert.ok(r.pattern.endsWith('*'), `route must end with * to match query strings: ${r.pattern}`);
      assert.ok(!r.pattern.includes('?'), `route must not contain ?: ${r.pattern}`);
    }
  }
});

test('MIGRATION_READ_ONLY blocks atlas writes with 503 while keeping reads open during cutover', async () => {
  const { db, env: testEnv } = setup();
  const roEnv = { ...testEnv, MIGRATION_READ_ONLY: '1' };
  const getRes = await worker.fetch(new Request('https://poe2.page/atlas/api/atlas-archives'), roEnv);
  assert.equal(getRes.status, 200);
  const postRes = await worker.fetch(
    new Request('https://poe2.page/atlas/api/atlas-archives', {
      method: 'POST',
      headers: { origin: 'https://poe2.page', 'Content-Type': 'application/json' },
      body: '{}',
    }),
    roEnv,
  );
  assert.equal(postRes.status, 503);
  assert.equal(postRes.headers.get('x-poe2-tools-write-frozen'), '1');
  assert.equal((await postRes.json()).code, 'MIGRATION_READ_ONLY');
  db.close();
});
