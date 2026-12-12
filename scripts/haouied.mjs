#!/usr/bin/env node
/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-05
 */

import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile, mkdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { auditWebsites, batchWebsites, checkWebsite } from './website-ops.mjs';
import { previewWebsiteUrl } from './website-url.mjs';

const HELP = `HAO UIED 内容发布 CLI

用法：haouied <命令> [--site <站点地址>] [选项]

  auth login --site <站点地址>            打开浏览器批准 8 小时的运营授权
  auth login --no-open                    打印可手动打开的浏览器授权链接
  auth login --terminal --username <账号> 使用旧版终端登录
  auth import                            从标准输入导入现有后台会话
  auth status                            检查后台会话是否有效
  auth logout                            撤销当前运营授权并清除本机会话
  auth forget                            清除当前站点在本机保存的会话
  categories website|article             列出可用分类及 ID
  website publish --file <JSON>          预览待收录的网址
  website publish --id <ID> --file <JSON> 预览指定网址的局部更新
  website audit --status published       只读审计，可筛选分类或字段缺口
  website batch --file <补丁JSON> --out <计划JSON>  预览并保存待核准计划
  website batch --file <计划JSON> --apply  执行计划，重复命令可续跑
  article publish --file <JSON>          预览待发布的文章
  navigation publish --file <JSON>       预览待发布的导航页面
  <类型> check --id <ID> --file <JSON>    复查已提交内容的公开接口与网页

写入命令需加 --apply。--file - 从标准输入读取 JSON。
导航发布中断后，可用原 JSON 加 --resume <页面 ID> 继续。
登录后默认使用最近授权的站点。也支持 UIED_NAV_SITE。详见 scripts/CONTENT-CLI.md。`;

const CONFIG_DIR = process.env.HAOUIED_CLI_CONFIG_DIR || join(homedir(), '.config', 'haouied');
const DEFAULT_SITE_FILE = join(CONFIG_DIR, 'site');
const OPS_TOKEN = /^haoups\.[1-9]\d{0,9}\.[a-f0-9]{64}$/;

const CATEGORY_ENDPOINTS = {
  website: '/api/uied/category/all',
  article: '/api/uied/articleCategory/all',
};

const RESERVED_NAVIGATION_SLUGS = new Set([
  'hot', 'daily-hot', 'daily-new', 'rankings', 'category', 'categories',
  'tag', 'tags', 'mcp', 'figma', 'articles', 'search', 'submit',
]);

/** 解析绝对 URL，向调用者返回可判空的结果。 */
function parseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** 解析站点地址，限定凭据只能发往 HTTPS 或本机开发服务。 */
function parseSite(value) {
  if (!value) throw new Error('请用 --site 或 UIED_NAV_SITE 指定站点地址。');
  const site = parseUrl(value);
  if (!site) throw new Error('站点地址无效，请填写站点根地址。');
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname);
  if ((site.protocol !== 'https:' && !(loopback && site.protocol === 'http:'))
      || site.username || site.password || site.pathname !== '/' || site.search || site.hash) {
    throw new Error('请填写站点根地址，远程站点必须使用 HTTPS，例如 https://hao.uied.cn。');
  }
  return site.origin;
}

/** 使用仅当前用户可读的临时文件原子更新本机配置。 */
async function writePrivateFile(target, value) {
  const temporary = `${target}.${randomUUID()}`;
  await mkdir(dirname(target), { recursive: true, mode: 0o700 });
  await writeFile(temporary, value, { mode: 0o600, flag: 'wx' });
  try {
    await rename(temporary, target);
  } catch (error) {
    await unlink(temporary);
    throw error;
  }
}

/** 保存按站点区分的短期会话，并将当前站点设为默认项。 */
async function saveToken(site, token) {
  if (typeof token !== 'string' || !token || /\s/.test(token)) throw new Error('后台会话令牌格式无效。');
  await writePrivateFile(tokenPath(site), token);
  await writePrivateFile(DEFAULT_SITE_FILE, site);
}

