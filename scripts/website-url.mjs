/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-12
 */

/** 仅预览查询串中紧接“参数名=”的常见 HTML 转义分隔符，原文和编码保持不动。 */
export function previewWebsiteUrl(value) {
  if (typeof value !== 'string') return;
  const start = value.indexOf('?');
  const hash = value.indexOf('#');
  if (start < 0 || (hash >= 0 && hash < start)) return;
  const end = hash < 0 ? value.length : hash;
  /** @type {Array<{before: string, after: string}>} */
  const parameters = [];
  const query = value.slice(start + 1, end).replace(/&amp;(?:amp;)?(?=([^&;=?#\s]+)=)/gi, (separator, key) => {
    parameters.push({ before: separator.slice(1) + key, after: key });
    return '&';
  });
  if (!parameters.length) return;
  return { original: value, suggested: value.slice(0, start + 1) + query + value.slice(end), parameters };
}

/** 定位原始文本中的网址区间，便于用户只替换所选条目，保留其余分隔和空白。 */
export function previewImportUrls(text) {
  /** @type {Array<{start: number, original: string, suggested: string, parameters: Array<{before: string, after: string}>}>} */
  const warnings = [];
  // 与 WebsiteService.normalizeBatchImportUrls 使用相同的边界，避免将实体的分号拆成另一条网址。
  const separator = /[\s，；]+|[,;](?=(?:\s|$|https?:\/\/|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/:?#\s,;，；]|$)))/gi;
  let start = 0;
  for (const match of text.matchAll(separator)) {
    const warning = previewWebsiteUrl(text.slice(start, match.index));
    if (warning) warnings.push({ ...warning, start });
    start = match.index + match[0].length;
  }
  const warning = previewWebsiteUrl(text.slice(start));
  if (warning) warnings.push({ ...warning, start });
  return warnings;
}
