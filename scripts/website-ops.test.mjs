/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-11
 */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const script = fileURLToPath(new URL('./haouied.mjs', import.meta.url));

/** 提供受控后台、公开详情以及中途出现的限流和断线。 */
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'haouied-ops-'));
  const rows = new Map(Array.from({ length: 6 }, (_, index) => [index + 1, {
    id: index + 1, name: '示例' + (index + 1), url: 'https://example.com/',
    description: '=审计摘要', slug: 'test-' + (index + 1), status: 'active', categoryIds: [21],
    seoTitle: index === 5 ? '仍在使用的标题' : index === 3 ? '已核准替换的旧标题' : '',
    editRevision: (index + 1).toString(16).repeat(64),
    screenshots: ['https://images.example.com/a.png', 'https://images.example.com/a.png#gallery', '遗留无效值'],
  }]));
  rows.get(3).retired = true;
  const writes = [];
  let block = true;
  let lostReceipt = true;
  let site;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, site);
    /** 发送与后台 CLI 一致的 JSON 回执。 */
    const reply = (data, code = 200) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify({ code, data }));
    if (url.pathname === '/api/settings/permalink') return reply({ structure: 'name' });
    if (url.pathname === '/api/uied/website/list') {
      assert.equal(req.method, 'GET');
      assert.equal(url.searchParams.get('includeContent'), '1');
      const retired = url.searchParams.get('recycleBin') === '1';
      const category = url.searchParams.get('categoryIds');
      const lists = [...rows.values()].filter(row => Boolean(row.retired) === retired
        && (!category || row.categoryIds.includes(Number(category))));
      return reply({ lists });
    }
    if (url.pathname === '/api/uied/website/detail') return reply(rows.get(Number(url.searchParams.get('id'))));
    if (url.pathname === '/api/uied/website/edit' && req.method === 'POST') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const { id, expectedRevision, ...data } = JSON.parse(Buffer.concat(chunks));
      const row = rows.get(id);
      if (id === 2 && block) {
        block = false;
        return reply(null, 429);
      }
      if (expectedRevision !== row.editRevision) return reply(null, 409);
      writes.push(id);
      Object.assign(row, data, { editRevision: 'a'.repeat(64) });
      if (id === 4 && lostReceipt) {
        lostReceipt = false;
        return res.destroy();
      }
      return reply({ id, guarded: true });
    }
    const row = rows.get(Number(url.pathname.split(/[-/]/).at(-1)));
    if (url.pathname.startsWith('/api/websites/')) return row?.retired ? reply(null, 404) : reply(row);
    const title = row.id === 2 && !writes.includes(2) ? '过期页面标题' : row.seoTitle || row.name;
    const html = '<title>' + title + '</title><meta content="' + row.description
      + '" name="description"><link href="' + site + url.pathname + '" rel="canonical"><h1>' + row.name + '</h1>';
    return res.writeHead(200, { 'content-type': 'text/html' }).end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  site = 'http://127.0.0.1:' + server.address().port;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  /** 以本机测试凭据执行真实命令入口。 */
  const cli = async (...args) => {
    try {
      const run = await exec(process.execPath, [script, 'website', ...args, '--interval-ms', '100'], {
        env: { ...process.env, UIED_NAV_SITE: site, UIED_NAV_TOKEN: 'fixture-token' },
      });
      return { ...run, code: 0 };
    } catch (error) {
      return error;
    }
  };
  return { dir, rows, writes, cli };
}

