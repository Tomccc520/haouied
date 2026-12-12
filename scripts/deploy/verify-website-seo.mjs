/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-11
 */

import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';

let lastRequestAt = 0;

/** 将 HTML 可见文本还原为便于比较的文本。 */
function visibleText(value = '') {
  const entities = { amp: '&', quot: '"', apos: "'", nbsp: ' ', lt: '<', gt: '>' };
  return String(value)
    .replace(/<(script|style|iframe)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&([a-z]+|#\d+|#x[0-9a-f]+);/gi, (match, entity) => {
      if (entity[0] !== '#') return entities[entity.toLowerCase()] ?? match;
      const hex = entity[1].toLowerCase() === 'x';
      const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return code <= 0x10FFFF ? String.fromCodePoint(code) : match;
    })
    .replace(/\s+/g, ' ').trim();
}

/** 读取 HTML 标签的指定属性，兼容两种引号及属性顺序。 */
function attribute(tag, name) {
  return tag.match(new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`, 'is'))?.[2] || '';
}

/** 请求普通公开入口并保留状态码、响应头和原始 HTML。 */
async function read(origin, path) {
  const wait = 500 - (Date.now() - lastRequestAt);
  if (wait > 0) await delay(wait);
  lastRequestAt = Date.now();
  const response = await fetch(new URL(path, origin), { redirect: 'manual', signal: AbortSignal.timeout(12000) });
  if ([401, 403, 429].includes(response.status) || response.headers.get('cf-mitigated') === 'challenge') {
    await response.body?.cancel();
    throw Object.assign(new Error(`${path} 访问受限（HTTP ${response.status}），验收暂停。`), { blocked: true });
  }
  return { status: response.status, headers: response.headers, text: await response.text() };
}

/** 对照已上线记录的 API 与首屏 HTML，并校验两种访问地址的 canonical。 */
async function checkPublished(origin, id) {
  const api = await read(origin, `/api/websites/${id}`);
  assert.equal(api.status, 200, `公开 API 返回 ${api.status}`);
  const payload = JSON.parse(api.text);
  const record = payload.data || payload;
  assert.equal(String(record.id), id, 'API 返回的记录 ID 不一致');
  const expectedTitle = visibleText(record.seoTitle || record.name);
  const expectedDescription = visibleText(record.seoDescription || record.description);
  const sourceBody = String(record.detailContent || '').slice(0, 16000);
  const paragraphs = Array.from(sourceBody.matchAll(/<(p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi), match => visibleText(match[2]));
  // 首段可能与简介相同并被提前展示，按段比较，避免把跨段标题也算进正文。
  const bodySample = (paragraphs.find(Boolean) || visibleText(sourceBody)).replace(/\s+/g, '').slice(0, 45);
  const identifiers = new Set([id, String(record.slug || id)]);
  const issues = [];
  let expectedCanonical = '';
  for (const identifier of identifiers) {
    const webpage = await read(origin, `/website/${encodeURIComponent(identifier)}`);
    if (webpage.status !== 200) {
      issues.push(`${identifier} HTML 返回 ${webpage.status}`);
      continue;
    }
    const title = visibleText(webpage.text.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
    const metas = webpage.text.match(/<meta\b[^>]*>/gi) || [];
    const description = visibleText(attribute(metas.find(tag => attribute(tag, 'name') === 'description') || '', 'content'));
    if (!title || !title.includes(expectedTitle)) issues.push(`${identifier} 首屏标题与 API 不一致`);
    if (expectedDescription && description !== expectedDescription) issues.push(`${identifier} 首屏描述与 API 不一致`);
    const links = (webpage.text.match(/<link\b[^>]*>/gi) || []).filter(tag => attribute(tag, 'rel') === 'canonical');
    const canonical = attribute(links[0] || '', 'href');
    if (links.length !== 1 || !canonical.startsWith(`${origin}/website/`)
      || webpage.headers.get('x-uied-website-canonical') !== canonical
      || (expectedCanonical && expectedCanonical !== canonical)) {
      issues.push(`${identifier} 动态 canonical 缺失或不一致`);
    }
    expectedCanonical ||= canonical;
    const main = webpage.text.match(/<main\b[^>]+id=["']seo-prerender-content["'][^>]*>([\s\S]*?)<\/main>/i)?.[1] || '';
    if (!main || !visibleText(main).replace(/\s+/g, '').includes(bodySample)) issues.push(`${identifier} 首屏正文缺失或未更新`);
  }
  assert(issues.length === 0, issues.join('；'));
  return `首屏标题、描述、正文及 canonical 一致（${expectedCanonical}）`;
}

/** 核验下架记录的公开接口及 HTML 均已失效。 */
async function checkRetired(origin, id) {
  const api = await read(origin, `/api/websites/${id}`);
  const page = await read(origin, `/website/${id}`);
  assert([404, 410].includes(api.status) && [404, 410].includes(page.status),
    `公开 API ${api.status}，详情 HTML ${page.status}，均应返回 404 或 410`);
  return `公开 API ${api.status}，详情 HTML ${page.status}`;
}

/** 运行所有指定样本，即使其中一个失败也继续检查其余情况。 */
async function main() {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    published: { type: 'string', multiple: true, default: [] },
    retired: { type: 'string', multiple: true, default: [] },
  } });
  const [site] = positionals;
  const origin = new URL(site || 'invalid').origin;
  const samples = [
    ...values.published.map(id => [id, '已发布', checkPublished]),
    ...values.retired.map(id => [id, '已下架', checkRetired]),
  ];
  assert(positionals.length === 1 && /^https?:\/\//.test(site) && origin === site && samples.length > 0
    && samples.every(([id]) => /^[1-9]\d*$/.test(id)),
  '用法：node scripts/deploy/verify-website-seo.mjs https://站点 --published 网址ID --retired 网址ID');
  for (const [id, label, check] of samples) {
    try {
      const summary = await check(origin, id);
      console.log(`[PASS] ${label} #${id} ${summary}`);
    } catch (error) {
      if (error.blocked) {
        process.exitCode = 3;
        console.error(`[STOP] ${label} #${id} ${error.message}`);
        return;
      }
      process.exitCode = 1;
      console.error(`[FAIL] ${label} #${id} ${error.message}`);
    }
  }
}

main().catch(error => {
  process.exitCode = 1;
  console.error(error.message);
});
