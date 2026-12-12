/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-12
 */

'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const { compileFunction } = require('node:vm');

const root = resolve(__dirname, '../..');
const server = 'server/server/app/';
const baseline = '911d0cec05a9854057b6d7061e3e21c720da7145';
const localRequire = createRequire(resolve(root, 'server/server/package.json'));
const Sequelize = localRequire('sequelize');
const simulated = process.argv.includes('--simulate');
const runs = Number(process.env.BENCH_RUNS || (simulated ? 5 : 15));
assert(Number.isInteger(runs) && runs > 0 && runs <= 100);

/** 固定版本仅从本地 Git 读取，依赖按当前安装解析，不修改工作区。 */
function load(kind, old, name = 'frontend') {
  const file = server + kind + '/uied/' + name + '.js';
  const filename = resolve(root, file);
  if (!old) return require(filename);
  const source = execFileSync('git', ['show', baseline + ':' + file], { cwd: root, encoding: 'utf8' });
  const mod = { exports: {} };
  compileFunction(source, ['module', 'require'], { filename })(mod, createRequire(filename));
  return mod.exports;
}

/** 公开配置删减前后逐字段对照，保留历史缺省值及运营覆盖。 */
async function checkSettings() {
  const fc = localRequire('fast-check');
  const services = [true, false].map(old => {
    const Setting = load('service', old, 'setting');
    const service = new Setting({ app: {} });
    service.getPublicAuthConfig = service.getSiteInfo = async () => ({});
    return service;
  });
  const input = fc.record({
    homepageConfig: fc.record({ heroBannerEnabled: fc.boolean(), dailyNewDefaultDays: fc.integer() }),
    searchConfig: fc.record({ enabled: fc.boolean(), resultsPerPage: fc.nat() }),
    hotArticlesConfig: fc.record({ defaultTagId: fc.nat(), pageSize: fc.nat() }),
    articleConfig: fc.record({ enabled: fc.boolean() }),
    exitModalConfig: fc.record({ countdown: fc.nat(), title: fc.string() }),
    paymentConfig: fc.record({ enabled: fc.boolean() }),
  }, { requiredKeys: [] });
  await fc.assert(fc.asyncProperty(input, async data => {
    const [before, after] = await Promise.all(services.map(service => {
      service.getMany = async () => structuredClone(data);
      return service.getPublicSettings();
    }));
    assert.deepEqual(after, before);
  }), { seed: 20261212, numRuns: 100, examples: [[{}]] });
  console.log('公开配置对照通过 100 组，seed=20261212');
}

/** 仅使用本机 Docker socket，禁用远端上下文和自动拉取。 */
function docker(...args) {
  const socket = process.platform === 'darwin'
    ? 'unix://' + process.env.HOME + '/.docker/run/docker.sock' : 'unix:///var/run/docker.sock';
  return execFileSync('docker', ['--host', socket, ...args], { encoding: 'utf8' }).trim();
}

/** 新容器只在回环地址开放随机端口。没有宿主挂载，也不读取项目数据库配置。 */
async function withMysql(run) {
  const password = randomBytes(20).toString('hex');
  const id = docker('run', '--pull=never', '--rm', '-d', '--tmpfs', '/var/lib/mysql',
    '-e', 'MYSQL_ROOT_PASSWORD=' + password, '-e', 'MYSQL_DATABASE=fixture',
    '-p', '127.0.0.1::3306', 'mysql:8.0');
  let db;
  try {
    const binding = docker('port', id, '3306/tcp');
    assert.match(binding, /^127\.0\.0\.1:\d+$/);
    db = new Sequelize('fixture', 'root', password, {
      host: '127.0.0.1', port: Number(binding.split(':')[1]), dialect: 'mysql', logging: false,
    });
    for (let attempt = 0; ; attempt++) {
      try {
        await db.authenticate();
        break;
      } catch (error) {
        if (attempt >= 60) throw error;
        await wait(500);
      }
    }
    console.log('MySQL', await db.databaseVersion());
    await run(db);
  } finally {
    try { await db?.close(); } finally { docker('stop', '-t', '2', id); }
  }
}