test('只读审计识别重复截图、旧首屏和下架后仍返回 200 的页面', async t => {
  const { cli, writes } = await fixture(t);
  const audit = await cli('audit', '--category', '21', '--missing', 'seoTitle');
  assert.equal(audit.code, 0, audit.stderr);
  const rows = JSON.parse(audit.stdout);
  assert.equal(rows[0].screenshotCount, 1);
  assert.equal(rows[0].verification.page, true);
  assert.equal(rows[1].verification.httpStatus, 200);
  assert.equal(rows[1].verification.page, false);
  const retired = await cli('audit', '--status', 'retired');
  assert.equal(retired.code, 0, retired.stderr);
  const [entry] = JSON.parse(retired.stdout);
  assert.equal(entry.verification.apiStatus, 404);
  assert.equal(entry.verification.page, false);
  const csv = await cli('audit', '--format', 'csv', '--no-page-check');
  assert.match(csv.stdout, /"'"?=审计摘要"/);
  assert.deepEqual(writes, []);
});

test('核准旧值、并发保护、限流暂停和丢失回执后续跑', async t => {
  const { cli, dir, rows, writes } = await fixture(t);
  const patches = join(dir, 'patches.json');
  const plan = join(dir, 'plan.json');
  const journal = plan + '.results.json';
  await writeFile(patches, JSON.stringify([1, 2, 4, 5, 6].map(id => ({
    id, patch: { seoTitle: '新标题' + id },
    ...(id === 4 ? { expect: { seoTitle: '已核准替换的旧标题' } } : {}),
  }))));
  const preview = await cli('batch', '--file', patches, '--out', plan);
  assert.equal(preview.code, 2, preview.stderr);
  assert.deepEqual(writes, []);
  assert.equal(JSON.parse(preview.stdout).rows.at(-1).state, 'conflict');
  rows.get(5).editRevision = '5'.repeat(63) + '6';
  rows.get(5).seoTitle = '后台刚改的标题';

  const first = await cli('batch', '--file', plan, '--apply');
  assert.equal(first.code, 1, first.stderr);
  assert.match(first.stderr, /已暂停/);
  assert.deepEqual(writes, [1]);
  const second = await cli('batch', '--file', plan, '--apply');
  assert.equal(second.code, 1, second.stderr);
  assert.deepEqual(writes, [1, 2, 4]);
  assert.equal(JSON.parse(await readFile(journal, 'utf8')).rows[4].state, 'prepared');
  const third = await cli('batch', '--file', plan, '--apply');
  assert.equal(third.code, 2, third.stderr);
  const results = JSON.parse(await readFile(journal, 'utf8')).rows;
  assert.equal(results[1].state, 'verified');
  assert.equal(results[2].state, 'verified');
  assert.equal(results[4].state, 'verified');
  assert.equal(results[5].state, 'conflict');
  assert.equal(results[6].state, 'conflict');
  assert.equal(rows.get(5).seoTitle, '后台刚改的标题');
  assert.deepEqual(writes, [1, 2, 4]);
});

test('无编辑版本的旧后台拒绝批量预览，升级后两条记录只读生成计划', async t => {
  const { cli, dir, rows, writes } = await fixture(t);
  rows.set(96, { id: 96, seoTitle: '' });
  rows.set(219, { id: 219, seoTitle: '' });
  const patches = join(dir, 'patches.json');
  const plan = join(dir, 'plan.json');
  await writeFile(patches, JSON.stringify([96, 219].map(id => ({
    id, patch: { seoTitle: '本地测试标题' + id },
  }))));

  const old = await cli('batch', '--file', patches, '--out', plan);
  assert.equal(old.code, 1, old.stderr);
  assert.match(old.stderr, /后台需要升级以支持带版本校验的批量更新/);
  await assert.rejects(readFile(plan), { code: 'ENOENT' });

  rows.get(96).editRevision = 'a'.repeat(64);
  rows.get(219).editRevision = 'b'.repeat(64);
  const upgraded = await cli('batch', '--file', patches, '--out', plan);
  assert.equal(upgraded.code, 0, upgraded.stderr);
  assert.deepEqual(JSON.parse(await readFile(plan, 'utf8')).rows.map(({ id, state, revision }) => ({ id, state, revision })), [
    { id: 96, state: 'ready', revision: rows.get(96).editRevision },
    { id: 219, state: 'ready', revision: rows.get(219).editRevision },
  ]);
  assert.deepEqual(writes, []);
});

test('网址转义分隔符只生成提示，单条、审计、批量预览均不提交建议', async t => {
  const { cli, dir, rows, writes } = await fixture(t);
  const original = 'https://example.test/p?utm=abc%2B1&amp;pro_t=max&utm=2#p';
  const suggested = 'https://example.test/p?utm=abc%2B1&pro_t=max&utm=2#p';
  const warning = { original, suggested, parameters: [{ before: 'amp;pro_t', after: 'pro_t' }] };
  const file = join(dir, 'example.json');
  await writeFile(file, JSON.stringify({ url: original }));
  const single = await cli('publish', '--id', '17', '--file', file);
  assert.equal(single.code, 0, single.stderr);
  assert.deepEqual(JSON.parse(single.stdout).urlWarning, warning);
  assert.equal(JSON.parse(single.stdout).payload.url, original);

  rows.get(1).url = original;
  const audit = await cli('audit', '--no-page-check');
  assert.equal(audit.code, 0, audit.stderr);
  assert.deepEqual(JSON.parse(audit.stdout)[0].urlWarning, warning);
  const csv = await cli('audit', '--no-page-check', '--format', 'csv');
  assert.equal(csv.code, 0, csv.stderr);
  assert.match(csv.stdout, /urlWarning/);
  assert.ok(csv.stdout.includes(suggested));

  const plan = join(dir, 'preview.json');
  await writeFile(file, JSON.stringify([
    { id: 1, patch: { url: suggested }, expect: { url: original } },
    { id: 2, patch: { url: original }, expect: { url: rows.get(2).url } },
  ]));
  const batch = await cli('batch', '--file', file, '--out', plan);
  assert.equal(batch.code, 0, batch.stderr);
  const [first, second] = JSON.parse(await readFile(plan, 'utf8')).rows;
  assert.deepEqual(first.currentUrlWarning, warning);
  assert.equal(first.urlWarning, undefined);
  assert.equal(first.before.url, original);
  assert.deepEqual(second.urlWarning, warning);
  assert.equal(second.patch.url, original);
  assert.equal(rows.get(1).url, original);
  assert.deepEqual(writes, []);
});