/** 使用显式站点配置，或读取最近一次成功授权的站点。 */
async function selectedSite(value) {
  if (value !== undefined) return parseSite(value);
  const saved = await readFile(DEFAULT_SITE_FILE, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  return parseSite(saved.trim());
}

/** 生成当前站点专用的本机会话文件路径。 */
function tokenPath(site) {
  const key = createHash('sha256').update(site).digest('hex');
  return join(CONFIG_DIR, `${key}.token`);
}

/** 读取显式绑定站点的环境令牌，或使用已经保存的后台会话。 */
async function loadToken(site) {
  if (process.env.UIED_NAV_TOKEN) {
    if (parseSite(process.env.UIED_NAV_SITE) !== site) {
      throw new Error('UIED_NAV_TOKEN 必须配合相同目标的 UIED_NAV_SITE 使用。');
    }
    return process.env.UIED_NAV_TOKEN.trim();
  }
  try {
    return (await readFile(tokenPath(site), 'utf8')).trim();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    throw new Error('当前站点尚未登录，请先运行 auth login。');
  }
}

/** 请求现有接口，同时检查 HTTP 状态和后台业务响应。 */
async function request(site, path, { token, body, form } = {}) {
  const write = body !== undefined || form !== undefined;
  const headers = { accept: 'application/json' };
  if (token) headers.token = token;
  if (body !== undefined) headers['content-type'] = 'application/json';
  let response;
  try {
    response = await fetch(new URL(path, site), {
      method: write ? 'POST' : 'GET', headers, redirect: 'manual',
      body: form || (body === undefined ? undefined : JSON.stringify(body)), signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw Object.assign(new Error(`${path} 网络请求失败。${write ? '请先核对后台记录再重试。' : ''}`), { network: true });
  }
  const payload = await response.json().catch(() => null);
  const code = Number(payload?.code ?? response.status);
  if (code === 332 || code === 333 || code === 331 || response.status === 401) {
    throw Object.assign(new Error('后台会话无效或账号不可用，请检查账号并重新登录。'), {
      status: response.status, code,
    });
  }
  if (!response.ok || ![0, 1, 200].includes(code) || !payload || typeof payload !== 'object') {
    const message = payload?.message || payload?.msg || payload?.error || `HTTP ${response.status}`;
    const hint = payload?.data?.captchaRequired ? '。请在后台完成登录后用 auth import 导入会话。' : '';
    throw Object.assign(new Error(`${path} 请求失败（${code}）：${message}${hint}`), {
      status: response.status, code,
      blocked: (response.status >= 300 && response.status < 400) || response.headers.get('cf-mitigated') === 'challenge'
        || (!payload && response.headers.get('content-type')?.includes('text/html')),
    });
  }
  return Object.hasOwn(payload, 'code') ? payload.data : payload;
}

/** 从管道读取输入，避免把正文或令牌放入命令参数。 */
async function readStdin() {
  if (process.stdin.isTTY) throw new Error('请通过标准输入提供数据。');
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

/** 从真实终端隐藏读取密码，密码不进入命令参数或正常输出。 */
function readPassword() {
  if (!process.stdin.isTTY) throw new Error('请在 Mac 终端运行 auth login 并输入密码。');
  return execFileSync('/bin/bash', ['-c', 'IFS= read -r -s -p "后台密码：" value </dev/tty && printf "\\n" >/dev/tty && printf "%s" "$value"'], {
    encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'],
  });
}

/** 校验必填或可选文本，并限制为后端可保存的长度。 */
function field(value, name, max, required = false) {
  if (value === undefined && !required) return undefined;
  if (typeof value !== 'string' || !value.trim() || [...value.trim()].length > max) {
    throw new Error(`${name} 必须为非空文本，最多 ${max} 字符。`);
  }
  return value.trim();
}

/** 校验公开 URL，拒绝脚本协议和夹带凭据的链接。 */
function webUrl(value, name) {
  const url = parseUrl(field(value, name, 500, true));
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 500) {
    throw new Error(`${name} 必须为不含凭据的 HTTP 或 HTTPS 地址。`);
  }
  return url.href;
}

/** 可选字段为空字符串时，显式清除后台已保存的文本。 */
function optionalText(value, name, max) {
  if (typeof value === 'string' && !value.trim()) return '';
  return field(value, name, max, true);
}

/** 保留站内上传目录的相对地址，同时校验其他公开图片地址。 */
function assetUrl(value, name) {
  if (typeof value === 'string' && /^\/(?:public\/)?uploads\//.test(value)) {
    const normalized = new URL(value, 'https://example.invalid');
    if (/^\/(?:public\/)?uploads\//.test(normalized.pathname) && normalized.origin === 'https://example.invalid'
      && normalized.pathname.length + normalized.search.length <= 500) {
      return normalized.pathname + normalized.search;
    }
  }
  return webUrl(value, name);
}

/** 兼容旧版图片 URL，支持本机文件和单张截图说明。 */
function imageInput(value, name) {
  if (typeof value === 'string') return { url: assetUrl(value, name) };
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some(key => !['file', 'url', 'alt', 'caption'].includes(key))
    || Boolean(value.file) === Boolean(value.url)) {
    throw new Error(`${name} 需要提供 URL 或 file，任选其一。`);
  }
  return {
    ...(value.file ? { file: field(value.file, name + '文件路径', 4000, true) } : { url: assetUrl(value.url, name) }),
    alt: value.alt === undefined ? undefined : optionalText(value.alt, name + '替代文字', 200),
    caption: value.caption === undefined ? undefined : optionalText(value.caption, name + '说明', 300),
  };
}

/** 校验新增或局部更新网址的表单，只发送明确填写的字段。 */
function prepareWebsite(input, partial) {
  const textFields = {
    description: 2000, seoTitle: 100, seoDescription: 300, seoKeywords: 200, detailContent: 60000,
  };
  const allowed = new Set([
    ...Object.keys(textFields), 'slug', 'name', 'url', 'categoryIds', 'iconUrl', 'status', 'tags', 'thumbnail', 'screenshots',
  ]);
  const unknown = Object.keys(input).filter(key => !allowed.has(key));
  if (unknown.length) throw new Error(`不支持的字段：${unknown.join('、')}`);
  const payload = {};
  if (!partial || input.slug !== undefined) {
    const slug = field(input.slug, 'slug', 200, true);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || /^\d+$/.test(slug)) {
      throw new Error('网址 slug 须使用小写字母、数字或连字符，且须包含字母。');
    }
    payload.slug = slug;
  }
  if (!partial || input.name !== undefined) payload.name = field(input.name, 'name', 200, true);
  if (!partial || input.url !== undefined) payload.url = webUrl(input.url, '网址');
  if (!partial || input.categoryIds !== undefined) {
    payload.categoryIds = categoryIds(input.categoryIds);
    payload.categoryId = payload.categoryIds[0];
  }
  for (const [ key, max ] of Object.entries(textFields)) {
    if (input[key] !== undefined) payload[key] = optionalText(input[key], key, max);
  }
  if (input.iconUrl !== undefined) payload.iconUrl = input.iconUrl === '' ? '' : assetUrl(input.iconUrl, '图标地址');
  if (input.status !== undefined && !['draft', 'active'].includes(input.status)) {
    throw new Error('网址状态可选 active 或 draft。');
  }
  if (!partial || input.status !== undefined) payload.status = input.status ?? 'active';
  if (input.tags !== undefined) {
    const tags = typeof input.tags === 'string' ? input.tags.split(/[,，]/).filter(item => item.trim()) : input.tags;
    if (!Array.isArray(tags) || tags.length > 50) throw new Error('tags 需要提供不超过 50 个标签。');
    payload.tags = [...new Set(tags.map(tag => field(tag, '标签', 80, true)))];
  }
  if (input.thumbnail !== undefined) {
    payload.thumbnail = [null, ''].includes(input.thumbnail) ? '' : imageInput(input.thumbnail, '缩略图');
  }
  if (input.screenshots !== undefined) {
    if (!Array.isArray(input.screenshots) || input.screenshots.length > 30) {
      throw new Error('screenshots 需要提供不超过 30 张截图。');
    }
    payload.screenshots = input.screenshots.map((image, index) => imageInput(image, `截图 ${index + 1}`));
  }
  if (!Object.keys(payload).length) throw new Error('请填写至少一个要更新的字段。');
  return payload;
}

/** 在提交时上传本机图片，同一份稿件中的重复文件只上传一次。 */
async function uploadWebsiteImages(site, token, payload, baseDir, send = request) {
  const images = [payload.thumbnail, ...(payload.screenshots || [])].filter(image => image?.file);
  const files = new Map();
  for (const image of images) {
    const path = resolve(baseDir, image.file);
    if (files.has(path)) continue;
    const mime = {
      '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
      '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif',
    }[extname(path).toLowerCase()];
    const info = await stat(path);
    if (!mime || !info.isFile() || info.size < 1 || info.size > 20 * 1024 * 1024) {
      throw new Error(`仅支持 20 MB 以内的图片：${image.file}`);
    }
    files.set(path, { mime });
  }
  for (const [ path, file ] of files) {
    const form = new FormData();
    form.append('cid', '0');
    form.append('file', new Blob([await readFile(path)], { type: file.mime }), basename(path));
    const uploaded = await send(site, '/api/common/upload/image', { token, form });
    file.url = assetUrl(uploaded?.path || uploaded?.url, '素材库图片');
  }
  /** 获取上传回执中的地址，或复用稿件自带的公开地址。 */
  const imageUrl = image => image.file ? files.get(resolve(baseDir, image.file)).url : image.url;
  return {
    ...payload,
    ...(payload.thumbnail ? { thumbnail: imageUrl(payload.thumbnail) } : {}),
    ...(payload.screenshots ? { screenshots: payload.screenshots.map(image => ({
      url: imageUrl(image), alt: image.alt, caption: image.caption,
    })) } : {}),
  };
}

/** 解析单个数据库 ID，包括接口返回的数字字符串。 */
function id(value, name) {
  if (!['string', 'number'].includes(typeof value) || !/^[1-9]\d*$/.test(String(value))
      || !Number.isSafeInteger(Number(value))) throw new Error(`${name} 必须为有效的正整数 ID。`);
  return Number(value);
}

/** 解析分类 ID 列表并保留首次出现的顺序。 */
function categoryIds(value) {
  if (!Array.isArray(value) || !value.length) throw new Error('categoryIds 至少需要一个分类 ID。');
  return [...new Set(value.map(item => id(item, '分类 ID')))];
}

/** 转义文章文字，再渲染段落、换行和二至六级标题。 */
function renderArticle(text) {
  return text.replace(/\r\n?/g, '\n').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]).split(/\n{2,}/).map(block => {
    const heading = /^(#{1,5})[ \t]+([^\n]+)$/.exec(block);
    if (!heading) return `<p>${block.replaceAll('\n', '<br>')}</p>`;
    const level = heading[1].length + 1;
    return `<h${level}>${heading[2]}</h${level}>`;
  }).join('\n');
}