/** 建立最小旧版结构，真实服务首次补列。站点一半直接命中，一半只通过关联命中。 */
async function seed(db, size) {
  const definitions = {
    page: 'id INT PRIMARY KEY, slug VARCHAR(20), is_delete INT, search_enabled INT, hot_search_tags TEXT, show_hot_recommendations INT',
    category: 'id INT PRIMARY KEY, name TEXT, slug VARCHAR(40), parent_id INT, sort INT, icon TEXT, color TEXT, description TEXT, is_delete INT, is_show INT, INDEX(parent_id)',
    page_category: 'page_id INT, category_id INT, sort INT, is_delete INT, INDEX(page_id)',
    website: 'id INT PRIMARY KEY, name TEXT, description TEXT, url TEXT, icon_url TEXT, category_id INT, is_hot INT, is_featured INT, is_new INT, is_pinned INT, tags TEXT, sort INT, create_time INT, status VARCHAR(12), is_delete INT, INDEX(category_id)',
  };
  for (const [table, columns] of Object.entries(definitions)) {
    await db.query('CREATE TABLE uied_' + table + ' (' + columns + ')');
  }
  const Service = load('service', false);
  const service = new Service({ app: { model: db, Sequelize }, logger: console });
  await service.ensurePageShowBannerColumn();
  await service.ensureWebsiteCategoryTable();
  await db.query("INSERT INTO uied_page (id, slug, is_delete) VALUES (1,'ai',0),(2,'empty',0)");
  const ids = Array.from({ length: size }, (_, i) => i + 1);
  await db.query('INSERT INTO uied_page_category VALUES ?', { replacements: [ids.map(i => [1, i, i, 0])] });
  await db.query('INSERT INTO uied_category VALUES ?', { replacements: [ids.flatMap(i => [
    [i, '主分类', 'p' + i, 0, i, '', '', '', 0, 1],
    [i + size, '子分类', 'c' + i, i, 1, '', '', '', 0, 1],
  ])] });
  await db.query('INSERT INTO uied_website VALUES ?', { replacements: [ids.map(i =>
    [i, '站点' + i, '简介', 'https://example.test', '', i % 2 ? i : 0, 0, 0, 0, 0, '[]', 0, i, 'active', 0])] });
  await db.query('INSERT INTO uied_website_category (website_id, category_id) VALUES ?',
    { replacements: [ids.map(i => [i, i + size])] });
}

/** 模拟模式只测真实服务的数据查询路径，每次查询增加约一毫秒等待。 */
function simulate(size) {
  const parents = Array.from({ length: size }, (_, i) => ({ id: i + 1 }));
  const websites = parents.map(({ id }) => ({ id, categoryId: id % 2 ? id : 0, createdAt: id })).reverse();
  /** 同时支持旧版单个父分类查询与新版批量筛选。 */
  return async function query(sql, { replacements }) {
    await wait(1);
    if (sql.includes('AS mainId')) return parents.map(({ id }) => ({ mainId: id, childId: id + size }));
    if (sql.includes('FROM uied_page WHERE')) return [{ id: 1, slug: 'ai' }];
    if (sql.includes('JOIN uied_page_category')) return parents;
    if (sql.includes('FROM uied_category')) {
      return [replacements[0]].flat().map(parentId => ({ id: parentId + size, parentId }));
    }
    if (sql.includes('COUNT(*)')) return [{ total: size }];
    if (sql.includes('FROM uied_website w')) return websites;
    if (sql.includes('FROM uied_website_category')) {
      return parents.map(({ id }) => ({ websiteId: id, categoryId: id + size }));
    }
    throw new Error(sql);
  };
}

/** 同一套控制器、服务生命周期和序列化方式，每次创建新的请求上下文。 */
function endpoint(old, query, newest = false) {
  const Service = load('service', old);
  const Controller = load('controller', old);
  let count = 0;
  const app = { Sequelize, model: {
    /** 统计服务发起的 SQL，包括建表、检查与失败的重复加列。 */
    query(...args) {
      count++;
      return query(...args);
    },
  } };
  /** 执行一次完整的控制器调用，排序开关使用固定值。 */
  return async function handle(slug, method) {
    count = 0;
    const ctx = { app, logger: console, params: { slug }, service: { uied: {} }, set() {} };
    const service = new Service(ctx);
    service.getSortZeroNewFirstEnabled = async () => newest;
    if (simulated) {
      service.ensurePageShowBannerColumn = async () => {};
      service.ensureWebsiteCategoryTable = async () => {};
    }
    ctx.service.uied.frontend = service;
    await new Controller(ctx)[method]();
    return { status: ctx.status || 200, body: ctx.body, count };
  };
}

