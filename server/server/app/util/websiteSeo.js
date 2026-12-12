'use strict';

/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-09
 */

const ROOT = /(<div id=["']root["']>)\s*(?:<main id=["']seo-prerender-content["']>[\s\S]*?<\/main>\s*)?<\/div>/i;

/** 转义标题、正文和 HTML 属性中的文本。 */
function escapeHtml(value) {
  const substitutions = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value || '').replace(/[&<>"']/g, character => substitutions[character]);
}

/** 将已保存的富文本提取成可抓取的安全摘要，保留段落分隔。 */
function detailParagraphs(content) {
  return String(content || '').slice(0, 16000)
    .replace(/<(script|style|iframe)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/(?:h[1-6]|p|div|li)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(nbsp|amp|quot|apos|lt|gt|#39);/gi, (_entity, key) =>
      ({ nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', '#39': "'" })[key.toLowerCase()])
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .slice(0, 30);
}

/** 解析旧版截图字符串和新版带替代文字的条目。 */
function screenshotDetails(value) {
  let list = value;
  if (typeof value === 'string') {
    try {
      list = JSON.parse(value);
    } catch (_error) {
      list = value.split(/[,，\r\n]+/);
    }
  }
  if (typeof list === 'string') list = [list];
  if (!Array.isArray(list)) return [];
  return list.map(item => typeof item === 'string' ? { url: item.trim() } : {
    url: String(item?.url || item?.src || item?.path || item?.image || '').trim(),
    ...(typeof item?.alt === 'string' ? { alt: item.alt.trim().slice(0, 200) } : {}),
    ...(typeof item?.caption === 'string' ? { caption: item.caption.trim().slice(0, 300) } : {}),
  }).filter(item => item.url);
}

/** 复用旧截图的替代文字，兼容只提交 URL 的后台编辑表单。 */
function storeScreenshots(next, previous) {
  const previousDetails = new Map(screenshotDetails(previous).map(item => [ item.url, item ]));
  return screenshotDetails(next).map(item => {
    const prior = previousDetails.get(item.url);
    const alt = item.alt ?? prior?.alt;
    const caption = item.caption ?? prior?.caption;
    return alt || caption ? { url: item.url, alt, caption } : item.url;
  });
}

/** 验证已部署的前台入口包含可复用的脚本和 React 挂载节点。 */
function validShell(html) {
  return /<\/head>/i.test(html) && ROOT.test(html)
    && /<script\b[^>]+src=["'][^"']*\/static\//i.test(html);
}

/** 将网站元数据写入首个 HTML 响应并保留当前前端资源入口。 */
function renderWebsiteHtml(shell, metadata) {
  const { title, name, description, intro, keywords, canonical, image, bodyContent } = metadata;
  const meta = (attribute, key, value) => `<meta ${attribute}="${key}" content="${escapeHtml(value)}">`;
  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    meta('name', 'description', description),
    meta('name', 'keywords', keywords),
    meta('name', 'robots', 'index,follow'),
    `<link rel="canonical" href="${escapeHtml(canonical)}">`,
    meta('property', 'og:type', 'website'),
    meta('property', 'og:title', title),
    meta('property', 'og:description', description),
    meta('property', 'og:url', canonical),
    meta('property', 'og:image', image),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', title),
    meta('name', 'twitter:description', description),
    meta('name', 'twitter:image', image),
  ].join('');
  const detail = detailParagraphs(bodyContent)
    .filter(line => line !== intro && line !== description)
    .map(line => `<p>${escapeHtml(line)}</p>`).join('');
  const page = `<main id="seo-prerender-content"><h1>${escapeHtml(name)}</h1>`
    + `<p>${escapeHtml(intro || description)}</p>${detail}</main>`;
  const oldSeoTags = /<title\b[^>]*>[\s\S]*?<\/title>|<meta\b(?=[^>]*(?:name|property)=["'](?:description|keywords|robots|og:[^"']+|twitter:[^"']+)["'])[^>]*>|<link\b(?=[^>]*rel=["']canonical["'])[^>]*>|<script\b(?=[^>]*type=["']application\/ld\+json["'])[^>]*>[\s\S]*?<\/script>/gi;
  return shell.replace(/<head\b[^>]*>[\s\S]*?<\/head>/i, head => head.replace(oldSeoTags, '')
    .replace(/<\/head>/i, closing => tags + closing))
    .replace(ROOT, (_match, opening) => `${opening}${page}</div>`);
}

/** 生成可读的 404 或暂不可用页面，并提供明确的索引指令。 */
function renderUnavailable(status) {
  const title = status === 404 ? '页面不存在' : '页面暂时无法打开';
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
    + `<title>${title} - UIED AI工具导航</title><meta name="robots" content="noindex,nofollow"></head>`
    + `<body><main><h1>${title}</h1><a href="/">返回首页</a></main></body></html>`;
}

module.exports = { screenshotDetails, storeScreenshots, validShell, renderWebsiteHtml, renderUnavailable };