/** 生成后台写入参数，拒绝未识别的字段，防止拼写错误被忽略。 */
function prepare(kind, input, partial = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('发布文件必须是 JSON 对象。');
  if (kind === 'website') return prepareWebsite(input, partial);
  const limits = kind === 'navigation' ? 100 : 200;
  const slug = field(input.slug, 'slug', limits, true);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error('slug 只支持小写英文字母、数字和中划线。');
  const fields = kind === 'article'
    ? ['slug', 'title', 'content', 'excerpt', 'author', 'categoryId', 'coverImage']
    : ['slug', 'name', 'description', 'categoryIds'];
  const unknown = Object.keys(input).filter(key => !fields.includes(key));
  if (unknown.length) throw new Error(`不支持的字段：${unknown.join('、')}`);

  if (kind === 'article') {
    // 现有文章路由会将带数字的别名解析成文章 ID。使用无数字的别名可与 SEO 清单保持一致。
    if (/\d/.test(slug) || slug === 'categories') throw new Error('文章 slug 须使用英文和中划线，并避开 categories。');
    const text = field(input.content, 'content', 60000, true);
    const title = field(input.title, 'title', 200, true);
    return {
      slug, title, content: renderArticle(text), status: 'published',
      excerpt: field(input.excerpt, 'excerpt', 500) ?? Array.from(text.replace(/^#+\s*/gm, '').replace(/\s+/g, ' ')).slice(0, 120).join(''),
      author: field(input.author, 'author', 100),
      categoryId: input.categoryId === undefined ? undefined : id(input.categoryId, '文章分类 ID'),
      coverImage: input.coverImage === undefined ? undefined : webUrl(input.coverImage, '封面地址'),
      seoTitle: Array.from(title).slice(0, 100).join(''),
    };
  }

  const common = { slug, name: field(input.name, 'name', limits, true), description: field(input.description, 'description', 2000) };
  const ids = categoryIds(input.categoryIds);
  if (RESERVED_NAVIGATION_SLUGS.has(slug)) throw new Error('该别名已由系统页面保留，请另选别名。');
  return { ...common, categoryIds: ids, type: 'navigation' };
}

/** 检查分类存在且公开，导航页须关联主分类。 */
async function validateCategories(kind, payload, api) {
  if (kind === 'website' && payload.categoryIds === undefined) return;
  const used = kind === 'article' ? (payload.categoryId ? [payload.categoryId] : []) : payload.categoryIds;
  if (!used.length) return;
  const categories = await api(CATEGORY_ENDPOINTS[kind === 'article' ? 'article' : 'website']);
  if (!Array.isArray(categories)) throw new Error('后台未返回有效分类列表。');
  for (const item of used) {
    const match = categories.find(category => Number(category.id) === item);
    if (!match || match.visible === false || match.visible === 0 || match.visible === '0'
        || (kind === 'navigation' && Number(match.parentId) > 0)) {
      throw new Error(`分类 ${item} 不可用。导航页面只可关联公开的主分类。`);
    }
  }
}

/** 创建导航、设置分类，完成后再启用导航。允许继续已创建但未启用的页面。 */
async function publishNavigation(api, payload, resume) {
  const { categoryIds: ids, ...page } = payload;
  let pageId;
  if (resume !== undefined) {
    pageId = id(resume, '页面 ID');
    const existing = await api(`/api/uied/page/detail?id=${pageId}`);
    if (existing?.slug !== page.slug || existing.name !== page.name || existing.type !== 'navigation' || existing.isActive !== false) {
      throw new Error('只可继续与原文件名称和别名一致、且尚未启用的导航页面。');
    }
  } else {
    const created = await api('/api/uied/page/add', { ...page, isActive: false });
    pageId = id(created?.id, '新增页面 ID');
  }
  try {
    await api('/api/uied/page/updateCategories', { pageId, categoryIds: ids });
    await api('/api/uied/page/edit', { id: pageId, ...page, isActive: true });
  } catch (error) {
    throw new Error(`导航已创建（ID ${pageId}）。${error.message} 确认页面尚未启用后，可用原文件加 --resume ${pageId} --apply 继续。`);
  }
  return pageId;
}

/** 独立核验公开接口和网页，区分后台写入成功与公开页面可访问。 */
async function verifyPublication(site, kind, payload, itemId) {
  if (kind === 'website') return checkWebsite(site, payload, itemId, { send: request });
  const slug = encodeURIComponent(payload.slug || '');
  const routes = {
    article: [`/api/articles/${slug}`, `/article/${slug}`],
    navigation: [`/api/pages/${slug}/full`, `/p/${slug}`],
  };
  const [apiPath, pagePath] = routes[kind];
  const verification = { api: false, page: false };
  try {
    const data = await request(site, apiPath);
    verification.api = Number(kind === 'navigation' ? data?.page?.id : data?.id) === itemId;
    if (kind === 'article') verification.api &&= data?.status === 'published';
    if (kind === 'navigation') {
      const served = new Set((data?.categories || []).map(category => Number(category.id)));
      verification.api &&= payload.categoryIds.every(categoryId => served.has(categoryId));
    }
  } catch (error) {
    verification.apiError = error.message;
  }
  const pageUrl = new URL(pagePath, site).href;
  try {
    const response = await fetch(pageUrl, {
      method: 'HEAD', signal: AbortSignal.timeout(10000),
    });
    verification.httpStatus = response.status;
    verification.page = response.ok && new URL(response.url).origin === site
      && response.headers.get('content-type')?.includes('text/html') === true;
  } catch {
    verification.pageError = '网页请求未完成。';
  }
  return { id: itemId, url: pageUrl, verification };
}

/** 打开本站后台授权页，验明本机证明后领取一次设备授权。 */
async function authorizeInBrowser(site, autoOpen) {
  const verifier = randomBytes(32).toString('hex');
  const challenge = createHash('sha256').update(verifier).digest('hex');
  let pending;
  try {
    pending = await request(site, '/api/system/ops/browser/start', { body: { challenge } });
  } catch (error) {
    if (error.status === 404 || error.code === 332) {
      throw new Error('当前后台尚未上线浏览器授权，可用 auth login --terminal --username <账号>。');
    }
    throw error;
  }
  const { requestId, expiresIn, interval } = pending || {};
  if (typeof requestId !== 'string' || !/^[a-f0-9]{48}$/.test(requestId)
    || !Number.isInteger(expiresIn) || expiresIn < 1 || expiresIn > 300
    || !Number.isInteger(interval) || interval < 2 || interval > 30) {
    throw new Error('后台返回的授权请求无效。');
  }
  const url = new URL('/admin/ops-cli/authorize', site);
  url.hash = requestId;
  const deadline = Date.now() + expiresIn * 1000;
  process.stderr.write(`请在浏览器核对授权码 ${requestId.slice(0, 8).toUpperCase()} 并确认授权。\n${url.href}\n`);
  const browserLauncher = { darwin: '/usr/bin/open', linux: 'xdg-open' }[process.platform];
  if (autoOpen && browserLauncher) {
    try {
      execFileSync(browserLauncher, [ url.href ], { stdio: 'ignore', timeout: 5000 });
    } catch {
      process.stderr.write('请手动打开上方链接。\n');
    }
  }
  while (Date.now() + interval * 1000 < deadline) {
    await delay(interval * 1000);
    if (Date.now() >= deadline) break;
    const result = await request(site, '/api/system/ops/browser/exchange', { body: { requestId, verifier } });
    if (result?.state === 'pending') continue;
    if (result?.state === 'denied') throw new Error('已在浏览器取消授权。');
    if (result?.state !== 'approved' || !OPS_TOKEN.test(result.token || '')) {
      throw new Error('授权请求已结束，请重新执行登录。');
    }
    await saveToken(site, result.token);
    return { site, authenticated: true, expiresIn: result.expiresIn };
  }
  throw new Error('等待浏览器授权超时，请重新执行登录。');
}

/** 处理浏览器授权、终端兼容登录、检查及撤销。 */
async function auth(site, action, options) {
  if (action === 'login' && !options.terminal && options.username === undefined) {
    return authorizeInBrowser(site, !options['no-open']);
  }
  if (action === 'login' || action === 'import') {
    let token;
    if (action === 'login') {
      const login = field(options.username, '--username', 20, true);
      const data = await request(site, '/api/system/login', { body: { username: login, password: readPassword() } });
      token = data?.token;
    } else {
      token = (await readStdin()).trim();
    }
    await request(site, '/api/system/admin/self', { token });
    await saveToken(site, token);
  } else if (action === 'status') {
    const token = await loadToken(site);
    if (OPS_TOKEN.test(token)) {
      const data = await request(site, '/api/system/ops/session', { token });
      return { site, authenticated: data?.authorized === true, expiresIn: data?.expiresIn || 0 };
    }
    await request(site, '/api/system/admin/self', { token });
  } else if (action === 'forget' || action === 'logout') {
    if (action === 'logout') {
      const token = await loadToken(site);
      if (OPS_TOKEN.test(token)) {
        await request(site, '/api/system/ops/logout', { token, body: {} }).catch(error => {
          if (error.code !== 333 && error.code !== 331) throw error;
        });
      }
    }
    await unlink(tokenPath(site)).catch(error => { if (error.code !== 'ENOENT') throw error; });
    return { site, localSessionCleared: true };
  } else {
    throw new Error('请使用 auth login、auth import、auth status、auth logout 或 auth forget。');
  }
  return { site, authenticated: true };
}

/** 根据命令生成预览或调用后台发布接口。 */
async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    site: { type: 'string' }, file: { type: 'string' }, apply: { type: 'boolean' },
    username: { type: 'string' }, resume: { type: 'string' }, id: { type: 'string' }, help: { type: 'boolean', short: 'h' },
    terminal: { type: 'boolean' }, 'no-open': { type: 'boolean' },
    status: { type: 'string' }, category: { type: 'string', multiple: true },
    missing: { type: 'string', multiple: true }, format: { type: 'string' },
    out: { type: 'string' }, 'interval-ms': { type: 'string' }, 'no-page-check': { type: 'boolean' },
  } });
  if (values.help || !positionals.length) return console.log(HELP);
  const [kind, action] = positionals;
  if (positionals.length !== 2) throw new Error('命令格式有误，请查看 --help。');
  const site = await selectedSite(values.site ?? process.env.UIED_NAV_SITE);
  if (kind === 'auth') return console.log(JSON.stringify(await auth(site, action, values), null, 2));
  if (kind === 'categories' && Object.hasOwn(CATEGORY_ENDPOINTS, action)) {
    const data = await request(site, CATEGORY_ENDPOINTS[action], { token: await loadToken(site) });
    return console.log(JSON.stringify(data, null, 2));
  }
  if (kind === 'website' && ['audit', 'batch'].includes(action)) {
    const token = await loadToken(site);
    const context = { site, options: values, token, request, writePrivateFile, prepareWebsite, uploadWebsiteImages };
    if (action === 'audit') return auditWebsites(context);
    return batchWebsites(context);
  }
  const checkWebsite = kind === 'website' && action === 'check';
  if (!['article', 'website', 'navigation'].includes(kind) || !['publish', 'check'].includes(action)
    || (!values.file && !checkWebsite)) {
    throw new Error('请指定有效的发布类型和 --file，详见 --help。');
  }
  if (values.resume !== undefined && (kind !== 'navigation' || action !== 'publish' || !values.apply)) {
    throw new Error('--resume 只用于带 --apply 的导航发布。');
  }
  const editWebsite = kind === 'website' && action === 'publish' && values.id !== undefined;
  const websiteId = editWebsite ? id(values.id, '--id') : undefined;
  const payload = checkWebsite ? {} : prepare(kind, JSON.parse(
    values.file === '-' ? await readStdin() : await readFile(values.file, 'utf8')
  ), editWebsite);
  if (action === 'check') {
    const result = await verifyPublication(site, kind, payload, id(values.id, '--id'));
    console.log(JSON.stringify(result, null, 2));
    if (!result.verification.api || !result.verification.page) process.exitCode = 2;
    return;
  }
  const urlWarning = kind === 'website' ? previewWebsiteUrl(payload.url) : undefined;
  if (!values.apply) return console.log(JSON.stringify({ state: 'preview', site, kind, id: websiteId, payload, urlWarning }, null, 2));
  if (urlWarning) console.error('网址含疑似 HTML 转义分隔符，将按提交的原值写入。建议先在预览中核对参数名。');

  const token = await loadToken(site);
  // 仅向已配置的站点发送后台会话，公开检查单独请求。
  const api = (path, body) => request(site, path, { token, body });
  await validateCategories(kind, payload, api);
  let itemId;
  let duplicate;
  if (kind === 'navigation') {
    itemId = await publishNavigation(api, payload, values.resume);
  } else if (kind === 'website') {
    const baseDir = values.file === '-' ? process.cwd() : dirname(resolve(values.file));
    const data = await uploadWebsiteImages(site, token, payload, baseDir);
    const result = editWebsite
      ? await api('/api/uied/website/edit', { ...data, id: websiteId })
      : await api('/api/uied/website/add', { ...data, idempotent: true });
    itemId = id(result?.id, '网址 ID');
    duplicate = result.duplicate === true;
  } else {
    itemId = id((await api(`/api/uied/${kind}/add`, payload))?.id, '新增内容 ID');
  }
  const result = await verifyPublication(site, kind, payload, itemId);
  const verified = result.verification.api && result.verification.page;
  console.log(JSON.stringify({ state: verified && payload.status !== 'draft' ? 'published' : 'saved', ...result, duplicate }, null, 2));
  if (!verified && payload.status !== 'draft') process.exitCode = 2;
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