/** 在临时库生成可见性、旧分类、交叉归属和排序组合，校验真实 SQL 的结果。 */
async function checkScopes(db, size) {
  const fc = localRequire('fast-check');
  const query = db.query.bind(db);
  const old = endpoint(true, query);
  const current = endpoint(false, query);
  const newest = endpoint(false, query, true);
  const flags = fc.record({
    main: fc.constantFrom('ok', 'hidden', 'deleted', 'unlinked'),
    child: fc.constantFrom('ok', 'hidden', 'deleted'),
    published: fc.constantFrom(null, '', 'normal', 'active', 'draft', 'failed'),
    deleted: fc.boolean(), linked: fc.boolean(), weight: fc.integer({ min: 0, max: 2 }),
    pinned: fc.boolean(), hot: fc.boolean(), featured: fc.boolean(),
  });
  // 两个旧分类各自占用一个唯一 slug，第三个子分类移入第一个主分类。
  await db.query("UPDATE uied_category SET slug='design-font' WHERE id=2");
  await db.query("UPDATE uied_category SET slug='design-color-tools' WHERE id=?", { replacements: [size + 4] });
  await db.query('UPDATE uied_category SET parent_id=1 WHERE id=?', { replacements: [size + 3] });
  await db.query('UPDATE uied_website SET category_id=1, create_time=100-id');
  await fc.assert(fc.asyncProperty(fc.array(flags, { minLength: size, maxLength: size }), async rows => {
    /** 只用生成的整数主键设置各行的不同状态。 */
    function update(table, key, columns) {
      const expressions = Object.entries(columns).map(([name, value]) =>
        name + '=CASE ' + key + rows.map((row, i) =>
          ' WHEN ' + (i + 1) + ' THEN ' + db.escape(value(row))).join(' ') + ' ELSE ' + name + ' END');
      return db.query('UPDATE uied_' + table + ' SET ' + expressions.join(','));
    }
    await update('category', 'id', { is_show: r => r.main !== 'hidden', is_delete: r => r.main === 'deleted' });
    await update('category', '(id-' + size + ')', { is_show: r => r.child !== 'hidden', is_delete: r => r.child === 'deleted' });
    await update('page_category', 'category_id', { is_delete: r => r.main === 'unlinked' });
    await update('website_category', 'website_id', { is_delete: r => !r.linked });
    await update('website', 'id', {
      is_delete: r => r.deleted, status: r => r.published, sort: r => r.weight,
      is_pinned: r => r.pinned, is_hot: r => r.hot, is_featured: r => r.featured,
    });
    const page = (await current('ai', 'pageFullData')).body;
    assert.deepEqual(page, (await old('ai', 'pageFullData')).body);
    assert.deepEqual((await current('ai', 'pageStats')).body, page.stats);
    const sorted = (await newest('ai', 'pageFullData')).body;
    for (const group of sorted.categories) {
      const expected = page.categories.find(c => c.id === group.id).websites.slice();
      expected.sort((a, b) => b.isPinned - a.isPinned || b.isHot - a.isHot || b.isFeatured - a.isFeatured
        || a.sortOrder - b.sortOrder || (a.sortOrder === 0 && b.createdAt - a.createdAt) || b.id - a.id);
      assert.deepEqual(group.websites, expected);
    }
  }), { seed: 20261212, numRuns: 64 });
  console.log('真实 MySQL 分类、统计与零排序对照通过 64 组，seed=20261212');
}

/** 使用最近秩分位数，保留原始样本供复核。 */
function summary(samples) {
  const times = samples.map(row => row.ms).sort((a, b) => a - b);
  assert.equal(new Set(samples.map(row => row.count)).size, 1);
  return { sql: samples[0].count, p50: times[Math.ceil(times.length / 2) - 1],
    p95: times[Math.ceil(times.length * 0.95) - 1], ms: times };
}

/** 在同一份数据上交替测量新旧接口，每轮逐字段校验结果。 */
async function measure(size, db) {
  if (db) await seed(db, size);
  const query = db ? db.query.bind(db) : simulate(size);
  const routes = [endpoint(true, query), endpoint(false, query)];
  const http = createServer(async (req, res) => {
    try {
      const [, version, slug, method] = req.url.split('/');
      const result = await routes[version](slug, method);
      res.writeHead(result.status, { 'X-Queries': result.count, 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result.body));
    } catch (error) {
      res.writeHead(500).end(JSON.stringify(String(error)));
    }
  });
  if (db) {
    http.listen(0, '127.0.0.1');
    await once(http, 'listening');
  }
  /** 真库计时到 HTTP 响应体完成解析，模拟计时到控制器返回。 */
  async function request(version, method, slug = 'ai') {
    const start = performance.now();
    let result;
    if (db) {
      const url = ['http://127.0.0.1:' + http.address().port, version, slug, method].join('/');
      const response = await fetch(url);
      result = { status: response.status, body: await response.json(), count: Number(response.headers.get('x-queries')) };
    } else {
      result = await routes[version](slug, method);
    }
    result.ms = Number((performance.now() - start).toFixed(3));
    assert.equal(result.status, slug === 'missing' ? 404 : 200);
    return result;
  }
  try {
    for (const method of ['pageFullData', 'pageStats']) {
      if (db) {
        for (const slug of ['missing', 'empty']) {
          assert.deepEqual((await request(0, method, slug)).body, (await request(1, method, slug)).body);
        }
      }
      const samples = [[], []];
      for (let i = -2; i < runs; i++) {
        const pair = [];
        for (const version of i % 2 ? [0, 1] : [1, 0]) {
          pair[version] = await request(version, method);
          if (i >= 0) samples[version].push({ ms: pair[version].ms, count: pair[version].count });
        }
        assert.deepEqual(pair[0].body, pair[1].body);
        assert.deepEqual(pair[1].body.stats || pair[1].body, { totalCategories: size, totalWebsites: size });
      }
      const [before, after] = samples.map(summary);
      assert.equal(after.sql, method === 'pageStats' ? 2 : 5);
      console.log(JSON.stringify({ size, method, before, after, speedup: +(before.p50 / after.p50).toFixed(2) }));
    }
    if (db && size === 12) await checkScopes(db, size);
  } finally {
    http.close();
  }
}

/** 两种规模分别初始化，真库模式只在本次新建的容器中操作。 */
async function main() {
  console.log(JSON.stringify({ node: process.version, baseline, simulated, runs, warmup: 2 }));
  await checkSettings();
  for (const size of [12, 512]) {
    if (simulated) await measure(size);
    else await withMysql(db => measure(size, db));
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
