/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-11
 */

import { createHash } from 'node:crypto';
import { open, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { previewWebsiteUrl } from './website-url.mjs';

const fields = ['name', 'slug', 'url', 'description', 'detailContent', 'seoTitle', 'seoDescription',
  'seoKeywords', 'thumbnail', 'screenshots', 'tags', 'iconUrl'];
const excerptFields = new Set(['description', 'detailContent', 'seoDescription']);
const finishedStates = new Set(['verified', 'unchanged', 'conflict', 'missing']);

const entities = { amp: '&', quot: '"', apos: "'", nbsp: ' ', lt: '<', gt: '>' };

/** 读取首屏可见文案，兼容实体及历史富文本。 */
function text(value) {
  return String(value ?? '').replace(/<(script|style|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, '').replace(/&([a-z]+|#\d+|#x[a-f\d]+);/gi, (match, entity) => {
      if (entity[0] !== '#') return entities[entity.toLowerCase()] ?? match;
      const hex = entity[1].toLowerCase() === 'x';
      const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return code <= 0x10FFFF ? String.fromCodePoint(code) : match;
    }).replace(/\s+/g, ' ').trim();
}

/** 读取真实标签属性，兼容新旧页面属性顺序和引号。 */
function attr(tag, name) {
  return tag?.match(new RegExp('\\s' + name + '\\s*=\\s*(["\'])(.*?)\\1', 'is'))?.[2] || '';
}

/** 判断认证、防护拦截和可能由拦截引起的连接中断。 */
function isBlocked(error) {
  return error.blocked === true || error.network === true
    || [401, 403, 406, 407, 418, 429, 451].includes(error.status)
    || [331, 332, 333, 401, 403, 429].includes(error.code);
}

/** 根据站点的固定链接设置生成详情 URL，旧记录可回退数字 ID。 */
function pageUrl(site, config, identifier, slug) {
  const raw = String(slug || '').trim();
  const name = raw && !/[/?#\s]/.test(raw) && !/^\d+$/.test(raw) && raw !== '.' && raw !== '..' ? raw : String(identifier);
  let path = String(identifier);
  if (config?.structure === 'id') path += '.html';
  if (config?.structure === 'name') path = name;
  if (config?.structure === 'custom' && /%(?:id|name|slug)%/.test(config.customPattern)) {
    const candidate = String(config.customPattern).trim().replaceAll('%id%', identifier).replace(/%(slug|name)%/g, () => name);
    if (/^[^/?#\s]+$/.test(candidate) && !['.', '..'].includes(candidate)) path = candidate;
  }
  return new URL('/website/' + encodeURIComponent(path), site).href;
}

/** 读取公开固定链接设置，批量命令可在一次运行中复用。 */
async function readPermalink(site, send, stopOnBlock) {
  return send(site, '/api/settings/permalink').catch(error => {
    if (stopOnBlock && isBlocked(error)) throw error;
    return null;
  });
}

/** 通过未登录的公开 API 和 HTML 核验状态、SEO 和规范链接。 */
export async function checkWebsite(site, record, identifier, {
  send, readPage = fetch, permalink, compareRecord = false, publicPatch, stopOnBlock = false,
} = {}) {
  const published = record.status === undefined || ['active', 'normal'].includes(record.status);
  if (permalink === undefined) permalink = await readPermalink(site, send, stopOnBlock);
  const verification = { api: false, page: false };
  let data;
  try {
    data = await send(site, '/api/websites/' + identifier);
    verification.apiStatus = 200;
    verification.api = published && Number(data?.id) === identifier;
    if (verification.api && publicPatch) {
      const mismatches = Object.entries(publicPatch).filter(([key, value]) =>
        Object.hasOwn(data, key) && !sameField(data, key, value, site)).map(([key]) => key);
      if (mismatches.length) {
        verification.api = false;
        verification.apiError = '公开接口字段未同步：' + mismatches.join('、');
      }
    }
  } catch (error) {
    if (stopOnBlock && (isBlocked(error) || ['TypeError', 'TimeoutError'].includes(error.name))) throw error;
    verification.apiStatus = error.status >= 400 ? error.status : error.code;
    verification.api = !published && [404, 410].includes(verification.apiStatus);
    if (!verification.api) verification.apiError = error.message;
  }
  const url = pageUrl(site, permalink, identifier, data?.slug || record.slug);
  try {
    const response = await readPage(url, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
    verification.httpStatus = response.status;
    const html = await response.text();
    const title = text(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
    if (stopOnBlock && isBlocked({
      status: response.status,
      blocked: response.headers.get('cf-mitigated') === 'challenge'
        || /^(?:access denied|just a moment|request blocked|安全验证)[.!…\s]*$/i.test(title),
    })) throw Object.assign(new Error('公开详情访问受限（HTTP ' + response.status + '）'), { blocked: true });
    const links = (html.match(/<link\b[^>]*>/gi) || []).filter(tag => attr(tag, 'rel') === 'canonical');
    const meta = html.match(/<meta\b[^>]*>/gi) || [];
    const robots = attr(meta.find(tag => attr(tag, 'name') === 'robots'), 'content');
    const description = text(attr(meta.find(tag => attr(tag, 'name') === 'description'), 'content'));
    Object.assign(verification, { title, description, canonical: attr(links[0], 'href') });
    if (!published) {
      verification.page = [404, 410].includes(response.status);
    } else {
      const latest = compareRecord ? record : data || record;
      const expectedTitle = text(latest.seoTitle || latest.name);
      const expectedDescription = text(latest.seoDescription || latest.description);
      const main = html.match(/<main\b[^>]+id=["']seo-prerender-content["'][^>]*>([\s\S]*?)<\/main>/i)?.[1];
      const samples = Array.from(String(latest.detailContent || '').slice(0, 16000)
        .matchAll(/<(p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi), item => text(item[2]));
      const excerpt = samples.find(Boolean)?.replace(/\s+/g, '').slice(0, 45);
      verification.page = response.status === 200 && response.headers.get('content-type')?.includes('text/html') === true
        && links.length === 1 && verification.canonical === url && /<h1(?:\s[^>]*)?>[^<]+/i.test(html)
        && !/\bnoindex\b/i.test(robots) && (!expectedTitle || title.includes(expectedTitle))
        && (!expectedDescription || description === expectedDescription)
        && (!excerpt || text(main?.replace(/<\/(?:p|h1)>/g, ' ')).replace(/\s+/g, '').includes(excerpt));
    }
    if (!verification.page) {
      verification.pageError = published ? '详情状态、canonical 或首屏文案未同步。' : '下架或草稿详情仍可访问。';
    }
  } catch (error) {
    if (stopOnBlock && (isBlocked(error) || ['TypeError', 'TimeoutError'].includes(error.name))) {
      throw Object.assign(error, { network: true });
    }
    verification.pageError = '网页请求未完成。';
  }
  return { id: identifier, url, verification };
}

/** 验证 CLI 的正整数输入。 */
function identifier(value) {
  const number = Number(value);
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(number)) throw new Error('需要有效的正整数 ID。');
  return number;
}

/** 对同一运行的后台、素材和公开请求统一限速。 */
function rateLimit(options) {
  const interval = Number(options['interval-ms'] ?? 350);
  if (!Number.isInteger(interval) || interval < 100 || interval > 30000) {
    throw new Error('--interval-ms 须为 100–30000 的整数。');
  }
  let next = 0;
  return async (fn, ...args) => {
    if (Date.now() < next) await delay(next - Date.now());
    next = Date.now() + interval;
    return fn(...args);
  };
}

/** 将公开或历史相对图片归一化，去掉图片地址的片段。 */
function imageLink(value, site) {
  const raw = String(typeof value === 'string' ? value : value?.url || '').trim();
  if (!/^(?:https?:\/\/|\/|(?:public\/)?uploads\/)/i.test(raw)) return '';
  try {
    const url = new URL(raw, site);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) {
      url.hash = '';
      return url.href;
    }
  } catch {
    // 本机待上传图片尚无公开地址。
  }
  return '';
}

/** 输出单条审计记录及可独立筛选的缺口字段。 */
function auditRow(row, site) {
  const screenshotCount = new Set((row.screenshots || []).map(value => imageLink(value, site)).filter(Boolean)).size;
  const values = Object.fromEntries(fields.filter(key => key !== 'screenshots').map(key => [key, row[key] ?? '']));
  const missing = fields.filter(key => {
    if (key === 'screenshots') return screenshotCount === 0;
    if (key === 'tags') return !row.tags?.length;
    if (key === 'thumbnail') return !imageLink(row.thumbnail, site);
    return !text(row[key]);
  });
  return { id: identifier(row.id), status: row.status, categoryIds: row.categoryIds || [], categoryName: row.categoryName || '',
    ...values, screenshotCount, missing, urlWarning: previewWebsiteUrl(row.url) };
}

/** 引用 CSV 单元格，并让公式前缀在表格软件里按普通文字打开。 */
function csvCell(value) {
  const raw = typeof value === 'object' && value ? JSON.stringify(value) : String(value ?? '');
  const data = /^[\s]*[=+@\-\t\r\n]/.test(raw) ? "'" + raw : raw;
  return '"' + data.replaceAll('"', '""') + '"';
}

/** 输出 CSV 或 JSON，包含公开 API、HTML 与文案核验数据。 */
function auditReport(format, rows) {
  if (format === 'json') return JSON.stringify(rows, null, 2) + '\n';
  const keys = ['id', 'status', 'categoryIds', 'categoryName', ...fields.filter(key => key !== 'screenshots'),
    'screenshotCount', 'missing', 'pageUrl', 'apiStatus', 'httpStatus', 'apiOk', 'pageOk',
    'canonical', 'pageTitle', 'pageDescription', 'pageError', 'urlWarning'];
  const lines = rows.map(row => {
    const { verification: v = {}, ...entry } = row;
    const flat = { ...entry, apiStatus: v.apiStatus, httpStatus: v.httpStatus, apiOk: v.api,
      pageOk: v.page, canonical: v.canonical, pageTitle: v.title, pageDescription: v.description,
      pageError: v.pageError || v.apiError };
    return keys.map(key => csvCell(flat[key])).join(',');
  });
  return [keys.join(','), ...lines].join('\r\n') + '\r\n';
}

/** 复用后台分页和分类条件，逐条比对公开状态，再导出只读盘点。 */
export async function auditWebsites({ site, options, token, request, writePrivateFile }) {
  if (options.apply || options.file) throw new Error('website audit 只接受只读筛选参数。');
  const status = options.status || 'published';
  const format = options.format || 'json';
  const missing = options.missing || [];
  if (!['published', 'draft', 'retired', 'all'].includes(status) || !['csv', 'json'].includes(format)
    || missing.some(key => !fields.includes(key))) throw new Error('审计的状态、导出格式或字段名无效。');
  const categories = (options.category || []).map(identifier);
  const sendAtRate = rateLimit(options);
  const send = (...args) => sendAtRate(request, ...args);
  const readPage = (...args) => sendAtRate(fetch, ...args);
  const permalink = await readPermalink(site, send, true);
  const rows = [];
  let afterId = 0;
  let partialError;
  try {
    while (true) {
      const params = new URLSearchParams({ pageNo: '1', pageSize: '100', includeContent: '1', sortBy: 'id_asc', afterId });
      if (categories.length) params.set('categoryIds', categories.join(','));
      if (status === 'published' || status === 'draft') params.set('status', status === 'published' ? 'active' : status);
      if (status === 'retired') params.set('recycleBin', '1');
      const page = await send(site, '/api/uied/website/list?' + params, { token });
      if (!Array.isArray(page?.lists)) throw new Error('后台未返回有效的网址列表。');
      if (!page.lists.length) break;
      for (const data of page.lists) {
        if (!Object.hasOwn(data, 'seoTitle') || !Array.isArray(data.screenshots)) throw new Error('后台需要升级以提供审计字段。');
        const row = auditRow(data, site);
        if (row.id <= afterId) throw new Error('后台网址分页顺序异常，审计已停止。');
        afterId = row.id;
        if (!missing.every(key => row.missing.includes(key))) continue;
        if (status === 'retired') row.status = 'retired';
        row.pageUrl = pageUrl(site, permalink, row.id, data.slug);
        if (!options['no-page-check']) {
          const result = await checkWebsite(site, row, row.id, { send, readPage, permalink, compareRecord: true, stopOnBlock: true });
          Object.assign(row, { pageUrl: result.url, verification: result.verification });
        }
        rows.push(row);
      }
      if (page.lists.length < 100) break;
    }
  } catch (error) {
    if (!rows.length) throw error;
    partialError = error;
  }
  const output = auditReport(format, rows);
  if (options.out) await writePrivateFile(resolve(options.out), output);
  else process.stdout.write(output);
  if (partialError) throw new Error('审计中断，已输出 ' + rows.length + ' 条已核验记录。' + partialError.message);
}

/** 读取后台详情，老版本缺少并发保护时在写入前停止。 */
async function details(api, id) {
  try {
    const row = await api('/api/uied/website/detail?id=' + id);
    if (Number(row?.id) !== id) throw new Error('后台返回了不匹配的网址 ID。');
    if (!/^[a-f0-9]{64}$/.test(row.editRevision)) throw new Error('后台需要升级以支持带版本校验的批量更新。');
    return row;
  } catch (error) {
    if (error.code === 404 || error.status === 404) return null;
    throw error;
  }
}

/** 获取实际图片列表，包含新版截图替代文字和说明。 */
function fieldValue(record, key) {
  return key === 'screenshots' ? record.screenshotDetails || record.screenshots || [] : record[key];
}

/** 对照单个字段，截图 URL 与明确填写的替代文字均须匹配。 */
function sameField(record, key, value, site) {
  const current = fieldValue(record, key);
  if (key === 'thumbnail' || key === 'iconUrl') {
    return !value?.file && imageLink(current, site) === imageLink(value, site);
  }
  if (key === 'screenshots') {
    return Array.isArray(value) && current.length === value.length && value.every((image, index) =>
      !image?.file && imageLink(current[index], site) === imageLink(image, site)
      && ['alt', 'caption'].every(field => image?.[field] === undefined || (current[index]?.[field] || '') === image[field]));
  }
  if (key === 'tags') return JSON.stringify(current || []) === JSON.stringify(value);
  return String(current ?? '').trim() === String(value ?? '').trim();
}

/** 判断旧值是否已填写，避免将未显式确认的内容覆盖。 */
function hasValue(record, key) {
  const value = fieldValue(record, key);
  if (Array.isArray(value)) return value.length > 0;
  return excerptFields.has(key) ? Boolean(text(value)) : Boolean(String(value ?? '').trim());
}

/** 检查要改的字段中是否有现存值未经核准。 */
function conflictingFields(current, changed, expect, site) {
  return changed.filter(key => Object.hasOwn(expect, key)
    ? !sameField(current, key, expect[key], site) : hasValue(current, key));
}

/** 校验核准补丁的 ID、字段与可选旧值，一次拦截重复记录。 */
function prepareRows(input, prepareWebsite) {
  if (!Array.isArray(input) || !input.length) throw new Error('补丁须为包含 id 和 patch 的非空 JSON 数组。');
  const seen = new Set();
  return input.map(row => {
    const id = identifier(row?.id);
    const { patch, expect = {} } = row;
    if (seen.has(id) || !patch || typeof patch !== 'object' || Array.isArray(patch)
      || !expect || typeof expect !== 'object' || Array.isArray(expect)
      || Object.keys(patch).some(key => !fields.includes(key))
      || Object.keys(expect).some(key => !Object.hasOwn(patch, key))) {
      throw new Error('网址 ' + id + ' 重复或补丁、旧值字段无效。');
    }
    seen.add(id);
    return { id, patch, expect, payload: prepareWebsite(patch, true) };
  });
}

/** 读取当前值生成预览计划，覆盖现有内容时要求给出准确旧值。 */
async function previewRows(rows, api, site) {
  const result = [];
  for (const { id, patch, expect, payload } of rows) {
    const urlWarning = previewWebsiteUrl(payload.url);
    const current = await details(api, id);
    if (!current) {
      result.push({ id, patch, expect, state: 'missing', urlWarning });
      continue;
    }
    const changed = Object.keys(payload).filter(key => !sameField(current, key, payload[key], site));
    const conflicts = conflictingFields(current, changed, expect, site);
    const state = conflicts.length ? 'conflict' : changed.length ? 'ready' : 'unchanged';
    const before = Object.fromEntries(Object.keys(patch).map(key => [key, fieldValue(current, key) ?? null]));
    result.push({ id, patch, expect, state, conflicts, before, revision: current.editRevision,
      currentUrlWarning: previewWebsiteUrl(current.url), urlWarning });
  }
  return result;
}

/** 单条提交先落盘待写内容，恢复时比对服务器状态，避免重写已保存的记录。 */
async function applyRow(context, row, previous, save) {
  const { site, api, send, readPage, permalink, plan, token, uploadWebsiteImages } = context;
  const current = await details(api, row.id);
  if (!current) return { ...previous, state: 'missing' };
  let pending = previous.payload;
  if (previous.state !== 'saved') {
    const alreadyApplied = pending && Object.entries(pending).every(([key, value]) => sameField(current, key, value, site));
    if (!alreadyApplied) {
      if (current.editRevision !== row.revision) return { ...previous, state: 'conflict', error: '预览后记录已修改，请重新核准。' };
      if (!pending) {
        const changed = Object.fromEntries(Object.entries(row.payload).filter(([key, value]) => !sameField(current, key, value, site)));
        const conflicts = conflictingFields(current, Object.keys(changed), row.expect, site);
        if (conflicts.length) return { state: 'conflict', conflicts, error: '已有值不匹配核准旧值。' };
        if (!Object.keys(changed).length) return { state: 'unchanged' };
        pending = await uploadWebsiteImages(site, token, changed, plan.baseDir, send);
        await save({ state: 'prepared', payload: pending });
      }
      const receipt = await api('/api/uied/website/edit', { ...pending, id: row.id, expectedRevision: row.revision });
      if (receipt?.guarded !== true || Number(receipt.id) !== row.id) throw new Error('后台未返回预期的版本校验回执。');
    }
    await save({ state: 'saved', payload: pending });
  } else if (!Object.entries(pending).every(([key, value]) => sameField(current, key, value, site))) {
    return { ...previous, state: 'conflict', error: '已保存记录之后又被编辑，请重新核对。' };
  }
  const result = await checkWebsite(site, { ...current, ...pending }, row.id, {
    send, readPage, permalink, compareRecord: true, publicPatch: pending, stopOnBlock: true,
  });
  return { state: result.verification.api && result.verification.page ? 'verified' : 'saved', payload: pending, ...result };
}

/** 在同一计划的结果文件中记录进度，两次执行互斥。 */
async function applyPlan(context, rows, filename, fingerprint, writePrivateFile) {
  const journal = filename + '.results.json';
  const lock = journal + '.lock';
  const owner = await open(lock, 'wx', 0o600).catch(error => {
    if (error.code === 'EEXIST') throw new Error('此计划已有执行锁。请核对执行进程：' + lock);
    throw error;
  });
  let interrupted = false;
  /** 收到中断信号后保存正在处理的记录，然后暂停。 */
  const pause = () => { interrupted = true; };
  process.on('SIGINT', pause);
  process.on('SIGTERM', pause);
  try {
    await owner.writeFile(String(process.pid) + '\n');
    const progress = await readFile(journal, 'utf8').then(JSON.parse).catch(error => {
      if (error.code === 'ENOENT') return { site: context.site, fingerprint, rows: {} };
      throw error;
    });
    if (progress.site !== context.site || progress.fingerprint !== fingerprint) throw new Error('计划与已有结果不匹配，请用原计划续跑。');
    /** 持久化当前记录的状态和数据，后续重复运行可安全接续。 */
    const save = async (id, row) => {
      progress.rows[id] = row;
      await writePrivateFile(journal, JSON.stringify(progress, null, 2) + '\n');
    };
    let stopError;
    for (const row of rows) {
      if (interrupted || stopError) break;
      const previous = progress.rows[row.id] || { state: row.state };
      if (finishedStates.has(previous.state)) {
        if (!progress.rows[row.id]) await save(row.id, previous);
        continue;
      }
      try {
        const result = await applyRow(context, row, previous, entry => save(row.id, entry));
        await save(row.id, result);
      } catch (error) {
        const latest = progress.rows[row.id] || previous;
        const conflict = error.status === 409 || error.code === 409;
        await save(row.id, { ...latest, state: conflict ? 'conflict' : latest.state, error: error.message });
        if (isBlocked(error)) stopError = error;
      }
    }
    console.log(JSON.stringify({ site: context.site, journal, results: progress.rows, remaining: rows.length - Object.keys(progress.rows).length }, null, 2));
    if (stopError || interrupted) throw new Error('批量更新已暂停，可用原计划继续。' + (stopError?.message || ''));
    if (Object.values(progress.rows).some(row => !['verified', 'unchanged'].includes(row.state))) process.exitCode = 2;
  } finally {
    process.off('SIGINT', pause);
    process.off('SIGTERM', pause);
    await owner.close();
    await unlink(lock);
  }
}

/** 批量预览只读；执行仅接受同站点生成的核准计划。 */
export async function batchWebsites({ site, options, token, request, writePrivateFile, prepareWebsite, uploadWebsiteImages }) {
  if (!options.file || options.file === '-' || (options.apply ? options.out : !options.out)) {
    throw new Error('预览使用 --file 补丁.json --out 计划.json；执行使用 --file 计划.json --apply。');
  }
  const filename = resolve(options.file);
  const raw = await readFile(filename, 'utf8');
  const input = JSON.parse(raw);
  const sendAtRate = rateLimit(options);
  const send = (...args) => sendAtRate(request, ...args);
  const readPage = (...args) => sendAtRate(fetch, ...args);
  const api = (path, body) => send(site, path, { token, body });
  if (!options.apply) {
    const rows = await previewRows(prepareRows(input, prepareWebsite), api, site);
    const plan = { version: 1, site, baseDir: dirname(filename), rows };
    await writeFile(resolve(options.out), JSON.stringify(plan, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    console.log(JSON.stringify({ site, plan: resolve(options.out), rows }, null, 2));
    if (rows.some(row => ['conflict', 'missing'].includes(row.state))) process.exitCode = 2;
    return;
  }
  if (input?.version !== 1 || input.site !== site || !Array.isArray(input.rows) || typeof input.baseDir !== 'string') {
    throw new Error('计划格式或目标站点不匹配，请重新生成预览。');
  }
  const rows = prepareRows(input.rows, prepareWebsite).map((row, index) => {
    const { revision, state } = input.rows[index];
    if ((!['unchanged', 'conflict', 'missing', 'ready'].includes(state))
      || (state === 'ready' && !/^[a-f0-9]{64}$/.test(revision))) {
      throw new Error('计划中的预览状态无效，请重新生成。');
    }
    return { ...row, state, revision };
  });
  const fingerprint = createHash('sha256').update(raw).digest('hex');
  const permalink = await readPermalink(site, send, true);
  await applyPlan({ site, token, api, send, readPage, permalink, plan: input, uploadWebsiteImages }, rows, filename, fingerprint, writePrivateFile);
}
